import { eq } from 'drizzle-orm';
import centreExemple from '../../../centres/exemple/centre.ts';
import { enregistrerArmement, lireArmement } from '../src/armement.ts';
import type { Acteur } from '../src/droits.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { publierAnnee, reglerRoulement } from '../src/planning/annee.ts';
import { affectationEquipe, aptitude, aptitudeAgent, attribution, demandeRemplacement, equipe, personne, profil, responsabilite } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

// Un jeu pour l'armement des gardes, témoin VSAV (CA 1 agrès, CE, agent). Lundi 9 novembre 2026, 10 h.
// Semaine du vendredi 6 novembre : équipe 1 (Alice CA1, Béa CE, Cyril, Élodie chef de garde) ; du vendredi 13 : équipe 2 (Bruno CA1, Dora CE).
// Chloé (équipe 3, CE) ; Hugo (équipe 3, stagiaire, CA1) ; le chef de centre et l'adjoint, sans équipe.
export const reglage = centreExemple.astreinte;
export const maintenant = '2026-11-09T10:00';

export async function jeuGardes() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const equipes = (await base.select().from(equipe).orderBy(equipe.ordreRotation)).map((e) => e.id);
	const roles = await base.select().from(responsabilite);
	const role = (systeme: string) => roles.find((r) => r.systeme === systeme)!.id;
	const apt = async (nom: string) => (await base.select().from(aptitude).where(eq(aptitude.nom, nom)))[0]!.id;
	const nouvelle = async (prenom: string, equipeNo: number | null, ...aptitudes: string[]) => {
		const [p] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom: 'Test', profilId: agent!.id }).returning();
		if (equipeNo) await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId: equipes[equipeNo - 1]!, debut: '2026-01-01' });
		for (const a of aptitudes) await base.insert(aptitudeAgent).values({ personneId: p!.id, aptitudeId: await apt(a), obtenueLe: '2020-01-01' });
		return p!.id;
	};
	const nommer = (personneId: number, systeme: string, equipeId: number | null) =>
		base.insert(attribution).values({ personneId, responsabiliteId: role(systeme), perimetreType: equipeId === null ? 'centre' : 'equipe', perimetreId: equipeId, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	const p = {
		chef: await nouvelle('Chef', null),
		adjoint: await nouvelle('Adjoint', null),
		alice: await nouvelle('Alice', 1, 'CA1'),
		bea: await nouvelle('Bea', 1, 'CE'),
		cyril: await nouvelle('Cyril', 1),
		elodie: await nouvelle('Elodie', 1),
		bruno: await nouvelle('Bruno', 2, 'CA1'),
		dora: await nouvelle('Dora', 2, 'CE'),
		chloe: await nouvelle('Chloe', 3, 'CE'),
		hugo: await nouvelle('Hugo', 3, 'CA1')
	};
	await base.update(personne).set({ statut: 'stagiaire' }).where(eq(personne.id, p.hugo));
	await nommer(p.chef, 'chef_centre', null);
	await nommer(p.adjoint, 'chef_centre_adjoint', null);
	await nommer(p.elodie, 'chef_equipe', equipes[0]!);
	const qui = { type: 'super', email: 'a@b.fr' } as const;
	await reglerRoulement(base, qui, 2026, equipes, '2026-11-01T10:00');
	await publierAnnee(base, qui, 2026, '2026-11-01T10:00');
	await enregistrerArmement(base, qui, { ...(await lireArmement(base)), temoin: 'VSAV' }, '2026-11-01T10:00');
	const a = (id: number): Acteur => ({ type: 'personne', id });
	// Un remplacement conclu, écrit tel quel.
	const conclu = async (demandeurId: number, remplacantId: number, debut: string, fin: string, autre: { court?: number; creneau?: number } = {}) => {
		const [d] = await base
			.insert(demandeRemplacement)
			.values({ genre: 'remplacement', demandeurId, remplacantId, periodes: JSON.stringify([{ debut, fin }]), equipeId: equipes[0]!, debut, etat: 'conclue', creeLe: '2026-11-01T10:00', ...autre })
			.returning();
		return d!.id;
	};
	return { base, p, a, equipes, conclu };
}
