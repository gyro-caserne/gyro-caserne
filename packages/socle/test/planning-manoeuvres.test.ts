import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import centreExemple from '../../../centres/exemple/centre.ts';
import { repondreEvenement, voter } from '../src/actions/interactions.ts';
import { aNePasManquer } from '../src/a-ne-pas-manquer.ts';
import { lireMur, publier, supprimerPublication } from '../src/actions/publications.ts';
import { apercusDesMurs } from '../src/apercus.ts';
import { DonneeInvalide } from '../src/erreurs.ts';
import { chargerJeuDeDepart } from '../src/jeu-de-depart.ts';
import { filDeNotifications } from '../src/notifications.ts';
import { enregistrerManoeuvre, planningDe, publierAnnee, reglerRoulement, supprimerManoeuvre } from '../src/planning/annee.ts';
import { clotureSondage, manoeuvreChangee, mercrediDeRelance, planningDuMatin } from '../src/planning/manoeuvres.ts';
import { abonnementPush, affectationEquipe, attribution, envoiPush, equipe, manoeuvre, notification, personne, profil, publication, responsabilite, voteSondage } from '../src/schema.ts';
import { baseDeTest } from './base-de-test.ts';

const saisie = '2026-11-01T10:00';

// Chef (sans équipe), Alice (équipe 1), Bruno (équipe 2), chacun un téléphone abonné ; 2026 publiée.
async function jeu({ publiee = true } = {}) {
	const base = await baseDeTest();
	await chargerJeuDeDepart(base, centreExemple);
	const [agent] = await base.select().from(profil).where(eq(profil.nom, 'Agent'));
	const ids = (await base.select().from(equipe).orderBy(equipe.ordreRotation)).map((e) => e.id);
	const nouvelle = async (prenom: string, equipeId?: number) => {
		const [p] = await base.insert(personne).values({ email: `${prenom.toLowerCase()}@exemple.fr`, prenom, nom: 'T', profilId: agent!.id }).returning();
		if (equipeId) await base.insert(affectationEquipe).values({ personneId: p!.id, equipeId, debut: '2026-01-01' });
		await base.insert(abonnementPush).values({ personneId: p!.id, endpoint: `https://fcm.googleapis.com/${prenom}`, p256dh: 'a', auth: 'b', creeLe: saisie });
		return { type: 'personne' as const, id: p!.id };
	};
	const chef = await nouvelle('Chef');
	const [r] = await base.select().from(responsabilite).where(eq(responsabilite.systeme, 'chef_centre'));
	await base.insert(attribution).values({ personneId: chef.id, responsabiliteId: r!.id, perimetreType: 'centre', perimetreId: null, debut: '2026-01-01', saisiePar: 'super:a@b.fr', saisieLe: '2026-01-01' });
	const alice = await nouvelle('Alice', ids[0]);
	const bruno = await nouvelle('Bruno', ids[1]);
	await reglerRoulement(base, chef, 2026, ids, saisie);
	if (publiee) await publierAnnee(base, chef, 2026, saisie);
	// Dimanche 29 novembre 2026, 8 h 30, équipe 1, avec petit-déjeuner.
	const id = await enregistrerManoeuvre(base, chef, { debut: '2026-11-29T08:30', theme: 'Feux de forêt', lieu: 'Caserne', convoques: [ids[0]!], petitDejeuner: true }, saisie);
	const destinataires = async () => (await base.select({ p: notification.personneId }).from(notification)).map((x) => x.p).sort();
	return { base, ids, chef, alice, bruno, id, destinataires };
}

describe('règles de date', () => {
	it('relance : le mercredi qui précède d’au moins 2 jours', () => {
		expect(mercrediDeRelance('2026-11-29')).toBe('2026-11-25');
		expect(mercrediDeRelance('2026-11-27')).toBe('2026-11-25');
		expect(mercrediDeRelance('2026-11-26')).toBe('2026-11-18');
		expect(mercrediDeRelance('2026-11-25')).toBe('2026-11-18');
	});

	it('sondage : jusqu’au vendredi précédent à 18 h, sinon jusqu’au début', () => {
		expect(clotureSondage('2026-11-29T08:30', '2026-11-15T08:00')).toBe('2026-11-27T18:00');
		expect(clotureSondage('2026-11-27T08:30', '2026-11-15T08:00')).toBe('2026-11-20T18:00');
		expect(clotureSondage('2026-11-29T08:30', '2026-11-27T19:00')).toBe('2026-11-29T08:30');
	});
});

