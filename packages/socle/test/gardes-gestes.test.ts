import { describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { gardesDuMatin } from '../src/gardes/reveil.ts';
import { accepterDemande, demanderRemplacement, desister, valider } from '../src/remplacements/demandes.ts';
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
});
