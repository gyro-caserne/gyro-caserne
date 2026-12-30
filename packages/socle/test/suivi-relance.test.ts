import { and, eq, isNotNull } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import { droitsDe, type Acteur } from '../src/droits.ts';
import { relancer, repondreEvenement, suiviPublication, voter } from '../src/actions/interactions.ts';
import { lireMur, lirePublication, publier } from '../src/actions/publications.ts';
import { DonneeInvalide, RefusDroit } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { filDeNotifications } from '../src/notifications.ts';
import { abonnementPush, affectationEquipe, attribution, envoiPush, equipe, notification, personne, profil, publication, relanceEvenement, responsabilite, responsabiliteDroit } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

const maintenant = '2026-12-01T10:00';
const aujourdhui = '2026-12-01';
const superAdmin: Acteur = { type: 'super', email: 'admin@exemple.fr' };
const acteur = (id: number): Acteur => ({ type: 'personne', id });

// Un centre : chef de centre, Marc Petit (rôle « Suivi des activités »), Garde Un (le même droit, tenu pour l'équipe 1), des agents des équipes 1 et 2.
async function jeu() {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agentProfil] = await base.select().from(profil).where(eq(profil.typePersonne, 'agent'));
	const roles = await base.select().from(responsabilite);
	const role = (nom: string) => roles.find((r) => r.nom === nom)!.id;
	const [e1, e2] = await base.select().from(equipe).orderBy(equipe.ordreRotation);
	const nouvelle = async (prenom: string, nom: string, equipeId?: number) => {
		const [p] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom, profilId: agentProfil!.id }).returning();
		if (equipeId) await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId, debut: '2026-01-01' });
		return p!.id;
	};
	const nommer = (personneId: number, responsabiliteId: number, perimetre: { type: 'centre' | 'equipe'; id?: number }) =>
		base.insert(attribution).values({ personneId, responsabiliteId, perimetreType: perimetre.type, perimetreId: perimetre.id ?? null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	const chef = await nouvelle('Chef', 'Centre');
	await nommer(chef, role('Chef de centre'), { type: 'centre' });
	const [suiviRole] = await base.insert(responsabilite).values({ nom: 'Suivi des activités', nature: 'mission', typePerimetre: 'centre' }).returning();
	await base.insert(responsabiliteDroit).values({ responsabiliteId: suiviRole!.id, droit: 'SUIVRE_PLANNING' });
	const marc = await nouvelle('Marc', 'Petit');
	await nommer(marc, suiviRole!.id, { type: 'centre' });
	// Un rôle créé par le centre, tenu pour une équipe : « Suivi des manœuvres de l'équipe ».
	const [parEquipe] = await base.insert(responsabilite).values({ nom: 'Suivi des manœuvres de l’équipe', nature: 'mission', typePerimetre: 'equipe' }).returning();
	await base.insert(responsabiliteDroit).values({ responsabiliteId: parEquipe!.id, droit: 'SUIVRE_PLANNING' });
	const chefDeGarde = await nouvelle('Garde', 'Un', e1!.id);
	await nommer(chefDeGarde, parEquipe!.id, { type: 'equipe', id: e1!.id });
	const alice = await nouvelle('Alice', 'Martin', e1!.id);
	const bruno = await nouvelle('Bruno', 'Durand', e1!.id);
	const chloe = await nouvelle('Chloé', 'Roux', e1!.id);
	const david = await nouvelle('David', 'Leroy', e2!.id);
	// Une manœuvre du planning, convoquant l'équipe 1, dimanche 13 décembre.
	const manoeuvre = async (convoques: 'tous' | number[] = [e1!.id], champs: Partial<typeof publication.$inferInsert> = {}) => {
		const [p] = await base
			.insert(publication)
			.values({ mur: 'centre', auteur: 'planning', type: 'evenement', texte: 'Manœuvre Incendie', creeLe: '2026-11-29T06:00', debut: '2026-12-13T08:30', fin: '2026-12-13T12:00', lieu: 'Caserne', convoques: JSON.stringify(convoques), ...champs })
			.returning();
		return p!.id;
	};
	return { base, chef, marc, chefDeGarde, alice, bruno, chloe, david, e1: e1!, e2: e2!, manoeuvre, nouvelle };
}

describe('sondages nominatifs', () => {
	const pdj = { sondageQuestion: 'Petit-déjeuner ?', sondageReponses: '["Croissant","Pain au chocolat","Rien pour moi"]', sondageOuverture: '2026-11-29T06:00', sondageCloture: '2026-12-11T18:00' };

	it('petit-déjeuner nominatif : qui a choisi quoi, et les convoqués sans vote, pour qui suit le planning', async () => {
		const { base, marc, alice, bruno, chloe, chefDeGarde, manoeuvre } = await jeu();
		const id = await manoeuvre(undefined, { ...pdj, sondagePlusieurs: 1, sondageNominatif: 1 });
		await voter(base, acteur(alice), id, [0, 1], maintenant);
		await voter(base, acteur(bruno), id, [2], maintenant);
		const suivi = await suiviPublication(base, acteur(marc), id, aujourdhui);
		expect(suivi.sondage!.reponses).toEqual(['Croissant', 'Pain au chocolat', 'Rien pour moi']);
		expect(suivi.sondage!.parReponse.map((l) => l.map((p) => p.prenom))).toEqual([['Alice'], ['Alice'], ['Bruno']]);
		expect(suivi.sondage!.sansReponse.map((p) => p.id).sort()).toEqual([chloe, chefDeGarde].sort());
		// La relance d'une manœuvre reste celle de la présence.
		expect(suivi.evenement).toBeDefined();
		expect((await lirePublication(base, acteur(alice), id, maintenant)).publication.sondage!.nominatif).toBe(true);
	});

	it('anonyme : ni noms ni sans-réponse, et pas de relance du sondage', async () => {
		const { base, chef, alice, bruno } = await jeu();
		const dates = { ouverture: maintenant, cloture: '2026-12-05T18:00' };
		const id = await publier(base, base.photos, acteur(chef), 'vie', { type: 'message', texte: 'Sortie', sondage: { question: 'Où ?', reponses: ['Mer', 'Montagne'], ...dates } }, maintenant);
		await voter(base, acteur(alice), id, 0, maintenant);
		expect((await suiviPublication(base, acteur(chef), id, aujourdhui)).sondage).toBeUndefined();
		expect((await lirePublication(base, acteur(bruno), id, maintenant)).publication.sondage!.nominatif).toBe(false);
		await expect(relancer(base, acteur(chef), id, maintenant)).rejects.toThrow('Sondage anonyme');
	});

	it('nominatif hors événement : les membres du mur sans vote, relancés une fois par jour, avec la question', async () => {
		const { base, chef, alice, bruno, chloe, chefDeGarde, e1 } = await jeu();
		const dates = { ouverture: maintenant, cloture: '2026-12-05T18:00' };
		const id = await publier(base, base.photos, acteur(chefDeGarde), `equipe:${e1.id}`, { type: 'message', texte: 'Repas d’équipe', sondage: { question: 'Quel soir ?', reponses: ['Jeudi', 'Vendredi'], nominatif: true, ...dates } }, maintenant);
		await voter(base, acteur(alice), id, 1, maintenant);
		const suivi = await suiviPublication(base, acteur(chefDeGarde), id, aujourdhui, maintenant);
		expect(suivi.sondage!.parReponse.map((l) => l.map((p) => p.prenom))).toEqual([[], ['Alice']]);
		expect(suivi.sondage!.sansReponse.map((p) => p.id).sort()).toEqual([bruno, chloe, chefDeGarde].sort());
		expect(suivi.relance).toEqual({ ouverte: true, aRelancer: 2, par: null });
		await base.insert(abonnementPush).values({ personneId: chloe, endpoint: 'https://push/chloe', p256dh: 'x', auth: 'x', creeLe: maintenant });
		expect(await relancer(base, acteur(chefDeGarde), id, maintenant)).toBe(2);
		const ligne = (await filDeNotifications(base, acteur(bruno), maintenant)).lignes[0]!;
		expect(ligne).toMatchObject({ type: 'relance', phrase: 'Garde Un vous demande de répondre au sondage « Quel soir ? ».' });
		const [envoi] = await base.select().from(envoiPush);
		expect(JSON.parse(envoi!.donnees)).toMatchObject({ titre: 'Repas d’équipe', texte: 'Garde Un vous demande de répondre au sondage « Quel soir ? ».' });
		await expect(relancer(base, acteur(chef), id, maintenant)).rejects.toThrow('Déjà relancé aujourd’hui');
		// Fermé : plus de relance.
		await expect(relancer(base, acteur(chefDeGarde), id, '2026-12-06T10:00')).rejects.toThrow('Sondage fermé');
		expect((await suiviPublication(base, acteur(chefDeGarde), id, '2026-12-06', '2026-12-06T10:00')).relance!.ouverte).toBe(false);
	});

	it('à plusieurs réponses, qui a voté n’est pas relancé ; pas encore ouvert, pas de relance', async () => {
		const { base, alice, bruno, chloe, chefDeGarde, e1 } = await jeu();
		const id = await publier(base, base.photos, acteur(chefDeGarde), `equipe:${e1.id}`, { type: 'message', texte: 'Dates', sondage: { question: 'Quand ?', reponses: ['Jeudi', 'Vendredi', 'Samedi'], plusieurs: true, nominatif: true, ouverture: maintenant, cloture: '2026-12-05T18:00' } }, maintenant);
		await voter(base, acteur(alice), id, [0, 2], maintenant);
		await voter(base, acteur(bruno), id, [1], maintenant);
		const suivi = await suiviPublication(base, acteur(chefDeGarde), id, aujourdhui, maintenant);
		expect(suivi.sondage!.parReponse.map((l) => l.map((p) => p.prenom))).toEqual([['Alice'], ['Bruno'], ['Alice']]);
		expect(suivi.sondage!.sansReponse.map((p) => p.id).sort()).toEqual([chloe, chefDeGarde].sort());
		expect(await relancer(base, acteur(chefDeGarde), id, maintenant)).toBe(1);
		const plusTard = await publier(base, base.photos, acteur(chefDeGarde), `equipe:${e1.id}`, { type: 'message', texte: 'Plus tard', sondage: { question: 'Quand ?', reponses: ['Oui', 'Non'], nominatif: true, ouverture: '2026-12-03T10:00', cloture: '2026-12-05T18:00' } }, maintenant);
		await expect(relancer(base, acteur(chefDeGarde), plusTard, maintenant)).rejects.toThrow('Sondage pas encore ouvert');
	});

	it('une personne d’un profil extérieur qui n’a le mur qu’en lecture n’est ni attendue ni relancée', async () => {
		const { base, chef, alice } = await jeu();
		const [lectrice] = await base.insert(profil).values({ nom: 'Amie', typePersonne: 'exterieur', mursOuverts: JSON.stringify({ vie: 'lecture' }) }).returning();
		const [ecrivain] = await base.insert(profil).values({ nom: 'Réserve', typePersonne: 'exterieur', mursOuverts: JSON.stringify({ vie: 'ecriture' }) }).returning();
		const [lit] = await base.insert(personne).values({ email: 'lit@exemple.fr', prenom: 'Lise', nom: 'Lectrice', profilId: lectrice!.id }).returning();
		const [ecrit] = await base.insert(personne).values({ email: 'ecrit@exemple.fr', prenom: 'Eric', nom: 'Reserve', profilId: ecrivain!.id }).returning();
		const id = await publier(base, base.photos, acteur(chef), 'vie', { type: 'message', texte: 'Sortie', sondage: { question: 'Où ?', reponses: ['Mer', 'Montagne'], nominatif: true, ouverture: maintenant, cloture: '2026-12-05T18:00' } }, maintenant);
		await voter(base, acteur(alice), id, 0, maintenant);
		const attendus = (await suiviPublication(base, acteur(chef), id, aujourdhui, maintenant)).sondage!.sansReponse.map((p) => p.id);
		expect(attendus).toContain(ecrit!.id);
		expect(attendus).not.toContain(lit!.id);
	});
});

describe('droit de suivi des activités du planning', () => {
	it('le titulaire suit les publications du planning comme un modérateur ; un agent non ; rien de plus ailleurs', async () => {
		const { base, marc, alice, manoeuvre } = await jeu();
		const id = await manoeuvre();
		expect((await lirePublication(base, acteur(marc), id, maintenant)).publication.droits).toMatchObject({ suivre: true, supprimer: false, epingler: false });
		expect((await lirePublication(base, acteur(alice), id, maintenant)).publication.droits.suivre).toBe(false);
		await expect(suiviPublication(base, acteur(alice), id, aujourdhui)).rejects.toThrow(RefusDroit);
		expect((await suiviPublication(base, acteur(marc), id, aujourdhui)).evenement!.sans_reponse.map((p) => p.nom)).toEqual(['Durand', 'Martin', 'Roux', 'Un']);
		// Un événement publié par un agent : le droit ne donne rien.
		const vie = await publier(base, base.photos, acteur(alice), 'vie', { type: 'evenement', texte: 'Pot', evenement: { debut: '2026-12-10T19:00', lieu: 'Caserne', convoques: 'tous' } }, maintenant);
		expect((await lirePublication(base, acteur(marc), vie, maintenant)).publication.droits.suivre).toBe(false);
		await expect(suiviPublication(base, acteur(marc), vie, aujourdhui)).rejects.toThrow(RefusDroit);
		expect((await lirePublication(base, acteur(alice), vie, maintenant)).publication.droits.suivre).toBe(true);
	});

	it('tenu sur une équipe : les manœuvres qui la convoquent (ou tout le centre), pas les autres', async () => {
		const { base, chefDeGarde, e1, e2, manoeuvre } = await jeu();
		const vue = async (id: number) => (await lirePublication(base, acteur(chefDeGarde), id, maintenant)).publication.droits.suivre;
		expect(await vue(await manoeuvre([e1.id]))).toBe(true);
		expect(await vue(await manoeuvre('tous'))).toBe(true);
		expect(await vue(await manoeuvre([e2.id]))).toBe(false);
	});

	it('le titulaire voit les résultats du petit-déjeuner', async () => {
		const { base, marc, alice, manoeuvre } = await jeu();
		const id = await manoeuvre(undefined, { sondageQuestion: 'Petit-déjeuner ?', sondageReponses: '["Oui","Non"]', sondageOuverture: '2026-11-29T06:00', sondageCloture: '2026-12-11T18:00' });
		expect((await lirePublication(base, acteur(marc), id, maintenant)).publication.sondage!.resultats).toEqual([0, 0]);
		expect((await lirePublication(base, acteur(alice), id, maintenant)).publication.sondage!.resultats).toBeNull();
	});

	it('sur le mur, sans requête de plus une fois les droits lus par l’en-tête', async () => {
		const { base, marc, manoeuvre } = await jeu();
		await manoeuvre();
		await droitsDe(base, acteur(marc), aujourdhui);
		const avant = base.requetes;
		const mur = await lireMur(base, acteur(marc), 'centre', {}, maintenant);
		expect(base.requetes - avant).toBe(3);
		expect(mur.publications[0]!.droits.suivre).toBe(true);
	});
});

describe('relancer', () => {
	const fil = (base: Awaited<ReturnType<typeof jeu>>['base']) => base.select().from(notification).where(isNotNull(notification.relancePar));

	it('les convoqués sans réponse, pas les incertains ni ceux qui ont répondu, ni celui qui relance ; message et trace', async () => {
		const { base, marc, alice, bruno, chloe, chefDeGarde, manoeuvre } = await jeu();
		const id = await manoeuvre();
		await repondreEvenement(base, acteur(alice), id, 'present', maintenant);
		await repondreEvenement(base, acteur(bruno), id, 'incertain', maintenant);
		await base.insert(abonnementPush).values({ personneId: chloe, endpoint: 'https://push/chloe', p256dh: 'x', auth: 'x', creeLe: maintenant });
		expect(await relancer(base, acteur(chefDeGarde), id, maintenant)).toBe(1);
		expect((await fil(base)).map((n) => [n.personneId, n.relancePar])).toEqual([[chloe, chefDeGarde]]);
		const [envoi] = await base.select().from(envoiPush);
		expect(JSON.parse(envoi!.donnees)).toMatchObject({ titre: 'Manœuvre Incendie', texte: 'Garde Un vous demande de répondre à la manœuvre du dimanche 13 décembre.', url: `/echanges/centre/${id}` });
		const ligne = (await filDeNotifications(base, acteur(chloe), maintenant)).lignes[0]!;
		expect(ligne).toMatchObject({ type: 'relance', publicationId: id, auteur: { prenom: 'Garde', nom: 'Un' }, phrase: 'Garde Un vous demande de répondre à la manœuvre du dimanche 13 décembre.', extrait: 'Manœuvre Incendie' });
		// La trace, vue de tous ceux qui peuvent relancer.
		for (const qui of [marc, chefDeGarde]) expect((await suiviPublication(base, acteur(qui), id, aujourdhui)).relance).toEqual({ ouverte: true, aRelancer: qui === chefDeGarde ? 1 : 2, par: 'Garde Un' });
	});

	it('une relance par événement et par jour, toutes personnes confondues ; le lendemain, de nouveau', async () => {
		const { base, marc, chef, manoeuvre } = await jeu();
		const id = await manoeuvre();
		expect(await relancer(base, acteur(marc), id, maintenant)).toBe(4);
		await expect(relancer(base, acteur(chef), id, '2026-12-01T23:59')).rejects.toThrow('Déjà relancé aujourd’hui');
		expect((await fil(base)).length).toBe(4);
		expect((await suiviPublication(base, acteur(chef), id, '2026-12-02')).relance!.par).toBeNull();
		expect(await relancer(base, acteur(chef), id, '2026-12-02T08:00')).toBe(4);
	});

	it('deux clics simultanés ne relancent qu’une fois', async () => {
		const { base, marc, chef, manoeuvre } = await jeu();
		const id = await manoeuvre();
		const issues = await Promise.allSettled([relancer(base, acteur(marc), id, maintenant), relancer(base, acteur(chef), id, maintenant)]);
		expect(issues.map((i) => i.status).sort()).toEqual(['fulfilled', 'rejected']);
		expect((await fil(base)).length).toBe(4);
		expect(await base.select().from(relanceEvenement)).toHaveLength(1);
	});

	it('qui peut relancer : auteur, modérateurs du mur, titulaire du droit pour le planning ; un envoi fabriqué ne passe pas', async () => {
		const { base, alice, bruno, marc, chef, chefDeGarde, e2, manoeuvre } = await jeu();
		const id = await manoeuvre();
		await expect(relancer(base, acteur(alice), id, maintenant)).rejects.toThrow(RefusDroit);
		await expect(relancer(base, acteur(chefDeGarde), await manoeuvre([e2.id]), maintenant)).rejects.toThrow(RefusDroit);
		await expect(relancer(base, superAdmin, id, maintenant)).rejects.toThrow(DonneeInvalide);
		// Un événement d'un agent sur Vie du centre : l'auteur, le chef (modérateur) ; pas le titulaire du droit.
		const vie = await publier(base, base.photos, acteur(alice), 'vie', { type: 'evenement', texte: 'Pot de départ', evenement: { debut: '2026-12-13T19:00', lieu: 'Caserne', convoques: 'tous' } }, maintenant);
		await expect(relancer(base, acteur(marc), vie, maintenant)).rejects.toThrow(RefusDroit);
		await expect(relancer(base, acteur(bruno), vie, maintenant)).rejects.toThrow(RefusDroit);
		expect(await relancer(base, acteur(alice), vie, maintenant)).toBeGreaterThan(0);
		const [envoye] = await base.select().from(notification).where(and(eq(notification.publicationId, vie), isNotNull(notification.relancePar)));
		expect(envoye).toBeDefined();
		const vu = (await filDeNotifications(base, acteur(envoye!.personneId), maintenant)).lignes.find((l) => l.type === 'relance');
		expect(vu).toMatchObject({ phrase: 'Alice Martin vous demande de répondre à l’événement du dimanche 13 décembre.' });
		await expect(relancer(base, acteur(chef), vie, '2026-12-02T08:00')).resolves.toBeGreaterThan(0);
	});

	it('rien pour un événement annulé, commencé, sans personne à relancer, ou qui n’en est pas un', async () => {
		const { base, marc, alice, bruno, chloe, chefDeGarde, manoeuvre } = await jeu();
		await expect(relancer(base, acteur(marc), await manoeuvre(undefined, { annuleeLe: '2026-11-30T10:00' }), maintenant)).rejects.toThrow('Cet événement est annulé');
		await expect(relancer(base, acteur(marc), await manoeuvre(undefined, { debut: '2026-12-01T09:00' }), maintenant)).rejects.toThrow('Cet événement a commencé');
		const id = await manoeuvre();
		for (const qui of [alice, bruno, chloe, chefDeGarde]) await repondreEvenement(base, acteur(qui), id, 'absent', maintenant);
		await expect(relancer(base, acteur(marc), id, maintenant)).rejects.toThrow('Tout le monde a répondu');
		// Le seul sans réponse est celui qui relance : personne d'autre.
		const seul = await manoeuvre();
		for (const qui of [alice, bruno, chloe]) await repondreEvenement(base, acteur(qui), seul, 'present', maintenant);
		await expect(relancer(base, acteur(chefDeGarde), seul, maintenant)).rejects.toThrow('Personne d’autre à relancer');
		expect((await suiviPublication(base, acteur(marc), id, aujourdhui)).relance).toEqual({ ouverte: true, aRelancer: 0, par: null });
		const message = await publier(base, base.photos, acteur(alice), 'vie', { type: 'message', texte: 'Bonjour' }, maintenant);
		await expect(relancer(base, acteur(alice), message, maintenant)).rejects.toThrow('Pas un événement');
		expect(await base.select().from(relanceEvenement)).toEqual([]);
		expect((await suiviPublication(base, acteur(marc), await manoeuvre(undefined, { annuleeLe: '2026-11-30T10:00' }), aujourdhui)).relance!.ouverte).toBe(false);
	});
});
