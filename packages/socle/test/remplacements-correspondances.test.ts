import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import { enregistrerArmement, lireArmement } from '../src/armement.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { publierAnnee, reglerRoulement } from '../src/planning/annee.ts';
import { candidats, disponibles, lireContexte, manque } from '../src/remplacements/contexte.ts';
import { accepterDemande, demanderRemplacement, demanderRemplacementCourt, proposerEchange } from '../src/remplacements/demandes.ts';
import { pourDemander, remplacementsDe } from '../src/remplacements/lectures.ts';
import { affectationEquipe, aptitude, aptitudeAgent, attribution, demandeRemplacement, equipe, personne, profil, responsabilite } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

// Les correspondances d'aptitudes dans les remplacements (décision 0051) : un niveau couvre ceux en dessous,
// d'après les niveaux reliés aux aptitudes dans Réglages, Armement.
const reglage = centreExemple.astreinte;
const maintenant = '2026-11-01T10:00';
const nuitLundi9 = { debut: '2026-11-09T18:00', fin: '2026-11-10T06:00' };
// Semaine du vendredi 13 : équipe 2 (Bruno).
const nuitLundi16 = { debut: '2026-11-16T18:00', fin: '2026-11-17T06:00' };
const date = '2026-11-09';

// Alice (équipe 1, la titulaire) ; Bruno (équipe 2) et Chloé (équipe 3), libres le lundi 9.
// Deux aptitudes contrôlées fictives : EQUIP (reliée au niveau équipier) et SPE (reliée à aucun niveau).
async function jeu(aptitudes: Record<'alice' | 'bruno' | 'chloe', string[]>, equipier = true) {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const ids = (await base.select().from(equipe).orderBy(equipe.ordreRotation)).map((e) => e.id);
	await base.insert(aptitude).values([
		{ nom: 'EQUIP', controlee: 1, ordre: 100 },
		{ nom: 'SPE', controlee: 1, ordre: 101 }
	]);
	const apt = async (nom: string) => (await base.select().from(aptitude).where(eq(aptitude.nom, nom)))[0]!.id;
	const nouvelle = async (prenom: string, equipeNo: number) => {
		const [p] = await base.insert(personne).values({ email: `${prenom}@exemple.fr`, prenom, nom: 'Test', profilId: agent!.id }).returning();
		await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId: ids[equipeNo - 1]!, debut: '2026-01-01' });
		return p!.id;
	};
	const chef = await nouvelle('chef', 1);
	const [r] = await base.select().from(responsabilite).where(eq(responsabilite.systeme, 'chef_centre'));
	await base.insert(attribution).values({ personneId: chef, responsabiliteId: r!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	const n = { alice: await nouvelle('alice', 1), bruno: await nouvelle('bruno', 2), chloe: await nouvelle('chloe', 3) };
	for (const [qui, noms] of Object.entries(aptitudes))
		for (const nom of noms) {
			// « CA2 expirée » : obtenue, mais plus valable le lundi 9.
			const [vrai, expiree] = nom.split(' ');
			await base.insert(aptitudeAgent).values({ personneId: n[qui as keyof typeof n], aptitudeId: await apt(vrai!), obtenueLe: '2020-01-01', expireLe: expiree ? '2026-11-01' : null });
		}
	const qui = { type: 'super', email: 'a@b.fr' } as const;
	await reglerRoulement(base, qui, 2026, ids, maintenant);
	await publierAnnee(base, qui, 2026, maintenant);
	if (equipier) {
		const a = await lireArmement(base);
		await enregistrerArmement(base, qui, { ...a, niveaux: { ...a.niveaux, equipier: await apt('EQUIP') } }, maintenant);
	}
	return { base, n };
}

describe('correspondances d’aptitudes', () => {
	it('CA2 couvre CA1 et équipier, COD2 couvre COD1 ; une aptitude reliée à aucun niveau reste exacte', async () => {
		const { base, n } = await jeu({ alice: ['CA1', 'COD1', 'EQUIP', 'SPE'], bruno: ['CA2', 'COD2'], chloe: ['CE'] });
		const ctx = await lireContexte(base, maintenant, reglage);
		expect(manque(ctx, n.alice, n.bruno, date)).toEqual(['SPE']);
		// Le CE couvre l'équipier, pas le CA1 ni la conduite.
		expect(manque(ctx, n.alice, n.chloe, date)).toEqual(['CA1', 'COD1', 'SPE']);
	});

	it('chaîne transitive : le CA1 couvre CE et équipier ; dans l’autre sens, rien ne couvre', async () => {
		const { base, n } = await jeu({ alice: ['CE', 'EQUIP'], bruno: ['CA1'], chloe: ['EQUIP'] });
		const ctx = await lireContexte(base, maintenant, reglage);
		expect(manque(ctx, n.alice, n.bruno, date)).toEqual([]);
		expect(manque(ctx, n.alice, n.chloe, date)).toEqual(['CE']);
		expect(manque(ctx, n.bruno, n.alice, date)).toEqual(['CA1']);
	});

	it('une aptitude expirée du remplaçant ne couvre rien', async () => {
		const { base, n } = await jeu({ alice: ['CA1'], bruno: ['CA2 expiree'], chloe: [] });
		const ctx = await lireContexte(base, maintenant, reglage);
		expect(manque(ctx, n.alice, n.bruno, date)).toEqual(['CA1']);
	});

	it('réglage jamais enregistré : niveaux reliés par le nom (CA2 couvre CA1 d’office) ; équipier relié à rien, comparaison exacte', async () => {
		const { base, n } = await jeu({ alice: ['EQUIP', 'CA1'], bruno: ['CE', 'CA2'], chloe: ['CA1'] }, false);
		const ctx = await lireContexte(base, maintenant, reglage);
		expect(manque(ctx, n.alice, n.bruno, date)).toEqual(['EQUIP']);
		expect(manque(ctx, n.alice, n.chloe, date)).toEqual(['EQUIP']);
	});

	it('une aptitude non contrôlée reliée à un niveau couvre aussi', async () => {
		const { base, n } = await jeu({ alice: ['CA1'], bruno: ['CA2'], chloe: [] });
		await base.update(aptitude).set({ controlee: 0 }).where(eq(aptitude.nom, 'CA2'));
		const ctx = await lireContexte(base, maintenant, reglage);
		expect(manque(ctx, n.alice, n.bruno, date)).toEqual([]);
	});

	it('échange, dans les deux sens : seule l’aptitude que rien ne couvre manque (parcours et demande reçue)', async () => {
		for (const [a, b] of [
			['CA1', 'CA2'],
			['CA2', 'CA1']
		] as const) {
			const { base, n } = await jeu({ alice: [a], bruno: [b], chloe: [] });
			const alice = { type: 'personne', id: n.alice } as const;
			const bruno = { type: 'personne', id: n.bruno } as const;
			// Le parcours d'Alice : ce qui lui manque pour la nuit de Bruno.
			const lu = await pourDemander(base, alice, maintenant, reglage, { periodes: [nuitLundi9], echange: true, avec: n.bruno, periodesAvec: [nuitLundi16] });
			expect(lu.manqueMoi, `${a} contre ${b}`).toEqual(a === 'CA1' ? ['CA2'] : []);
			// La demande reçue par Bruno : ce qui manque, d'un côté ou de l'autre.
			await proposerEchange(base, alice, { periodes: [nuitLundi9], cibleId: n.bruno, periodesCible: [nuitLundi16] }, maintenant, reglage);
			expect((await remplacementsDe(base, bruno, maintenant, reglage)).pourMoi[0]!.manquePourMoi, `${a} contre ${b}`).toEqual(['CA2']);
		}
	});

	it('remplacement court : un CE qui remplace un équipier, conclu sans aptitude manquante', async () => {
		const { base, n } = await jeu({ alice: ['EQUIP'], bruno: ['CE'], chloe: [] });
		const id = await demanderRemplacementCourt(base, { type: 'personne', id: n.alice }, { debut: '2026-11-09T20:00', duree: 2 }, '2026-11-09T10:00', reglage);
		expect(await accepterDemande(base, { type: 'personne', id: n.bruno }, id, '2026-11-09T10:00', reglage)).toBe('conclue');
		expect((await base.select().from(demandeRemplacement).where(eq(demandeRemplacement.id, id)))[0]).toMatchObject({ etat: 'conclue', manque: null });
	});

	it('un CE qui remplace un équipier : en tête des disponibles, rien ne manque, conclu sans validation du chef', async () => {
		const { base, n } = await jeu({ alice: ['EQUIP'], bruno: ['CE'], chloe: [] });
		const ctx = await lireContexte(base, maintenant, reglage);
		expect(disponibles(ctx, n.alice, [nuitLundi9]).map((x) => [x.prenom, x.aptitudes])).toEqual([
			['bruno', true],
			['chloe', false]
		]);
		expect(candidats(ctx, n.alice, [nuitLundi9]).map((x) => [x.prenom, x.manque])).toEqual([
			['bruno', []],
			['chloe', ['EQUIP']]
		]);
		const id = await demanderRemplacement(base, { type: 'personne', id: n.alice }, { periodes: [nuitLundi9], cibleId: null }, maintenant, reglage);
		expect(await accepterDemande(base, { type: 'personne', id: n.bruno }, id, maintenant, reglage)).toBe('conclue');
		expect((await base.select().from(demandeRemplacement).where(eq(demandeRemplacement.id, id)))[0]).toMatchObject({ etat: 'conclue', manque: null });
	});

	it('le réglage des niveaux est lu dans le bloc du contexte : une seule requête', async () => {
		const { base } = await jeu({ alice: [], bruno: [], chloe: [] });
		const avant = base.requetes;
		await lireContexte(base, maintenant, reglage);
		expect(base.requetes - avant).toBe(1);
	});
});
