import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import type { Acteur } from '../src/droits.ts';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { publier } from '../src/actions/publications.ts';
import { commenter } from '../src/actions/interactions.ts';
import { abonner, mesNotifications, notifierCommentaire, notifierPublication, suivreEquipe } from '../src/notifications.ts';
import { affectationEquipe, attribution, envoiPush, abonnementPush, equipe, equipeSuivie, notification, personne, profil, responsabilite, responsabiliteDroit } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

const maintenant = '2026-10-31T10:00';
const aujourdhui = '2026-10-31';
const acteur = (id: number): Acteur => ({ type: 'personne', id });

// Jules (équipe 1) tient le rôle « Renfort polyvalent » ; Bruno est de l'équipe 2, Chloé de l'équipe 3. Chacun a un téléphone abonné.
async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const [e1, e2, e3, e4] = await base.select().from(equipe).orderBy(equipe.ordreRotation);
	const nouvelle = async (prenom: string, equipeId: number) => {
		const [p] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom: 'Test', profilId: agent!.id }).returning();
		await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId, debut: '2026-01-01' });
		await abonner(base, acteur(p!.id), { endpoint: `https://fcm.googleapis.com/fcm/send/${prenom}`, p256dh: 'BCle', auth: 'secret', appareil: 'Téléphone' }, maintenant);
		return p!.id;
	};
	const jules = await nouvelle('Jules', e1!.id);
	const bruno = await nouvelle('Bruno', e2!.id);
	const chloe = await nouvelle('Chloe', e3!.id);
	const [role] = await base.insert(responsabilite).values({ nom: 'Renfort polyvalent', nature: 'mission', typePerimetre: 'centre' }).returning();
	await base.insert(responsabiliteDroit).values({ responsabiliteId: role!.id, droit: 'RENFORT_POLYVALENT' });
	const nommer = (id: number) => base.insert(attribution).values({ personneId: id, responsabiliteId: role!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	await nommer(jules);
	const fil = async () => (await base.select({ personneId: notification.personneId }).from(notification)).map((n) => n.personneId).sort((a, b) => a - b);
	const sonne = async () => (await base.select({ endpoint: abonnementPush.endpoint }).from(envoiPush).innerJoin(abonnementPush, eq(abonnementPush.id, envoiPush.abonnementId))).map((l) => l.endpoint.split('/').pop()).sort();
	const vider = () => base.batch([base.delete(notification), base.delete(envoiPush)]);
	return { base, e1: e1!, e2: e2!, e3: e3!, e4: e4!, jules, bruno, chloe, nommer, fil, sonne, vider };
}

describe('équipes suivies par le renfort polyvalent', () => {
	it('aucune par défaut : une publication d’une autre équipe ne le prévient pas ; suivie, elle sonne et entre dans sa cloche', async () => {
		const { base, e2, jules, bruno, fil, sonne, vider } = await jeu();
		await notifierPublication(base, await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: 'Manœuvre samedi' }, maintenant), maintenant);
		expect(await fil()).not.toContain(jules);
		expect(await sonne()).not.toContain('Jules');
		await vider();
		await suivreEquipe(base, acteur(jules), e2.id, true, maintenant);
		await notifierPublication(base, await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: 'Manœuvre dimanche' }, maintenant), maintenant);
		expect(await fil()).toContain(jules);
		expect(await sonne()).toContain('Jules');
	});

	it('il publie sur le mur d’une équipe qu’il ne suit pas : ses membres sont prévenus', async () => {
		const { base, e3, jules, chloe, fil } = await jeu();
		await notifierPublication(base, await publier(base, base.photos, acteur(jules), `equipe:${e3.id}`, { type: 'message', texte: 'Je viens samedi' }, maintenant), maintenant);
		expect(await fil()).toContain(chloe);
	});

	it('nommé dans une publication ou commenté, il est prévenu même sur une équipe qu’il ne suit pas ; @tous ne le prévient pas', async () => {
		const { base, e2, e3, jules, bruno, chloe, fil, vider } = await jeu();
		await notifierPublication(base, await publier(base, base.photos, acteur(bruno), `equipe:${e2.id}`, { type: 'message', texte: `Merci @[Jules Test](${jules})` }, maintenant), maintenant);
		expect(await fil()).toContain(jules);
		await vider();
		const [chef] = await base.select({ id: responsabilite.id }).from(responsabilite).where(eq(responsabilite.systeme, 'chef_centre'));
		await base.insert(attribution).values({ personneId: chloe, responsabiliteId: chef!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		await notifierPublication(base, await publier(base, base.photos, acteur(chloe), `equipe:${e2.id}`, { type: 'message', texte: 'Rappel @[tous](tous)' }, maintenant), maintenant);
		expect(await fil()).toEqual([bruno]);
		await vider();
		const id = await publier(base, base.photos, acteur(jules), `equipe:${e3.id}`, { type: 'message', texte: 'Je viens samedi' }, maintenant);
		await vider();
		await notifierCommentaire(base, await commenter(base, acteur(chloe), id, 'Merci', maintenant), maintenant);
		expect(await fil()).toEqual([jules]);
	});

	it('suivre : réservé au titulaire du droit, équipe active ; ne plus suivre se fait toujours', async () => {
		const { base, e1, e2, jules, bruno } = await jeu();
		await expect(suivreEquipe(base, acteur(bruno), e1.id, true, maintenant)).rejects.toBeInstanceOf(RefusDroit);
		await expect(suivreEquipe(base, acteur(jules), 999, true, maintenant)).rejects.toThrow(new DonneeInvalide('Équipe inconnue'));
		await base.update(equipe).set({ active: 0 }).where(eq(equipe.id, e2.id));
		await expect(suivreEquipe(base, acteur(jules), e2.id, true, maintenant)).rejects.toThrow(new DonneeInvalide('Équipe inconnue'));
		await base.insert(equipeSuivie).values({ personneId: bruno, equipeId: e1.id });
		await suivreEquipe(base, acteur(bruno), e1.id, false, maintenant);
		expect(await base.select().from(equipeSuivie)).toEqual([]);
		await expect(suivreEquipe(base, { type: 'super', email: 'a@b.fr' }, e1.id, true, maintenant)).rejects.toBeInstanceOf(DonneeInvalide);
	});

	it('mesNotifications : les équipes actives autres que la sienne, suivies ou non ; rien sans le droit', async () => {
		const { base, e2, e3, e4, jules, bruno } = await jeu();
		await suivreEquipe(base, acteur(jules), e3.id, true, maintenant);
		await suivreEquipe(base, acteur(jules), e3.id, true, maintenant);
		expect((await mesNotifications(base, acteur(jules), aujourdhui)).renfort).toEqual([
			{ id: e2.id, nom: e2.nom, suivie: false },
			{ id: e3.id, nom: e3.nom, suivie: true },
			{ id: e4.id, nom: e4.nom, suivie: false }
		]);
		expect((await mesNotifications(base, acteur(bruno), aujourdhui)).renfort).toBeNull();
	});
});