describe('annonce à deux semaines', () => {
	it('rien à J-15 ; à J-14, un événement sur « Le centre » signé « Planning » (son icône, sans initiales), avec le sondage', async () => {
		const { base, id, alice, destinataires } = await jeu();
		expect(await planningDuMatin(base, '2026-11-14T08:00')).toEqual({ publiees: 0, relances: 0 });
		expect(await planningDuMatin(base, '2026-11-15T08:00')).toEqual({ publiees: 1, relances: 0 });
		const [p] = await base.select().from(publication);
		expect(p).toMatchObject({ mur: 'centre', auteur: 'planning', type: 'evenement', debut: '2026-11-29T08:30', lieu: 'Caserne', sondageQuestion: 'Petit-déjeuner ?', sondageCloture: '2026-11-27T18:00' });
		expect(JSON.parse(p!.sondageReponses!)).toEqual(['Oui', 'Non']);
		expect((await base.select().from(manoeuvre).where(eq(manoeuvre.id, id)))[0]!.publicationId).toBe(p!.id);
		// Seulement les convoqués : Alice (équipe 1).
		expect(await destinataires()).toEqual([alice.id]);
		// Le jour est écrit en toutes lettres.
		expect(JSON.stringify(await base.select().from(envoiPush))).toContain('dimanche 29 novembre, 8 h 30 à 11 h 30, Caserne');
		expect(await base.select().from(envoiPush)).toHaveLength(1);
		const vue = (await lireMur(base, alice, 'centre', {}, '2026-11-15T09:00')).publications[0]!;
		expect(vue.auteur).toMatchObject({ prenom: 'Planning', nom: '', appli: true, ecrireA: null });
		expect(vue.evenement).toMatchObject({ convoque: true });
		expect((await filDeNotifications(base, alice, '2026-11-15T09:00')).lignes[0]).toMatchObject({ auteur: { prenom: 'Planning', nom: '', appli: true } });
		expect((await apercusDesMurs(base, alice, '2026-11-15')).find((a) => a.cle === 'centre')!.derniere!.auteur).toBe('Planning');
		// Une seule fois.
		expect(await planningDuMatin(base, '2026-11-16T08:00')).toEqual({ publiees: 0, relances: 0 });
	});

	it('année non publiée, manœuvre annulée ou passée : rien', async () => {
		const { base } = await jeu({ publiee: false });
		expect(await planningDuMatin(base, '2026-11-20T08:00')).toEqual({ publiees: 0, relances: 0 });
		expect(await planningDuMatin(base, '2026-11-30T08:00')).toEqual({ publiees: 0, relances: 0 });
	});
});

