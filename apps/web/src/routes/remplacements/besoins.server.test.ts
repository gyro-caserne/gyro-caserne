import { afterEach, describe, expect, it, vi } from 'vitest';
import centre from '$centre';
import { journal, recalculerGardes } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { actions, load } from './+page.server';
import { actions as actionsAccueil, load as accueil } from '../+page.server';
import { charger, envoyer, locaux, preparer } from './de-test.ts';

type Besoin = { debut: string; chef: boolean; peutVenir: boolean; mien: { id: number; etat: string } | null; renforts: { id: number; nom: string; etat: string }[] };

// Un jeudi à 10 h, figé : la nuit de l'équipe 4 commence à 18 h, et l'équipe 1 d'Alice prend la semaine suivante.
// Sans cela, le test dépendait de l'heure de passage : le soir, Alice n'avait plus de garde où venir.
afterEach(() => vi.useRealTimers());

describe('gardes à armer, dans Remplacements et sur l’accueil', () => {
	it('Alice propose de venir depuis l’accueil ; le chef de centre confirme dans Remplacements ; un geste refusé le dit sur la carte', async () => {
		vi.useFakeTimers({ now: new Date('2026-12-03T10:00:00+01:00'), toFake: ['Date'] });
		const jeu = await preparer();
		// Une personne par équipe : aucune garde n'est armée. L'armement est en service (premier réveil passé).
		await jeu.base.insert(journal).values({ quand: maintenantParis().slice(0, 16), acteur: 'planning', action: 'armement_en_service', cibleType: 'garde', cibleId: null, details: '{}' });
		await recalculerGardes(jeu.base, maintenantParis(), centre.astreinte);
		const pourAlice = (await charger(load, locaux(jeu.base, jeu.alice), '/remplacements')).besoins as Besoin[];
		const venir = pourAlice.find((b) => b.peutVenir)!;
		expect(venir.debut).toBe('2026-12-03T18:00');
		expect(await envoyer(actionsAccueil, 'peuxVenir', locaux(jeu.base, jeu.alice), [['debut', venir.debut]])).toEqual({ cible: 'garde', succes: 'C’est noté. Le chef de garde va confirmer ou décliner, vous serez prévenu.' });
		expect(await envoyer(actionsAccueil, 'peuxVenir', locaux(jeu.base, jeu.alice), [['debut', venir.debut]])).toMatchObject({ status: 400, data: { cible: 'garde', message: 'Vous avez déjà proposé de venir.' } });
		const pourLeChef = (await charger(load, locaux(jeu.base, jeu.chef), '/remplacements')).besoins as Besoin[];
		const carte = pourLeChef.find((b) => b.debut === venir.debut)!;
		expect(carte.chef).toBe(true);
		const [renfort] = carte.renforts;
		expect(renfort).toMatchObject({ nom: 'Alice Test', etat: 'propose' });
		expect(await envoyer(actions, 'confirmerRenfort', locaux(jeu.base, jeu.chef), [['id', String(renfort!.id)]])).toEqual({ cible: 'garde', succes: 'Renfort confirmé. L’agent est prévenu.' });
		// Alice voit son renfort sur l'accueil, et peut se retirer.
		const page = await charger(accueil, locaux(jeu.base, jeu.alice), '/');
		expect((page.aNePasManquer.besoins as Besoin[]).find((b) => b.debut === venir.debut)?.mien).toMatchObject({ etat: 'confirme' });
		expect(await envoyer(actionsAccueil, 'retirerRenfort', locaux(jeu.base, jeu.alice), [['id', String(renfort!.id)]])).toMatchObject({ cible: 'garde' });
	});
});
