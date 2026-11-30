import { describe, expect, it } from 'vitest';
import centre from '$centre';
import { journal, recalculerGardes } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { actions, load } from './+page.server';
import { actions as actionsAccueil, load as accueil } from '../+page.server';
import { charger, envoyer, locaux, preparer } from './de-test.ts';

type Besoin = { debut: string; chef: boolean; peutVenir: boolean; mien: { id: number; etat: string } | null; renforts: { id: number; nom: string; etat: string }[] };

describe('gardes à armer, dans Remplacements et sur l’accueil', () => {
	it('Alice propose de venir depuis l’accueil ; le chef de centre confirme dans Remplacements ; un geste refusé le dit sur la carte', async () => {
		const jeu = await preparer();
		// Une personne par équipe : aucune garde n'est armée. L'armement est en service (premier réveil passé).
		await jeu.base.insert(journal).values({ quand: maintenantParis().slice(0, 16), acteur: 'planning', action: 'armement_en_service', cibleType: 'garde', cibleId: null, details: '{}' });
		await recalculerGardes(jeu.base, maintenantParis(), centre.astreinte);
		const pourAlice = (await charger(load, locaux(jeu.base, jeu.alice), '/remplacements')).besoins as Besoin[];
		// Une garde pas encore commencée : le test ne dépend pas de l'heure de passage.
		const plusTard = new Date(Date.parse(`${maintenantParis().slice(0, 16)}:00Z`) + 3_600_000).toISOString().slice(0, 16);
		const venir = pourAlice.find((b) => b.peutVenir && b.debut > plusTard)!;
		expect(venir).toBeDefined();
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
