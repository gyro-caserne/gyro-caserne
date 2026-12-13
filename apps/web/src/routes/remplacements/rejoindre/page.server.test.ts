import { afterEach, describe, expect, it, vi } from 'vitest';
import centre from '$centre';
import { attribution, journal, recalculerGardes, renfortGarde, responsabilite, responsabiliteDroit } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { actions, load } from './+page.server';
import { load as remplacements } from '../+page.server';
import { charger, envoyer, locaux, preparer } from '../de-test.ts';

// Un jeudi à 10 h, figé : la nuit de l'équipe 4 commence à 18 h ; l'équipe 1 d'Alice prend la semaine suivante.
afterEach(() => vi.useRealTimers());
const NUIT = { debut: '2026-12-03T18:00', fin: '2026-12-04T06:00' };

// Alice tient le rôle « Renfort polyvalent » ; l'armement est en service.
async function jeu() {
	vi.useFakeTimers({ now: new Date('2026-12-03T10:00:00+01:00'), toFake: ['Date'] });
	const j = await preparer();
	const [role] = await j.base.insert(responsabilite).values({ nom: 'Renfort polyvalent', nature: 'mission', typePerimetre: 'centre' }).returning();
	await j.base.insert(responsabiliteDroit).values({ responsabiliteId: role!.id, droit: 'RENFORT_POLYVALENT' });
	await j.base.insert(attribution).values({ personneId: j.alice.id, responsabiliteId: role!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	await j.base.insert(journal).values({ quand: maintenantParis().slice(0, 16), acteur: 'planning', action: 'armement_en_service', cibleType: 'garde', cibleId: null, details: '{}' });
	await recalculerGardes(j.base, maintenantParis(), centre.astreinte);
	return j;
}

describe('Rejoindre une garde', () => {
	it('liste les gardes des 7 jours des autres équipes ; la garde choisie, avec ses débuts au quart d’heure et les durées du centre', async () => {
		const { base, alice } = await jeu();
		const page = await charger(load, locaux(base, alice), `/remplacements/rejoindre?garde=${NUIT.debut}`);
		expect(page.gardes[0]).toMatchObject({ ...NUIT, arme: false });
		// L'équipe 1 d'Alice prend la semaine suivante : ses gardes n'y sont pas.
		expect(page.gardes.map((g: { equipe: string }) => g.equipe)).not.toContain('Équipe 1');
		expect(page.gardes.length).toBeGreaterThan(0);
		expect(page.choisie).toMatchObject(NUIT);
		expect(page.durees).toEqual([2, 3]);
		expect(page.debuts[0]).toBe('2026-12-03T18:00');
		expect(page.debuts.at(-1)).toBe('2026-12-04T04:00');
		expect(page.debuts).toContain('2026-12-03T18:15');
	});

	it('refusée à qui n’a pas le droit', async () => {
		const { base, bruno } = await jeu();
		await expect(charger(load, locaux(base, bruno), '/remplacements/rejoindre')).rejects.toMatchObject({ status: 403 });
	});

	it('toute la garde : rejoint sans accord, puis le dit dans Remplacements', async () => {
		const { base, alice } = await jeu();
		await expect(envoyer(actions, 'rejoindre', locaux(base, alice), [['debut', NUIT.debut], ['fin', NUIT.fin]])).rejects.toMatchObject({ status: 303, location: '/remplacements?fait=rejoint' });
		expect(await base.select({ debut: renfortGarde.debut, fin: renfortGarde.fin, etat: renfortGarde.etat }).from(renfortGarde)).toEqual([{ ...NUIT, etat: 'confirme' }]);
		const liste = await charger(remplacements, locaux(base, alice), '/remplacements?fait=rejoint');
		expect(liste.fait).toBe('Vous venez en renfort. Le chef de garde est prévenu.');
		expect(liste.polyvalent).toBe(true);
	});

	it('Remplacements ne dit polyvalent que le titulaire du droit', async () => {
		const { base, bruno } = await jeu();
		expect((await charger(remplacements, locaux(base, bruno), '/remplacements')).polyvalent).toBe(false);
	});

	it('quelques heures : un début et une durée ; un refus du socle se dit en phrase', async () => {
		const { base, alice, bruno } = await jeu();
		await expect(envoyer(actions, 'rejoindre', locaux(base, alice), [['debut', '2026-12-03T20:15'], ['heures', '3']])).rejects.toMatchObject({ status: 303 });
		expect(await base.select({ debut: renfortGarde.debut, fin: renfortGarde.fin }).from(renfortGarde)).toEqual([{ debut: '2026-12-03T20:15', fin: '2026-12-03T23:15' }]);
		expect(await envoyer(actions, 'rejoindre', locaux(base, alice), [['debut', '2026-12-03T21:00'], ['heures', '2']])).toMatchObject({ status: 400, data: { message: 'Vous venez déjà en renfort à ces heures.' } });
		expect(await envoyer(actions, 'rejoindre', locaux(base, alice), [['debut', '2026-12-03T21:00'], ['heures', 'beaucoup']])).toMatchObject({ status: 400, data: { message: 'Indiquez le début et la fin du renfort.' } });
		expect(await envoyer(actions, 'rejoindre', locaux(base, bruno), [['debut', NUIT.debut], ['fin', NUIT.fin]])).toMatchObject({ status: 403 });
	});
});