describe('petit-déjeuner à plusieurs réponses', () => {
	const pdj = { petitDejeuner: ['Croissant', 'Pain au chocolat', 'Rien pour moi'], petitDejeunerPlusieurs: true, petitDejeunerSeul: 'Rien pour moi' };

	it('une seule réponse par défaut ; selon le centre, plusieurs, « Rien pour moi » seul', async () => {
		const { base } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		// Nominatif : la liste de commande.
		expect((await base.select().from(publication))[0]).toMatchObject({ sondagePlusieurs: 0, sondageSeul: null, sondageNominatif: 1 });
		const autre = await jeu();
		await planningDuMatin(autre.base, '2026-11-15T08:00', pdj);
		expect((await autre.base.select().from(publication))[0]).toMatchObject({ sondageReponses: JSON.stringify(pdj.petitDejeuner), sondagePlusieurs: 1, sondageSeul: 2 });
		await voter(autre.base, autre.alice, (await autre.base.select().from(publication))[0]!.id, [0, 1], '2026-11-15T09:00');
		await expect(voter(autre.base, autre.alice, (await autre.base.select().from(publication))[0]!.id, [0, 2], '2026-11-15T09:00')).rejects.toThrow('« Rien pour moi » se choisit seul');
	});

	it('une manœuvre modifiée garde le sondage publié tel quel, même si la configuration a changé', async () => {
		const { base, chef, id, ids } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00', pdj);
		await enregistrerManoeuvre(base, chef, { id, debut: '2026-11-29T08:30', theme: 'Feux de forêt', lieu: 'Parking', convoques: [ids[0]!], petitDejeuner: true }, '2026-11-16T10:00');
		expect((await base.select().from(publication))[0]).toMatchObject({ lieu: 'Parking', sondagePlusieurs: 1, sondageSeul: 2, sondageNominatif: 1 });
		// Un sondage publié anonyme (avant ce réglage) le reste après une modification.
		await base.update(publication).set({ sondageNominatif: 0 });
		await enregistrerManoeuvre(base, chef, { id, debut: '2026-11-29T08:30', theme: 'Feux de forêt', lieu: 'Garage', convoques: [ids[0]!], petitDejeuner: true }, '2026-11-16T10:00');
		expect((await base.select().from(publication))[0]).toMatchObject({ lieu: 'Garage', sondageNominatif: 0 });
		// Petit-déjeuner retiré : plus de sondage du tout.
		await enregistrerManoeuvre(base, chef, { id, debut: '2026-11-29T08:30', theme: 'Feux de forêt', lieu: 'Parking', convoques: [ids[0]!], petitDejeuner: false }, '2026-11-16T10:00', pdj);
		expect((await base.select().from(publication))[0]).toMatchObject({ sondageReponses: null, sondagePlusieurs: 0, sondageSeul: null });
		// Remis : le réglage actuel du centre, ici une seule réponse.
		await enregistrerManoeuvre(base, chef, { id, debut: '2026-11-29T08:30', theme: 'Feux de forêt', lieu: 'Parking', convoques: [ids[0]!], petitDejeuner: true }, '2026-11-16T10:00');
		expect((await base.select().from(publication))[0]).toMatchObject({ sondageReponses: '["Oui","Non"]', sondagePlusieurs: 0, sondageSeul: null });
	});
});

