import { describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { gardesDuMatin } from '../src/gardes/reveil.ts';
import { accepterDemande, annulerDemande, demanderRemplacement, demanderRemplacementCourt, desister, proposerEchange, refuserApresCoup, valider } from '../src/remplacements/demandes.ts';
import { avisArmement, gardeArmement } from '../src/schema.ts';
import { jeuGardes, maintenant, reglage } from './gardes-jeu.ts';

const NUIT_MARDI = { debut: '2026-11-10T18:00', fin: '2026-11-11T06:00' };
const etat = async (base: Awaited<ReturnType<typeof jeuGardes>>['base']) => (await base.select().from(gardeArmement).where(eq(gardeArmement.tranche, NUIT_MARDI.debut)))[0];

describe('armement des gardes, recalculé par les gestes de remplacement', () => {
	it('accepté, validé, puis désisté : l’état suit, dans le batch du geste, sans requête de plus', async () => {
		const { base, p, a } = await jeuGardes();
		await gardesDuMatin(base, '2026-11-09T07:50', reglage);
		await base.delete(avisArmement);
		// Alice (CA1) demande à Chloé (CE) : il lui manque CA1, le chef de garde valide.
		const id = await demanderRemplacement(base, a(p.alice), { periodes: [NUIT_MARDI], cibleId: p.chloe }, maintenant, reglage);
		expect(await accepterDemande(base, a(p.chloe), id, maintenant, reglage)).toBe('a_valider');
		expect(await etat(base)).toMatchObject({ arme: 1 });
		const avant = base.requetes;
		await valider(base, a(p.elodie), id, maintenant, reglage);
		// Les mêmes requêtes qu'avant ce lot : la demande, ses destinataires, le contexte, l’écriture, la vérification.
		expect(base.requetes - avant).toBe(5);
		expect(await etat(base)).toMatchObject({ arme: 0, manque: '["ca1"]', calculeLe: maintenant });
		expect((await base.select().from(avisArmement).orderBy(asc(avisArmement.id))).map((x) => x.titre)).toEqual(['Garde non armée', 'Garde non armée', 'Garde non armée']);
		await desister(base, a(p.chloe), id, '2026-11-09T11:00', reglage);
		expect(await etat(base)).toMatchObject({ arme: 1, calculeLe: '2026-11-09T11:00' });
		expect((await base.select().from(avisArmement)).filter((x) => x.titre === 'Garde de nouveau armée').length).toBe(3);
	});

	it('une demande hors de la fenêtre ne touche pas l’état', async () => {
		const { base, p, a } = await jeuGardes();
		await gardesDuMatin(base, '2026-11-09T07:50', reglage);
		const avant = await base.select().from(gardeArmement);
		const id = await demanderRemplacement(base, a(p.alice), { periodes: [{ debut: '2026-12-07T18:00', fin: '2026-12-08T06:00' }], cibleId: p.chloe }, maintenant, reglage);
		await accepterDemande(base, a(p.chloe), id, maintenant, reglage);
		expect(await base.select().from(gardeArmement)).toEqual(avant);
	});

	const morceaux = async (base: Awaited<ReturnType<typeof jeuGardes>>['base'], tranche: string) =>
		(await base.select().from(gardeArmement).where(eq(gardeArmement.tranche, tranche)).orderBy(asc(gardeArmement.debut))).map((g) => [g.debut, g.arme, g.manque]);

	it('court accepté puis refusé après coup : la nuit se coupe, puis se recoud', async () => {
		const { base, p, a } = await jeuGardes();
		await gardesDuMatin(base, '2026-11-09T07:50', reglage);
		const id = await demanderRemplacementCourt(base, a(p.alice), { debut: '2026-11-09T20:00', duree: 2 }, maintenant, reglage);
		// Chloé (CE) prend la place d'Alice (CA1) : il manque un CA1 de 20 h à 22 h.
		await accepterDemande(base, a(p.chloe), id, maintenant, reglage);
		expect(await morceaux(base, '2026-11-09T18:00')).toEqual([['2026-11-09T18:00', 1, '[]'], ['2026-11-09T20:00', 0, '["ca1"]'], ['2026-11-09T22:00', 1, '[]']]);
		await refuserApresCoup(base, a(p.alice), id, '2026-11-09T11:00', reglage);
		expect(await morceaux(base, '2026-11-09T18:00')).toEqual([['2026-11-09T18:00', 1, '[]']]);
	});

	it('un remplacement conclu annulé par le chef de garde : l’état revient', async () => {
		const { base, p, a } = await jeuGardes();
		await gardesDuMatin(base, '2026-11-09T07:50', reglage);
		const id = await demanderRemplacement(base, a(p.alice), { periodes: [NUIT_MARDI], cibleId: p.chloe }, maintenant, reglage);
		await accepterDemande(base, a(p.chloe), id, maintenant, reglage);
		await valider(base, a(p.elodie), id, maintenant, reglage);
		expect(await etat(base)).toMatchObject({ arme: 0 });
		await annulerDemande(base, a(p.elodie), id, '2026-11-09T11:00', reglage);
		expect(await etat(base)).toMatchObject({ arme: 1, manque: '[]' });
	});

	it('un échange : les périodes de la cible comptent aussi', async () => {
		const { base, p, a } = await jeuGardes();
		await gardesDuMatin(base, '2026-11-09T07:50', reglage);
		const vendredi = { debut: '2026-11-13T18:00', fin: '2026-11-14T06:00' };
		expect(await morceaux(base, vendredi.debut)).toEqual([[vendredi.debut, 0, '["agent"]']]);
		// Cyril (sans aptitude) prend le vendredi de Dora (CE), Dora prend son mardi.
		const id = await proposerEchange(base, a(p.cyril), { periodes: [NUIT_MARDI], cibleId: p.dora, periodesCible: [vendredi] }, maintenant, reglage);
		if ((await accepterDemande(base, a(p.dora), id, maintenant, reglage)) === 'a_valider') await valider(base, a(p.elodie), id, maintenant, reglage);
		expect(await morceaux(base, vendredi.debut)).toEqual([[vendredi.debut, 0, '["ce"]']]);
		expect(await etat(base)).toMatchObject({ arme: 1 });
	});
});
