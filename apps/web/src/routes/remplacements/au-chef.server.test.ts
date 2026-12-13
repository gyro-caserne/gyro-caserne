import { describe, expect, it } from 'vitest';
import centre from '$centre';
import { demanderRemplacement, pourDemander } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { actions, load } from './+page.server';
import { load as detail } from './[id]/+page.server';
import { actions as actionsApres, load as apres } from './[id]/partir/+page.server';
import { actions as actionsDemander } from './demander/+page.server';
import { actions as actionsPartir, load as partir } from './partir/+page.server';
import { actions as actionsManoeuvre, load as manoeuvre } from './manoeuvre/chef/+page.server';
import { charger, envoyer, locaux, preparer } from './de-test.ts';

// La première nuit libre d'Alice : toujours à venir, quelle que soit l'heure du test.
async function premiereNuit(jeu: Awaited<ReturnType<typeof preparer>>) {
	const { semaines } = await pourDemander(jeu.base, jeu.alice, maintenantParis(), centre.astreinte);
	return semaines.flatMap((s) => s.tranches).find((t) => t.etat === 'libre')!;
}
const idDe = (location: string) => Number(/\/remplacements\/(\d+)\?envoyee$/.exec(location)![1]);

describe('demandes au chef, depuis les écrans', () => {
	it('Alice part sans remplaçant sur une nuit ; le chef la trouve « À valider » et l’accepte', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		expect(await envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['mode', 'partir'], ['periode', `${nuit.debut}|${nuit.fin}`]])).toMatchObject({ status: 400, data: { message: 'Choisissez un motif.' } });
		const fait = await envoyer(actionsDemander, 'default', locaux(jeu.base, jeu.alice), [['mode', 'partir'], ['periode', `${nuit.debut}|${nuit.fin}`], ['raison', 'Malade'], ['precision', 'Grippe']]).catch((r: { status: number; location: string }) => r);
		expect(fait).toMatchObject({ status: 303 });
		const id = idDe(fait.location);
		const pourLeChef = await charger(load, locaux(jeu.base, jeu.chef), '/remplacements?onglet=a-valider');
		expect(pourLeChef.aValider.map((v: { id: number; auChef: string; raison: string }) => [v.id, v.auChef, v.raison])).toEqual([[id, 'partir', 'Malade']]);
		expect(await envoyer(actions, 'valider', locaux(jeu.base, jeu.chef), [['id', String(id)]])).toEqual({ succes: expect.any(String) });
		const vue = await charger(detail, locaux(jeu.base, jeu.alice), `/remplacements/${id}`, { id: String(id) });
		expect(vue.demande).toMatchObject({ etat: 'conclue', auChef: 'partir', raison: 'Malade' });
		// Bruno n'a rien à voir.
		await expect(charger(detail, locaux(jeu.base, jeu.bruno), `/remplacements/${id}`, { id: String(id) })).rejects.toMatchObject({ status: 403 });
		// Alice revient finalement : un geste de la liste, sans demander au chef.
		expect(await envoyer(actions, 'revenir', locaux(jeu.base, jeu.bruno), [['id', String(id)]])).toMatchObject({ status: 403 });
		expect(await envoyer(actions, 'revenir', locaux(jeu.base, jeu.alice), [['id', String(id)]])).toEqual({ succes: 'C’est noté. Les chefs sont prévenus de votre retour.' });
		const revenue = await charger(detail, locaux(jeu.base, jeu.alice), `/remplacements/${id}`, { id: String(id) });
		expect(revenue.demande).toMatchObject({ motif: 'Revenu finalement', gestes: { revenir: false } });
	});

	it('une demande de remplacement sans preneur devient une demande au chef', async () => {
		const jeu = await preparer();
		const nuit = await premiereNuit(jeu);
		const ouverte = await demanderRemplacement(jeu.base, jeu.alice, { periodes: [{ debut: nuit.debut, fin: nuit.fin }] }, maintenantParis(), centre.astreinte);
		expect(await charger(apres, locaux(jeu.base, jeu.alice), `/remplacements/${ouverte}/partir`, { id: String(ouverte) })).toMatchObject({ id: ouverte });
		await expect(charger(apres, locaux(jeu.base, jeu.bruno), `/remplacements/${ouverte}/partir`, { id: String(ouverte) })).rejects.toMatchObject({ status: 303 });
		const fait = await envoyer(actionsApres, 'default', locaux(jeu.base, jeu.alice), [['raison', 'Imprévu familial']], { id: String(ouverte) }).catch((r: { status: number; location: string }) => r);
		expect(fait).toMatchObject({ status: 303 });
		expect(idDe(fait.location)).not.toBe(ouverte);
		// Déjà close : la page renvoie à la demande.
		await expect(charger(apres, locaux(jeu.base, jeu.alice), `/remplacements/${ouverte}/partir`, { id: String(ouverte) })).rejects.toMatchObject({ status: 303, location: `/remplacements/${ouverte}` });
	});

	it('un créneau hors de son astreinte : le refus est dit sur la page', async () => {
		const jeu = await preparer();
		expect(await charger(partir, locaux(jeu.base, jeu.alice), '/remplacements/partir?duree=creneau')).toMatchObject({ duree: 'creneau' });
		expect(await envoyer(actionsPartir, 'default', locaux(jeu.base, jeu.bruno), [['duree', 'creneau'], ['debut', '2000-01-03T20:00'], ['fin', '2000-01-03T22:00'], ['raison', 'Malade']])).toMatchObject({ status: 400 });
	});

	it('la page des manœuvres : rien d’inconnu, et une manœuvre inconnue refusée à l’envoi', async () => {
		const jeu = await preparer();
		expect(await charger(manoeuvre, locaux(jeu.base, jeu.alice), '/remplacements/manoeuvre/chef?m=999999')).toMatchObject({ introuvable: true, choisie: null });
		expect(await envoyer(actionsManoeuvre, 'default', locaux(jeu.base, jeu.alice), [['m', '999999'], ['sens', 'rejoindre']])).toMatchObject({ status: 400, data: { message: 'Manœuvre inconnue, passée ou annulée.' } });
	});
});
