import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { attribution, commenter, journal, notification, prendreConnaissance, publication, publier, repondreEvenement, responsabilite, responsabiliteDroit, voter } from '@gyro-caserne/socle';
import { maintenantParis } from '#lib/aujourdhui.ts';
import { locaux, preparer, requeteFormulaire } from '../../de-test.ts';
import { actions, load } from './+page.server';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const charger = (locals: unknown, mur: string, id: number | string) => (load as any)({ locals, params: { mur, id: String(id) } });
const demain = () => `${new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)}T19:30`;

describe('une publication seule', () => {
	it('demande la connexion ; 404 si inconnue ou d’un autre mur ; 403 sur un mur non lisible', async () => {
		const { base, chef, alice, e2 } = await preparer();
		const id = await publier(base, base.photos, chef, 'vie', { type: 'message', texte: 'Bonjour' }, maintenantParis());
		await expect(charger({ acteur: null }, 'vie', id)).rejects.toMatchObject({ status: 303, location: '/connexion' });
		await expect(charger(locaux(base, alice), 'centre', id)).rejects.toMatchObject({ status: 404 });
		await expect(charger(locaux(base, alice), 'vie', 999)).rejects.toMatchObject({ status: 404 });
		await expect(charger(locaux(base, alice), 'vie', 'abc')).rejects.toMatchObject({ status: 404 });
		const equipe2 = await publier(base, base.photos, chef, `equipe:${e2.id}`, { type: 'message', texte: 'Équipe 2' }, maintenantParis());
		await expect(charger(locaux(base, alice), `equipe:${e2.id}`, equipe2)).rejects.toMatchObject({ status: 403 });
	});

	it('tous les commentaires ; pas de suivi pour un simple lecteur', async () => {
		const { base, chef, alice, bruno } = await preparer();
		const id = await publier(base, base.photos, chef, 'centre', { type: 'annonce', texte: 'Note', priseDeConnaissance: true }, maintenantParis());
		for (const texte of ['un', 'deux', 'trois']) await commenter(base, bruno, id, texte, maintenantParis());
		const data = await charger(locaux(base, alice), 'centre', id);
		expect(data.mur).toMatchObject({ cle: 'centre' });
		expect(data.publication).toMatchObject({ id, texte: 'Note', commentaires: 3 });
		expect(data.commentaires.map((c: { texte: string }) => c.texte)).toEqual(['un', 'deux', 'trois']);
		expect(data.suivi).toBeNull();
	});

	it('suivi pour l’auteur et les modérateurs : prise de connaissance, réponses à l’événement', async () => {
		const { base, chef, alice, bruno, e1 } = await preparer();
		const annonce = await publier(base, base.photos, chef, 'centre', { type: 'annonce', texte: 'Note', priseDeConnaissance: true }, maintenantParis());
		await prendreConnaissance(base, alice, annonce, maintenantParis());
		const suivi = (await charger(locaux(base, chef), 'centre', annonce)).suivi;
		expect(suivi.priseDeConnaissance.faite.map((p: { prenom: string }) => p.prenom)).toEqual(['Alice']);
		expect(suivi.priseDeConnaissance.manquante.map((p: { prenom: string }) => p.prenom)).toEqual(['Bruno']);

		const ev = await publier(base, base.photos, alice, `equipe:${e1.id}`, { type: 'evenement', texte: 'Manœuvre', evenement: { debut: demain(), lieu: 'Caserne', convoques: 'tous' } }, maintenantParis());
		await repondreEvenement(base, alice, ev, 'present', maintenantParis());
		const deLAuteur = (await charger(locaux(base, alice), `equipe:${e1.id}`, ev)).suivi;
		expect(deLAuteur.evenement.present.map((p: { prenom: string }) => p.prenom)).toEqual(['Alice']);
		expect((await charger(locaux(base, chef), `equipe:${e1.id}`, ev)).suivi.evenement).toBeDefined();
		const vie = await publier(base, base.photos, alice, 'vie', { type: 'evenement', texte: 'Repas', evenement: { debut: demain(), lieu: 'Caserne', convoques: 'tous' } }, maintenantParis());
		expect((await charger(locaux(base, bruno), 'vie', vie)).suivi).toBeNull();
		// Sans annonce à suivre ni événement, pas de suivi même pour l’auteur.
		const message = await publier(base, base.photos, alice, 'vie', { type: 'message', texte: 'Bonjour' }, maintenantParis());
		expect((await charger(locaux(base, alice), 'vie', message)).suivi).toBeNull();
	});

	it('les gestes s’y font aussi (commenter)', async () => {
		const { base, chef, alice } = await preparer();
		const id = await publier(base, base.photos, chef, 'vie', { type: 'message', texte: 'Bonjour' }, maintenantParis());
		const request = await requeteFormulaire([['id', String(id)], ['texte', 'Merci']]);
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		expect(await (actions.commenter as any)({ locals: locaux(base, alice), params: { mur: 'vie', id: String(id) }, request })).toMatchObject({ succes: 'Commentaire publié.' });
		expect(Object.keys(actions).sort()).toEqual(['aimer', 'commenter', 'epingler', 'fermerCommentaires', 'modifier', 'prendreConnaissance', 'relancer', 'repondre', 'supprimer', 'supprimerCommentaire', 'voter']);
	});

	it('relancer : depuis le suivi, une fois par jour ; refusé à qui ne suit pas', async () => {
		const { base, alice, bruno } = await preparer();
		const ev = await publier(base, base.photos, alice, 'vie', { type: 'evenement', texte: 'Repas', evenement: { debut: demain(), lieu: 'Caserne', convoques: 'tous' } }, maintenantParis());
		const relancer = async (qui: unknown) =>
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(actions.relancer as any)({ locals: locaux(base, qui), params: { mur: 'vie', id: String(ev) }, request: await requeteFormulaire([['id', String(ev)]]) });
		expect(await relancer(bruno)).toMatchObject({ status: 403 });
		expect(await relancer(alice)).toMatchObject({ succes: 'Relance envoyée à 2 personnes.' });
		expect(await relancer(alice)).toMatchObject({ data: { message: 'Déjà relancé aujourd’hui.' } });
		expect((await charger(locaux(base, alice), 'vie', ev)).suivi.relance).toMatchObject({ ouverte: true, par: 'Alice Test' });
	});

	it('sondage nominatif : un suivi avec qui a choisi quoi, et la relance des sans-réponse ; anonyme, pas de suivi', async () => {
		const { base, alice, bruno } = await preparer();
		const sondage = (nominatif: boolean) =>
			publier(base, base.photos, alice, 'vie', { type: 'message', texte: 'Repas', sondage: { question: 'Quel soir ?', reponses: ['Jeudi', 'Vendredi'], nominatif, ouverture: maintenantParis(), cloture: demain() } }, maintenantParis());
		const id = await sondage(true);
		await voter(base, alice, id, 1, maintenantParis());
		const suivi = (await charger(locaux(base, alice), 'vie', id)).suivi;
		expect(suivi.sondage.parReponse.map((l: { prenom: string }[]) => l.map((p) => p.prenom))).toEqual([[], ['Alice']]);
		expect(suivi.sondage.sansReponse.map((p: { prenom: string }) => p.prenom)).toContain('Bruno');
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const relancer = async (pub: number) => (actions.relancer as any)({ locals: locaux(base, alice), params: { mur: 'vie', id: String(pub) }, request: await requeteFormulaire([['id', String(pub)]]) });
		expect(await relancer(id)).toMatchObject({ succes: expect.stringMatching(/^Relance envoyée à \d+ personnes?\.$/) });
		const anonyme = await sondage(false);
		expect((await charger(locaux(base, alice), 'vie', anonyme)).suivi).toBeNull();
		expect(await relancer(anonyme)).toMatchObject({ data: { message: 'Ce sondage est anonyme. On ne sait pas qui n’a pas répondu.' } });
		expect((await charger(locaux(base, bruno), 'vie', id)).suivi).toBeNull();
	});

	it('le titulaire du droit de suivi voit le suivi d’une manœuvre du planning', async () => {
		const { base, bruno, e2 } = await preparer();
		const [role] = await base.insert(responsabilite).values({ nom: 'Suivi des activités', nature: 'mission', typePerimetre: 'centre' }).returning();
		await base.insert(responsabiliteDroit).values({ responsabiliteId: role!.id, droit: 'SUIVRE_PLANNING' });
		await base.insert(attribution).values({ personneId: bruno.id, responsabiliteId: role!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
		const [m] = await base.insert(publication).values({ mur: 'centre', auteur: 'planning', type: 'evenement', texte: 'Manœuvre Incendie', creeLe: maintenantParis(), debut: demain(), lieu: 'Caserne', convoques: JSON.stringify([e2.id]) }).returning();
		const data = await charger(locaux(base, bruno), 'centre', m!.id);
		expect(data.publication.droits.suivre).toBe(true);
		expect(data.suivi.evenement.sans_reponse.map((p: { prenom: string }) => p.prenom)).toEqual(['Bruno']);
		expect(data.suivi.relance).toEqual({ ouverte: true, aRelancer: 0, par: null });
	});
});

// Depuis la page de la publication : le mur de l'adresse et la publication visée.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const agir = async (nom: string, locals: unknown, mur: string, corps: [string, string][]) => (actions as any)[nom]({ locals, params: { mur, id: corps[0]?.[1] ?? '' }, request: await requeteFormulaire(corps) });

describe('gérer la publication', () => {
	it('l’auteur modifie ; un autre agent ne supprime pas ; le chef épingle et supprime', async () => {
		const { base, chef, alice, bruno } = await preparer();
		const id = String(await publier(base, base.photos, alice, 'vie', { type: 'message', texte: 'Avant' }, maintenantParis()));
		expect(await agir('modifier', locaux(base, alice), 'vie', [['id', id], ['texte', 'Après']])).toMatchObject({ cible: 'gerer', succes: 'Publication modifiée.' });
		expect(await agir('modifier', locaux(base, alice), 'vie', [['id', id], ['texte', '']])).toMatchObject({ status: 400, data: { cible: 'gerer', message: 'Écrivez le texte de la publication.' } });
		expect(await agir('supprimer', locaux(base, bruno), 'vie', [['id', id], ['confirmation', 'oui']])).toMatchObject({ status: 403, data: { cible: `publication:${id}` } });
		expect(await agir('epingler', locaux(base, alice), 'vie', [['id', id], ['oui', '1']])).toMatchObject({ status: 403 });
		expect(await agir('epingler', locaux(base, chef), 'vie', [['id', id], ['oui', '1']])).toMatchObject({ succes: 'Publication épinglée.' });
		expect((await base.select().from(publication))[0]).toMatchObject({ texte: 'Après', epinglee: 1 });
		expect(await agir('epingler', locaux(base, chef), 'vie', [['id', id], ['oui', '0']])).toMatchObject({ succes: 'Épingle retirée.' });
		expect(await agir('supprimer', locaux(base, chef), 'vie', [['id', id]])).toMatchObject({ status: 400, data: { cible: 'supprimer', message: 'Cochez « Je confirme » pour supprimer la publication.' } });
		expect(await base.select().from(publication)).toHaveLength(1);
		// Supprimée, la page n'existe plus : retour au mur, qui le dit.
		await expect(agir('supprimer', locaux(base, chef), 'vie', [['id', id], ['confirmation', 'oui']])).rejects.toMatchObject({ status: 303, location: '/echanges/vie?supprimee' });
		expect(await base.select().from(publication)).toHaveLength(0);
		expect(await base.select().from(journal).where(eq(journal.action, 'supprimer_publication'))).toHaveLength(1);
	});

	it('modifier avec une mention : écrite par identifiant, et la personne nouvellement mentionnée prévenue', async () => {
		const { base, alice, bruno } = await preparer();
		const id = String(await publier(base, base.photos, alice, 'vie', { type: 'message', texte: 'Avant' }, maintenantParis()));
		const taches: Promise<unknown>[] = [];
		const locals = { ...locaux(base, alice), enArrierePlan: (t: Promise<unknown>) => taches.push(t) };
		expect(await agir('modifier', locals, 'vie', [['id', id], ['texte', 'Après, @Bruno Test'], ['mentions', JSON.stringify([{ id: bruno.id, nom: 'Bruno Test' }])]])).toMatchObject({ succes: 'Publication modifiée.' });
		await Promise.all(taches);
		expect((await base.select().from(publication))[0]!.texte).toBe(`Après, @[Bruno Test](${bruno.id})`);
		expect(await base.select({ p: notification.personneId, mention: notification.mention }).from(notification)).toEqual([{ p: bruno.id, mention: 1 }]);
	});

	it('onzième épingle refusée, message sous la publication', async () => {
		const { base, chef } = await preparer();
		for (let i = 0; i < 10; i++) await publier(base, base.photos, chef, 'vie', { type: 'message', texte: `n°${i}` }, maintenantParis());
		await base.update(publication).set({ epinglee: 1 });
		const id = String(await publier(base, base.photos, chef, 'vie', { type: 'message', texte: 'Onzième' }, maintenantParis()));
		expect(await agir('epingler', locaux(base, chef), 'vie', [['id', id], ['oui', '1']])).toMatchObject({
			status: 400,
			data: { cible: 'gerer', message: 'Dix publications sont déjà épinglées. Désépinglez-en une d’abord' }
		});
	});

	it('une publication d’un autre mur que celui de l’adresse, ou inconnue : 404', async () => {
		const { base, chef, alice, bruno, e2 } = await preparer();
		const id = String(await publier(base, base.photos, bruno, `equipe:${e2.id}`, { type: 'message', texte: 'Équipe 2' }, maintenantParis()));
		expect(await agir('supprimer', locaux(base, alice), 'vie', [['id', id], ['confirmation', 'oui']])).toMatchObject({ status: 404 });
		expect(await agir('supprimer', locaux(base, alice), 'vie', [['id', '999'], ['confirmation', 'oui']])).toMatchObject({ status: 404 });
		// Le chef peut supprimer partout, mais seulement depuis le mur de la publication.
		const vie = String(await publier(base, base.photos, bruno, 'vie', { type: 'message', texte: 'Vie' }, maintenantParis()));
		expect(await agir('supprimer', locaux(base, chef), 'centre', [['id', vie], ['confirmation', 'oui']])).toMatchObject({ status: 404, data: { message: 'Cette publication n’existe plus.' } });
		expect(await agir('epingler', locaux(base, chef), `equipe:${e2.id}`, [['id', vie], ['oui', '1']])).toMatchObject({ status: 404 });
		expect(await agir('supprimer', locaux(base, alice), 'vie', [['id', 'abc'], ['confirmation', 'oui']])).toMatchObject({ status: 400 });
		expect(await base.select().from(publication)).toHaveLength(2);
	});

	it('les retours des gestes de gestion vont au bloc « Gérer la publication »', async () => {
		const { base, chef } = await preparer();
		const id = String(await publier(base, base.photos, chef, 'vie', { type: 'message', texte: 'Note' }, maintenantParis()));
		expect(await agir('fermerCommentaires', locaux(base, chef), 'vie', [['id', id], ['oui', '1']])).toMatchObject({ cible: 'gerer', succes: 'Commentaires fermés.' });
		expect(await agir('epingler', locaux(base, chef), 'vie', [['id', id], ['oui', '1']])).toMatchObject({ cible: 'gerer', succes: 'Publication épinglée.' });
	});

	it('une publication autre que celle de l’adresse : refusée (404)', async () => {
		const { base, chef } = await preparer();
		const une = String(await publier(base, base.photos, chef, 'vie', { type: 'message', texte: 'Une' }, maintenantParis()));
		const autre = String(await publier(base, base.photos, chef, 'vie', { type: 'message', texte: 'Autre' }, maintenantParis()));
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const viser = async (nom: string, champs: [string, string][]) => (actions as any)[nom]({ locals: locaux(base, chef), params: { mur: 'vie', id: une }, request: await requeteFormulaire([['id', autre], ...champs]) });
		expect(await viser('epingler', [['oui', '1']])).toMatchObject({ status: 404 });
		expect(await viser('commenter', [['texte', 'Salut']])).toMatchObject({ status: 404 });
		expect(await viser('supprimer', [['confirmation', 'oui']])).toMatchObject({ status: 404 });
		expect(await base.select().from(publication)).toHaveLength(2);
	});
});