describe('relance du mercredi', () => {
	it('aux convoqués sans réponse, une fois, le mercredi d’avant', async () => {
		const { base, alice, chef, ids } = await jeu();
		// Tout le centre : la deuxième manœuvre, pour voir qui a répondu.
		await enregistrerManoeuvre(base, chef, { debut: '2026-11-29T10:00', theme: 'Tous', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, saisie);
		await planningDuMatin(base, '2026-11-15T08:00');
		const [, tous] = await base.select().from(publication).orderBy(publication.id);
		await repondreEvenement(base, alice, tous!.id, 'present', '2026-11-16T10:00');
		await base.delete(notification);
		expect(await planningDuMatin(base, '2026-11-24T08:00')).toEqual({ publiees: 0, relances: 0 });
		expect(await planningDuMatin(base, '2026-11-25T08:00')).toEqual({ publiees: 0, relances: 2 });
		const lignes = await base.select({ p: notification.personneId, pub: notification.publicationId }).from(notification);
		// Feux de forêt (équipe 1) : Alice ; Tous : tout le monde sauf Alice qui a répondu.
		expect(lignes.filter((l) => l.pub === tous!.id).map((l) => l.p).sort()).not.toContain(alice.id);
		expect(lignes.filter((l) => l.pub !== tous!.id).map((l) => l.p)).toEqual([alice.id]);
		expect(await planningDuMatin(base, '2026-11-26T08:00')).toEqual({ publiees: 0, relances: 0 });
		expect(ids.length).toBe(4);
	});

	it('pas de relance le jour même de l’annonce', async () => {
		const { base, chef } = await jeu();
		await enregistrerManoeuvre(base, chef, { debut: '2026-12-06T08:30', theme: 'Tard', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, saisie);
		// Annoncée le mercredi 25 novembre (J-11) : sa relance tombe le 2 décembre.
		expect(await planningDuMatin(base, '2026-11-25T08:00')).toMatchObject({ publiees: 2 });
		expect(await planningDuMatin(base, '2026-11-25T08:03')).toEqual({ publiees: 0, relances: 0 });
	});
});

describe('changement ou annulation après annonce', () => {
	it('la publication suit la manœuvre, les convoqués sont prévenus', async () => {
		const { base, chef, alice, bruno, ids, id, destinataires } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		await base.delete(notification);
		await enregistrerManoeuvre(base, chef, { id, debut: '2026-11-29T09:00', theme: 'Feux de forêt', lieu: 'Forêt de Paimpont', convoques: [ids[0]!, ids[1]!], petitDejeuner: false }, '2026-11-16T10:00');
		await manoeuvreChangee(base, id, '2026-11-16T10:00', chef);
		const [p] = await base.select().from(publication);
		expect(p).toMatchObject({ debut: '2026-11-29T09:00', lieu: 'Forêt de Paimpont', convoques: JSON.stringify([ids[0], ids[1]]), sondageQuestion: null, modifieeLe: '2026-11-16T10:00' });
		expect(await destinataires()).toEqual([alice.id, bruno.id].sort());
	});

	it('annuler : la publication reste, marquée annulée ; plus de réponse ; la nuit ne republie pas', async () => {
		const { base, chef, alice, id, destinataires } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		await base.delete(notification);
		await supprimerManoeuvre(base, chef, id, '2026-11-16T10:00');
		await manoeuvreChangee(base, id, '2026-11-16T10:00', chef);
		const [p] = await base.select().from(publication);
		expect(p!.annuleeLe).toBe('2026-11-16T10:00');
		expect((await base.select().from(manoeuvre))[0]!.annuleeLe).toBe('2026-11-16T10:00');
		expect(await destinataires()).toEqual([alice.id]);
		expect((await lireMur(base, alice, 'centre', {}, '2026-11-16T11:00')).publications[0]!.annulee).toBe(true);
		await expect(repondreEvenement(base, alice, p!.id, 'present', '2026-11-16T11:00')).rejects.toThrow(DonneeInvalide);
		expect(await aNePasManquer(base, alice, '2026-11-16', '2026-11-16T11:00')).toMatchObject({ evenements: [], sondages: [] });
		expect(await planningDuMatin(base, '2026-11-25T08:00')).toEqual({ publiees: 0, relances: 0 });
		await expect(enregistrerManoeuvre(base, chef, { id, debut: '2026-11-29T09:00', theme: 'X', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, '2026-11-16T12:00')).rejects.toThrow(DonneeInvalide);
	});

	it('modifiée puis annulée par le chef : la notification et la publication le nomment ; l’appli signe « Planning », sans initiales', async () => {
		const { base, chef, alice, id } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		await base.delete(envoiPush);
		await enregistrerManoeuvre(base, chef, { id, debut: '2026-11-29T09:00', theme: 'Feux de forêt', lieu: 'Caserne', convoques: 'tous', petitDejeuner: false }, '2026-11-18T19:02');
		await manoeuvreChangee(base, id, '2026-11-18T19:02', chef);
		const titres = async () => [...new Set((await base.select().from(envoiPush)).map((e) => JSON.parse(e.donnees).titre))];
		expect(await titres()).toEqual(['Manœuvre modifiée par Chef T']);
		const vue = (await lireMur(base, alice, 'centre', {}, '2026-11-18T20:00')).publications[0]!;
		expect(vue.auteur).toMatchObject({ prenom: 'Planning', nom: '', appli: true });
		expect(vue.modifieePar).toEqual({ nom: 'Chef T', le: '2026-11-18T19:02' });
		await base.delete(envoiPush);
		await supprimerManoeuvre(base, chef, id, '2026-11-19T08:15');
		await manoeuvreChangee(base, id, '2026-11-19T08:15', chef);
		expect(await titres()).toEqual(['Manœuvre annulée par Chef T']);
		expect((await lireMur(base, alice, 'centre', {}, '2026-11-19T09:00')).publications[0]!.modifieePar).toEqual({ nom: 'Chef T', le: '2026-11-19T08:15' });
		const fil = await filDeNotifications(base, alice, '2026-11-19T09:00');
		expect(fil.lignes[0]).toMatchObject({ auteur: { prenom: 'Planning', nom: '', appli: true } });
	});

	it('une publication d’une personne n’a pas de « Modifiée par »', async () => {
		const { base, alice } = await jeu();
		await publier(base, base.photos, alice, 'vie', { type: 'message', texte: 'Bonjour' }, '2026-11-02T10:00');
		expect((await lireMur(base, alice, 'vie', {}, '2026-11-02T11:00')).publications[0]!.modifieePar).toBeNull();
	});

	it('une manœuvre pas encore annoncée : rien à prévenir', async () => {
		const { base, id, destinataires } = await jeu();
		await manoeuvreChangee(base, id, '2026-11-02T10:00', { type: 'super', email: 'a@b.fr' });
		expect(await destinataires()).toEqual([]);
	});
});

describe('après la revue', () => {
	it('publication supprimée par un modérateur : la manœuvre n’est pas annoncée une seconde fois', async () => {
		const { base, chef } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		const [p] = await base.select().from(publication);
		await supprimerPublication(base, base.photos, chef, p!.id, '2026-11-15T09:00');
		expect(await planningDuMatin(base, '2026-11-16T08:00')).toEqual({ publiees: 0, relances: 0 });
		expect(await base.select().from(publication)).toHaveLength(0);
	});

	it('annulée : le sondage petit-déjeuner n’accepte plus de vote', async () => {
		const { base, chef, alice, id } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		await supprimerManoeuvre(base, chef, id, '2026-11-16T10:00');
		const [p] = await base.select().from(publication);
		await expect(voter(base, alice, p!.id, 0, '2026-11-16T11:00')).rejects.toThrow(DonneeInvalide);
	});

	it('modifier le lieu après le vendredi 18 h ne rouvre pas le sondage ; changer la date le recalcule et rend la relance', async () => {
		const { base, chef, ids, id } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		await planningDuMatin(base, '2026-11-25T08:00');
		const donnees = { id, debut: '2026-11-29T08:30', theme: 'Feux de forêt', lieu: 'Bois', convoques: [ids[0]!], petitDejeuner: true };
		await enregistrerManoeuvre(base, chef, donnees, '2026-11-28T10:00');
		expect((await base.select().from(publication))[0]!.sondageCloture).toBe('2026-11-27T18:00');
		await enregistrerManoeuvre(base, chef, { ...donnees, debut: '2026-12-06T08:30' }, '2026-11-28T11:00');
		expect((await base.select().from(publication))[0]!.sondageCloture).toBe('2026-12-04T18:00');
		expect((await base.select().from(manoeuvre))[0]!.relanceLe).toBeNull();
		expect(await planningDuMatin(base, '2026-12-02T08:00')).toEqual({ publiees: 0, relances: 1 });
	});

	it('une manœuvre passée ne s’annule plus', async () => {
		const { base, chef, id } = await jeu();
		await expect(supprimerManoeuvre(base, chef, id, '2026-11-30T10:00')).rejects.toThrow(DonneeInvalide);
	});
});


describe('heure de fin et choix du petit-déjeuner', () => {
	const choix = ['Croissant', 'Pain au chocolat', 'Pain au raisin', 'Rien pour moi'];
	const reglage = { petitDejeuner: choix, petitDejeunerPlusieurs: false, petitDejeunerSeul: null };

	it('la fin : gardée, dans l’annonce et sa notification ; « En cours » jusqu’à elle sur le mur, l’accueil et le planning', async () => {
		const { base, chef, alice, ids } = await jeu();
		await base.delete(manoeuvre);
		const id = await enregistrerManoeuvre(base, chef, { debut: '2026-11-29T07:45', fin: '2026-11-29T12:00', theme: 'Secours routier', lieu: 'Caserne', convoques: [ids[0]!], petitDejeuner: true }, saisie);
		expect((await base.select().from(manoeuvre).where(eq(manoeuvre.id, id)))[0]!.fin).toBe('2026-11-29T12:00');
		await planningDuMatin(base, '2026-11-15T08:00', reglage);
		const [p] = await base.select().from(publication);
		expect(p).toMatchObject({ debut: '2026-11-29T07:45', fin: '2026-11-29T12:00' });
		expect(JSON.parse(p!.sondageReponses!)).toEqual(choix);
		expect(JSON.stringify(await base.select().from(envoiPush))).toContain('dimanche 29 novembre, 7 h 45 à 12 h, Caserne');
		// 11 h 30 : plus de 3 h après le début, toujours en cours.
		const mur = (await lireMur(base, alice, 'centre', {}, '2026-11-29T11:30')).publications[0]!;
		expect(mur.evenement).toMatchObject({ moment: 'enCours', fin: '2026-11-29T12:00' });
		expect((await aNePasManquer(base, alice, '2026-11-29', '2026-11-29T11:30')).evenements[0]).toMatchObject({ enCours: true });
		const planning = await planningDe(base, alice, 2026, '2026-11-29T11:30', centreExemple.astreinte);
		expect(planning.publiee && planning.prochaine.manoeuvre).toMatchObject({ enCours: true, fin: '2026-11-29T12:00' });
		// À midi, c'est fini.
		expect((await lireMur(base, alice, 'centre', {}, '2026-11-29T12:00')).publications[0]!.evenement).toMatchObject({ moment: 'passe' });
		expect((await aNePasManquer(base, alice, '2026-11-29', '2026-11-29T12:00')).evenements).toHaveLength(0);
	});

	it('une manœuvre sans fin (saisie avant) dure 3 h, comme les autres événements', async () => {
		const { base, alice } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		expect((await base.select().from(publication))[0]!.fin).toBe('2026-11-29T11:30');
		expect((await lireMur(base, alice, 'centre', {}, '2026-11-29T11:29')).publications[0]!.evenement).toMatchObject({ moment: 'enCours' });
		expect((await lireMur(base, alice, 'centre', {}, '2026-11-29T11:30')).publications[0]!.evenement).toMatchObject({ moment: 'passe' });
	});

	it('la fin suit le début, le même jour', async () => {
		const { base, chef, ids } = await jeu();
		const d = { debut: '2026-12-06T07:45', theme: 'Feux', lieu: 'Caserne', convoques: [ids[0]!], petitDejeuner: false };
		await expect(enregistrerManoeuvre(base, chef, { ...d, fin: '2026-12-06T07:45' }, saisie)).rejects.toThrow('La fin doit suivre le début, le même jour');
		await expect(enregistrerManoeuvre(base, chef, { ...d, fin: '2026-12-07T01:00' }, saisie)).rejects.toThrow('La fin doit suivre le début, le même jour');
		await expect(enregistrerManoeuvre(base, chef, { ...d, fin: '2026-12-06T25:00' }, saisie)).rejects.toThrow(DonneeInvalide);
	});

	it('une manœuvre déjà publiée garde ses choix ; la fin modifiée suit sur la publication', async () => {
		const { base, chef, ids, id } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		await enregistrerManoeuvre(base, chef, { id, debut: '2026-11-29T08:30', fin: '2026-11-29T12:00', theme: 'Feux de forêt', lieu: 'Caserne', convoques: [ids[0]!], petitDejeuner: true }, '2026-11-16T10:00', reglage);
		const [p] = await base.select().from(publication);
		expect(JSON.parse(p!.sondageReponses!)).toEqual(['Oui', 'Non']);
		expect(p!.fin).toBe('2026-11-29T12:00');
		await manoeuvreChangee(base, id, '2026-11-16T10:00', chef);
		expect(JSON.stringify(await base.select().from(envoiPush))).toContain('dimanche 29 novembre, 8 h 30 à 12 h, Caserne');
	});

	it('petit-déjeuner ajouté à une manœuvre déjà annoncée : les choix du centre', async () => {
		const { base, chef, ids } = await jeu();
		await base.delete(manoeuvre);
		const d = { debut: '2026-11-29T07:45', fin: '2026-11-29T12:00', theme: 'Feux', lieu: 'Caserne', convoques: [ids[0]!], petitDejeuner: false };
		const id = await enregistrerManoeuvre(base, chef, d, saisie);
		await planningDuMatin(base, '2026-11-15T08:00', reglage);
		expect((await base.select().from(publication))[0]!.sondageReponses).toBeNull();
		await enregistrerManoeuvre(base, chef, { ...d, id, petitDejeuner: true }, '2026-11-16T10:00', reglage);
		expect(JSON.parse((await base.select().from(publication))[0]!.sondageReponses!)).toEqual(choix);
	});

	it('quatre choix : chacun vote, le compte et la relance tiennent', async () => {
		const { base, chef, alice, bruno } = await jeu();
		await base.delete(manoeuvre);
		await enregistrerManoeuvre(base, chef, { debut: '2026-11-29T07:45', fin: '2026-11-29T12:00', theme: 'Feux', lieu: 'Caserne', convoques: 'tous', petitDejeuner: true }, saisie);
		await planningDuMatin(base, '2026-11-15T08:00', reglage);
		const [p] = await base.select().from(publication);
		await voter(base, alice, p!.id, 3, '2026-11-16T10:00');
		await voter(base, bruno, p!.id, 1, '2026-11-16T10:00');
		await expect(voter(base, alice, p!.id, 4, '2026-11-16T10:00')).rejects.toThrow('Réponse inconnue');
		const vue = (await lireMur(base, alice, 'centre', {}, '2026-11-16T10:00')).publications[0]!;
		expect(vue.sondage).toMatchObject({ reponses: choix });
		expect(vue.sondage!.resultats).toEqual([0, 1, 0, 1]);
		expect(await planningDuMatin(base, '2026-11-25T08:00', reglage)).toEqual({ publiees: 0, relances: 1 });
	});

	it('une manœuvre d’une heure, finie : plus sur l’accueil', async () => {
		const { base, chef, alice, ids } = await jeu();
		await base.delete(manoeuvre);
		await enregistrerManoeuvre(base, chef, { debut: '2026-11-29T07:45', fin: '2026-11-29T08:45', theme: 'Sport', lieu: 'Caserne', convoques: [ids[0]!], petitDejeuner: false }, saisie);
		await planningDuMatin(base, '2026-11-15T08:00');
		expect((await aNePasManquer(base, alice, '2026-11-29', '2026-11-29T08:30')).evenements).toHaveLength(1);
		expect((await aNePasManquer(base, alice, '2026-11-29', '2026-11-29T09:30')).evenements).toHaveLength(0);
	});

	it('petit-déjeuner retiré d’une manœuvre annoncée : ses votes partent avec le sondage', async () => {
		const { base, chef, alice, ids, id } = await jeu();
		await planningDuMatin(base, '2026-11-15T08:00');
		const [p] = await base.select().from(publication);
		await voter(base, alice, p!.id, 0, '2026-11-16T10:00');
		const d = { id, debut: '2026-11-29T08:30', theme: 'Feux de forêt', lieu: 'Caserne', convoques: [ids[0]!], petitDejeuner: false };
		await enregistrerManoeuvre(base, chef, d, '2026-11-16T11:00', reglage);
		expect(await base.select().from(voteSondage)).toHaveLength(0);
		// Remis : les choix du centre, sans ancien vote qui changerait de sens.
		await enregistrerManoeuvre(base, chef, { ...d, petitDejeuner: true }, '2026-11-16T12:00', reglage);
		expect(JSON.parse((await base.select().from(publication))[0]!.sondageReponses!)).toEqual(choix);
		expect(await base.select().from(voteSondage)).toHaveLength(0);
	});
});
