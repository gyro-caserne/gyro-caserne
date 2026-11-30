import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { fenetreGardes, gardesDe } from '../src/gardes/calcul.ts';
import { lireContexte } from '../src/remplacements/contexte.ts';
import { personne, renfortGarde, vacancesAgent } from '../src/schema.ts';
import { jeuGardes, maintenant, reglage } from './gardes-jeu.ts';

const NUIT_LUNDI = '2026-11-09T18:00';
const NUIT_MARDI = '2026-11-10T18:00';
// Le 11 novembre est férié : 24 h, de 6 h à 6 h.
const FERIE = '2026-11-11T06:00';
const NUIT_JEUDI = '2026-11-12T18:00';
const NUIT_VENDREDI_13 = '2026-11-13T18:00';

describe('armement des gardes, le calcul', () => {
	it('la fenêtre : de maintenant à la fin du septième jour', () => {
		expect(fenetreGardes(maintenant)).toEqual({ debut: '2026-11-09T10:00', fin: '2026-11-16T00:00' });
	});

	it('chaque tranche de la fenêtre, son équipe, armée ou ce qui manque ; qui peut venir', async () => {
		const { base, p, equipes } = await jeuGardes();
		const gardes = gardesDe(await lireContexte(base, maintenant, reglage));
		expect(gardes.map((t) => t.debut)).toEqual([NUIT_LUNDI, NUIT_MARDI, FERIE, NUIT_JEUDI, NUIT_VENDREDI_13, '2026-11-14T06:00', '2026-11-15T06:00']);
		const lundi = gardes[0]!;
		expect(lundi).toMatchObject({ fin: '2026-11-10T06:00', equipeId: equipes[0] });
		expect(lundi.morceaux).toEqual([{ debut: NUIT_LUNDI, fin: '2026-11-10T06:00', arme: true, manque: [], presents: [p.alice, p.bea, p.cyril, p.elodie], candidats: [] }]);
		// Équipe 2 : deux pour trois places. Peuvent venir les opérationnels libres (pas Hugo, stagiaire), qui tiennent la place d'agent.
		const vendredi = gardes[4]!;
		expect(vendredi.equipeId).toBe(equipes[1]);
		expect(vendredi.morceaux).toEqual([{ debut: NUIT_VENDREDI_13, fin: '2026-11-14T06:00', arme: false, manque: ['agent'], presents: [p.bruno, p.dora], candidats: [p.alice, p.bea, p.cyril, p.elodie, p.chloe, p.chef, p.adjoint].sort((a, b) => a - b) }]);
	});

	it('moins les absents (vacances) et ceux qui ne sont pas opérationnels', async () => {
		const { base, p } = await jeuGardes();
		await base.insert(vacancesAgent).values({ personneId: p.bea, annee: 2026, debut: '2026-11-10', fin: '2026-11-10' });
		await base.update(personne).set({ statut: 'inapte_temporaire' }).where(eq(personne.id, p.alice));
		const gardes = gardesDe(await lireContexte(base, maintenant, reglage));
		expect(gardes[0]!.morceaux[0]).toMatchObject({ arme: false, manque: ['ca1'], presents: [p.bea, p.cyril, p.elodie] });
		expect(gardes[1]!.morceaux[0]).toMatchObject({ arme: false, manque: ['ca1', 'ce'], presents: [p.cyril, p.elodie] });
	});

	it('les remplaçants comptent à la place des remplacés ; un court coupe la tranche en morceaux', async () => {
		const { base, p, conclu } = await jeuGardes();
		// Le 11 novembre, Béa (CE) remplacée par Hugo, stagiaire, qui ne compte pas.
		await conclu(p.bea, p.hugo, FERIE, '2026-11-12T06:00');
		// Jeudi, Béa remplacée de 20 h à 22 h par Chloé (CE) : rien ne change ; Alice remplacée de 22 h à minuit par Dora (CE), il manque un CA1.
		await conclu(p.bea, p.chloe, '2026-11-12T20:00', '2026-11-12T22:00', { court: 1 });
		await conclu(p.alice, p.dora, '2026-11-12T22:00', '2026-11-13T00:00', { creneau: 1 });
		const gardes = gardesDe(await lireContexte(base, maintenant, reglage));
		expect(gardes[2]!.morceaux).toMatchObject([{ arme: false, manque: ['ce'], presents: [p.alice, p.cyril, p.elodie] }]);
		expect(gardes[3]!.morceaux.map(({ debut, fin, arme, manque }) => ({ debut, fin, arme, manque }))).toEqual([
			{ debut: NUIT_JEUDI, fin: '2026-11-12T20:00', arme: true, manque: [] },
			{ debut: '2026-11-12T20:00', fin: '2026-11-12T22:00', arme: true, manque: [] },
			{ debut: '2026-11-12T22:00', fin: '2026-11-13T00:00', arme: false, manque: ['ca1'] },
			{ debut: '2026-11-13T00:00', fin: '2026-11-13T06:00', arme: true, manque: [] }
		]);
		// Engagés dans une demande sur ce morceau : ni Alice ni Dora ne peuvent venir.
		expect(gardes[3]!.morceaux[2]!.candidats).not.toContain(p.dora);
	});

	it('un renfort confirmé compte ; proposé, non, et il ne peut plus proposer', async () => {
		const { base, p, equipes } = await jeuGardes();
		const ligne = { debut: NUIT_VENDREDI_13, fin: '2026-11-14T06:00', tranche: NUIT_VENDREDI_13, trancheFin: '2026-11-14T06:00', equipeId: equipes[1]!, creeLe: maintenant };
		await base.insert(renfortGarde).values({ ...ligne, personneId: p.chloe, etat: 'propose' });
		let vendredi = gardesDe(await lireContexte(base, maintenant, reglage))[4]!;
		expect(vendredi.morceaux[0]).toMatchObject({ arme: false });
		expect(vendredi.morceaux[0]!.candidats).not.toContain(p.chloe);
		await base.update(renfortGarde).set({ etat: 'confirme' });
		vendredi = gardesDe(await lireContexte(base, maintenant, reglage))[4]!;
		expect(vendredi.morceaux).toMatchObject([{ arme: true, presents: [p.bruno, p.dora, p.chloe].sort((a, b) => a - b), candidats: [] }]);
	});

	it('seulement les tranches touchées', async () => {
		const { base } = await jeuGardes();
		const ctx = await lireContexte(base, maintenant, reglage);
		expect(gardesDe(ctx, [{ debut: '2026-11-10T20:00', fin: '2026-11-10T22:00' }]).map((t) => t.debut)).toEqual([NUIT_MARDI]);
		expect(gardesDe(ctx, [{ debut: '2026-11-20T20:00', fin: '2026-11-20T22:00' }])).toEqual([]);
	});
});
