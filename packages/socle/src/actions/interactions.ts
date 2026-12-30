import { and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Base, BasePhotos } from '../base.ts';
import { avecPhotos, effacerPhotos, exigerPhotos, type Photo } from '../commun.ts';
import { exigerDate, exigerDateHeure } from '../dates.ts';
import type { Acteur } from '../droits.ts';
import { DonneeInvalide } from '../erreurs.ts';
import { ligneJournal } from '../journal.ts';
import { REPONSES_EVENEMENT, type ReponseEvenement } from '../listes.ts';
import { agentsDuJour, estConvoque, type Convocation, exigerMur, lecturesAgents, membresDe, refusMur } from '../murs.ts';
import { commentaire, jaime, personne, photoPublication, priseConnaissance, publication, relanceEvenement, reponseEvenement, voteSondage } from '../schema.ts';
import { ecrireRelance } from '../notifications.ts';
import { nomActeur } from './personnes.ts';
import { avecLimiteTous, exigerTexteMentions, traceTous } from '../mentions-murs.ts';
import { cible, commentaireVu, etatSondage } from './publications.ts';

export type Personne = { id: number; prenom: string; nom: string };
// `photos` : les identifiants de ses photos (2 au plus), dans l'ordre.
export type CommentaireVue = { id: number; auteur: { prenom: string; nom: string }; texte: string; creeLe: string; supprimable: boolean; photos: number[] };

// Un commentaire porte 2 photos au plus, réduites et rangées comme celles des publications.
export const PHOTOS_COMMENTAIRE_MAX = 2;
export type Suivi = {
	priseDeConnaissance?: { faite: Personne[]; manquante: Personne[] };
	evenement?: Record<ReponseEvenement | 'sans_reponse', Personne[]>;
	// Un sondage nominatif : qui a choisi chaque réponse (dans l'ordre des réponses), et les attendus sans vote (convoqués, ou membres du mur).
	sondage?: { reponses: string[]; parReponse: Personne[][]; sansReponse: Personne[] };
	// La relance d'un événement : `ouverte` s'il n'est ni annulé, ni commencé, ni sur un mur en lecture seule ; `aRelancer` : les convoqués
	// sans réponse, sans soi ; `par` : qui a déjà relancé aujourd'hui (une relance par jour), null sinon.
	relance?: { ouverte: boolean; aRelancer: number; par: string | null };
};

// Une publication où l'acteur peut agir : il la lit, son mur n'est pas en lecture seule, et il a une fiche (pas le super administrateur).
// `reagir` : commenter, aimer, voter ou répondre, refusé à qui n'a ce mur qu'en lecture (profil extérieur).
async function pourAgir(base: Base, acteur: Acteur, id: number, aujourdhui: string, reagir = true) {
	if (acteur.type !== 'personne') throw new DonneeInvalide('Réservé aux personnes ayant une fiche');
	const c = await cible(base, acteur, id, aujourdhui);
	if (c.mur.lectureSeule || (reagir && !c.mur.peutReagir)) throw refusMur(c.cle, 'publier');
	return { ...c, moi: acteur.id };
}

// Tout lecteur qui peut réagir, sauf sur un mur en lecture seule ou si les commentaires sont fermés.
// Avec des photos : leurs octets d'abord, dans la base des photos ; puis le commentaire et leurs références, d'un seul envoi.
export async function commenter(base: Base, acteur: Acteur, idPublication: number, contenu: string, maintenant: string, options: { basePhotos?: BasePhotos; photos?: Photo[] } = {}): Promise<number> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const { ligne, mur, cle, appartenances } = await cible(base, acteur, idPublication, aujourdhui);
	if (!mur.peutReagir) throw refusMur(cle, 'publier');
	if (ligne.commentairesFermes === 1) throw new DonneeInvalide('Commentaires fermés');
	const { texte: corps, compte } = await exigerTexteMentions(base, acteur, contenu, 'Commentaire', 2000, cle, appartenances, aujourdhui);
	const photos = exigerPhotos(options.photos, PHOTOS_COMMENTAIRE_MAX);
	const ecrire = base.insert(commentaire).values({ publicationId: idPublication, auteur: nomActeur(acteur), texte: corps, creeLe: maintenant }).returning({ id: commentaire.id });
	// Le @tous compté (droit MENTIONNER_TOUS) : sa trace part avec le commentaire.
	const tracee = compte && acteur.type === 'personne' ? acteur.id : null;
	const trace = tracee !== null ? [traceTous(base, tracee, maintenant)] : [];
	if (photos.length === 0 || !options.basePhotos) {
		const [[nouveau]] = await avecLimiteTous(base, tracee, maintenant, base.batch([ecrire, ...trace]));
		return nouveau!.id;
	}
	// Le batch est une transaction : le plus grand id est celui du commentaire qui vient d'être inséré (comme pour publier).
	const dernier = sql`(select max(${commentaire.id}) from ${commentaire})`;
	return avecPhotos(options.basePhotos, photos, maintenant, async (ids) => {
		const [lignes] = await avecLimiteTous(base, tracee, maintenant, base.batch([ecrire, base.insert(photoPublication).values(photos.map((p, ordre) => ({ publicationId: idPublication, commentaireId: dernier, ordre, type: p.type, photoId: ids[ordre]! }))), ...trace]));
		return lignes[0]!.id;
	});
}

// Par son auteur ou un modérateur du mur, même en lecture seule ; inscrit au journal sans le texte. Ses photos partent avec lui
// (suppression en cascade), puis leurs octets, dans la base des photos (`basePhotos`).
export async function supprimerCommentaire(base: Base, acteur: Acteur, id: number, maintenant: string, basePhotos?: BasePhotos): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const [ligne] = await base.select({ auteur: commentaire.auteur, mur: publication.mur }).from(commentaire).innerJoin(publication, eq(publication.id, commentaire.publicationId)).where(eq(commentaire.id, id));
	if (!ligne) throw new DonneeInvalide('Commentaire inconnu');
	const mur = await exigerMur(base, acteur, ligne.mur, aujourdhui, 'lire');
	if (ligne.auteur !== nomActeur(acteur) && !mur.peutModerer) throw refusMur(ligne.mur, 'moderer');
	const [photos] = await base.batch([
		base.select({ photoId: photoPublication.photoId }).from(photoPublication).where(eq(photoPublication.commentaireId, id)),
		base.delete(commentaire).where(eq(commentaire.id, id)),
		ligneJournal(base, { acteur: nomActeur(acteur), action: 'supprimer_commentaire', cibleType: 'commentaire', cibleId: id, details: { mur: ligne.mur } }, maintenant)
	]);
	if (basePhotos) await effacerPhotos(basePhotos, photos.map((p) => p.photoId));
}

// Du plus ancien au plus récent, avec leurs photos.
export async function lireCommentaires(base: Base, acteur: Acteur, idPublication: number, aujourdhui: string): Promise<CommentaireVue[]> {
	exigerDate(aujourdhui);
	const { mur } = await cible(base, acteur, idPublication, aujourdhui);
	const [lignes, photos] = await base.batch([
		base
			.select({ id: commentaire.id, auteur: commentaire.auteur, texte: commentaire.texte, creeLe: commentaire.creeLe, prenom: personne.prenom, nom: personne.nom })
			.from(commentaire)
			.leftJoin(personne, sql`${commentaire.auteur} = 'personne:' || ${personne.id}`)
			.where(eq(commentaire.publicationId, idPublication))
			.orderBy(asc(commentaire.id)),
		base
			.select({ id: photoPublication.id, commentaireId: photoPublication.commentaireId })
			.from(photoPublication)
			.where(and(eq(photoPublication.publicationId, idPublication), isNotNull(photoPublication.commentaireId)))
			.orderBy(photoPublication.ordre)
	]);
	return lignes.map((c) => commentaireVu(acteur, mur, c, photos));
}

export async function aimer(base: Base, acteur: Acteur, id: number, oui: boolean, aujourdhui: string): Promise<void> {
	exigerDate(aujourdhui);
	const { moi } = await pourAgir(base, acteur, id, aujourdhui);
	if (oui) await base.insert(jaime).values({ publicationId: id, personneId: moi }).onConflictDoNothing();
	else await base.delete(jaime).where(and(eq(jaime.publicationId, id), eq(jaime.personneId, moi)));
}

// Seulement les convoqués (voir estConvoque), et avant le début. On peut changer sa réponse.
export async function repondreEvenement(base: Base, acteur: Acteur, id: number, reponse: ReponseEvenement, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	if (!(REPONSES_EVENEMENT as readonly string[]).includes(reponse)) throw new DonneeInvalide('Réponse inconnue');
	const { ligne, cle, appartenances, moi } = await pourAgir(base, acteur, id, aujourdhui);
	if (ligne.debut === null) throw new DonneeInvalide('Pas un événement');
	if (ligne.annuleeLe !== null) throw new DonneeInvalide('Cet événement est annulé');
	if (ligne.debut.slice(0, 16) <= maintenant.slice(0, 16)) throw new DonneeInvalide('Cet événement est passé');
	if (!estConvoque(appartenances, cle, JSON.parse(ligne.convoques ?? '"tous"'), moi, ligne.auteur)) throw refusMur(cle, 'lire', 'Vous n’êtes pas convoqué à cet événement');
	await base.insert(reponseEvenement).values({ publicationId: id, personneId: moi, reponse }).onConflictDoUpdate({ target: [reponseEvenement.publicationId, reponseEvenement.personneId], set: { reponse } });
}

// Le vote d'une personne : le rang de la réponse choisie, ou les rangs à plusieurs réponses ; voter à nouveau remplace le tout.
// Seulement entre l'ouverture et la clôture, et, pour le sondage d'un événement, seulement les convoqués (ils seuls sont comptés
// pour le petit-déjeuner). La réponse qui se prend seule (« Rien pour moi ») n'accompagne aucune autre.
export async function voter(base: Base, acteur: Acteur, id: number, reponse: number | number[], maintenant: string): Promise<void> {
	const { ligne, cle, appartenances, moi } = await pourAgir(base, acteur, id, exigerDateHeure(maintenant, 'Date'));
	if (ligne.sondageReponses === null) throw new DonneeInvalide('Pas de sondage');
	if (ligne.annuleeLe !== null) throw new DonneeInvalide('Cet événement est annulé');
	if (ligne.debut !== null && !estConvoque(appartenances, cle, JSON.parse(ligne.convoques ?? '"tous"'), moi, ligne.auteur)) throw refusMur(cle, 'lire', 'Vous n’êtes pas convoqué à cet événement');
	const etat = etatSondage(ligne.sondageOuverture, ligne.sondageCloture, maintenant);
	if (etat === 'avenir') throw new DonneeInvalide('Sondage pas encore ouvert');
	if (etat === 'ferme') throw new DonneeInvalide('Sondage fermé');
	const choix: string[] = JSON.parse(ligne.sondageReponses);
	const rangs = Array.isArray(reponse) ? reponse : [reponse];
	if (rangs.length === 0) throw new DonneeInvalide('Choisissez une réponse');
	if (rangs.some((r) => !Number.isInteger(r) || r < 0 || r >= choix.length)) throw new DonneeInvalide('Réponse inconnue');
	if (new Set(rangs).size !== rangs.length) throw new DonneeInvalide('Réponse en double');
	if (rangs.length > 1 && ligne.sondagePlusieurs !== 1) throw new DonneeInvalide('Une seule réponse');
	if (rangs.length > 1 && ligne.sondageSeul !== null && rangs.includes(ligne.sondageSeul)) throw new DonneeInvalide(`« ${choix[ligne.sondageSeul]} » se choisit seul`);
	// D'un bloc : l'ancien vote part, le nouveau arrive.
	await base.batch([
		base.delete(voteSondage).where(and(eq(voteSondage.publicationId, id), eq(voteSondage.personneId, moi))),
		base.insert(voteSondage).values(rangs.map((r) => ({ publicationId: id, personneId: moi, reponse: r })))
	]);
}

// Une fois : la date retenue est la première.
export async function prendreConnaissance(base: Base, acteur: Acteur, id: number, maintenant: string): Promise<void> {
	const { ligne, moi } = await pourAgir(base, acteur, id, exigerDateHeure(maintenant, 'Date'), false);
	if (ligne.priseDeConnaissance !== 1) throw new DonneeInvalide('Aucune prise de connaissance demandée');
	await base.insert(priseConnaissance).values({ publicationId: id, personneId: moi, le: maintenant }).onConflictDoNothing();
}

const parNom = (a: Personne, b: Personne) => a.nom.localeCompare(b.nom, 'fr') || a.prenom.localeCompare(b.prenom, 'fr');

// Qui a fait quoi, et qui pas encore parmi les membres du mur (ou les convoqués) ce jour-là, et la relance du jour.
// Auteur, modérateurs et, pour le planning, qui a le droit de le suivre. Trois requêtes (plus les droits, pour le planning).
export async function suiviPublication(base: Base, acteur: Acteur, id: number, aujourdhui: string, maintenant = `${aujourdhui}T00:00`): Promise<Suivi> {
	exigerDate(aujourdhui);
	const { ligne, cle, mur, droits } = await cible(base, acteur, id, aujourdhui);
	if (!droits.suivre) throw refusMur(cle, 'moderer');
	const convoques: Convocation | null = ligne.debut === null ? null : JSON.parse(ligne.convoques ?? '"tous"');

	const [agents, affectations, tenues, prises, reponses, relances, votes] = await base.batch([
		...lecturesAgents(base, aujourdhui, true),
		base
			.select({ personneId: priseConnaissance.personneId, prenom: personne.prenom, nom: personne.nom })
			.from(priseConnaissance)
			.innerJoin(personne, eq(personne.id, priseConnaissance.personneId))
			.where(eq(priseConnaissance.publicationId, id)),
		base
			.select({ personneId: reponseEvenement.personneId, reponse: reponseEvenement.reponse, prenom: personne.prenom, nom: personne.nom })
			.from(reponseEvenement)
			.innerJoin(personne, eq(personne.id, reponseEvenement.personneId))
			.where(eq(reponseEvenement.publicationId, id)),
		relanceDuJour(base, id, aujourdhui),
		base
			.select({ personneId: voteSondage.personneId, reponse: voteSondage.reponse, prenom: personne.prenom, nom: personne.nom })
			.from(voteSondage)
			.innerJoin(personne, eq(personne.id, voteSondage.personneId))
			.where(and(eq(voteSondage.publicationId, id), sql`${ligne.sondageNominatif} = 1`))
	]);

	const parAgent = agentsDuJour([agents, affectations, tenues], aujourdhui);
	const membres = membresDe(parAgent, cle);
	const personneDe = (p: { personneId: number; prenom: string; nom: string }): Personne => ({ id: p.personneId, prenom: p.prenom, nom: p.nom });
	const seule = (x: Personne): Personne => ({ id: x.id, prenom: x.prenom, nom: x.nom });

	const suivi: Suivi = {};
	if (ligne.priseDeConnaissance === 1) {
		const faite = prises.map(personneDe).sort(parNom);
		// L'auteur n'a pas à prendre connaissance de sa propre annonce.
		const manquante = membres.filter((m) => !faite.some((f) => f.id === m.id) && `personne:${m.id}` !== ligne.auteur).map(seule).sort(parNom);
		suivi.priseDeConnaissance = { faite, manquante };
	}
	if (convoques !== null) {
		const parReponse = (r: ReponseEvenement) => reponses.filter((x) => x.reponse === r).map(personneDe).sort(parNom);
		suivi.evenement = {
			present: parReponse('present'),
			absent: parReponse('absent'),
			incertain: parReponse('incertain'),
			sans_reponse: parAgent.filter((x) => estConvoque(x.a, cle, convoques, x.id, ligne.auteur) && !reponses.some((r) => r.personneId === x.id)).map(seule).sort(parNom)
		};
		const moi = acteur.type === 'personne' ? acteur.id : null;
		const r = relances[0];
		suivi.relance = { ouverte: relanceOuverte(ligne, mur.lectureSeule, maintenant), aRelancer: suivi.evenement.sans_reponse.filter((x) => x.id !== moi).length, par: r ? `${r.prenom} ${r.nom}`.trim() : null };
	}
	if (ligne.sondageReponses !== null && ligne.sondageNominatif === 1) {
		const choix: string[] = JSON.parse(ligne.sondageReponses);
		const attendus = convoques === null ? votantsDuMur(membres, cle) : parAgent.filter((x) => estConvoque(x.a, cle, convoques, x.id, ligne.auteur));
		suivi.sondage = {
			reponses: choix,
			parReponse: choix.map((_, i) => votes.filter((v) => v.reponse === i).map(personneDe).sort(parNom)),
			sansReponse: attendus.filter((x) => !votes.some((v) => v.personneId === x.id)).map(seule).sort(parNom)
		};
		// Hors événement, la relance porte sur le sondage : ceux qui n'ont pas voté.
		if (convoques === null) {
			const moi = acteur.type === 'personne' ? acteur.id : null;
			const r = relances[0];
			suivi.relance = { ouverte: sondageARelancer(ligne, mur.lectureSeule, maintenant), aRelancer: suivi.sondage.sansReponse.filter((x) => x.id !== moi).length, par: r ? `${r.prenom} ${r.nom}`.trim() : null };
		}
	}
	return suivi;
}

// La relance du jour d'une publication, avec le nom de qui l'a faite.
const relanceDuJour = (base: Base, id: number, jour: string) =>
	base
		.select({ prenom: personne.prenom, nom: personne.nom })
		.from(relanceEvenement)
		.innerJoin(personne, eq(personne.id, relanceEvenement.parId))
		.where(and(eq(relanceEvenement.publicationId, id), eq(relanceEvenement.jour, jour)));

// On relance un événement ni annulé, ni commencé (à la minute), sur un mur où l'on répond encore.
const relanceOuverte = (ligne: { annuleeLe: string | null; debut: string | null }, lectureSeule: boolean, maintenant: string) =>
	ligne.debut !== null && ligne.annuleeLe === null && !lectureSeule && ligne.debut.slice(0, 16) > maintenant.slice(0, 16);

// Les membres du mur qui peuvent voter : pas une personne d'un profil extérieur qui ne l'a qu'en lecture.
const votantsDuMur = <T extends { a: { ouverts: Map<string, string> | null } }>(membres: T[], cle: string) => membres.filter((x) => x.a.ouverts?.get(cle) !== 'lecture');

// On relance un sondage nominatif ouvert (hors événement), sur un mur où l'on vote encore.
const sondageARelancer = (ligne: { sondageOuverture: string | null; sondageCloture: string | null }, lectureSeule: boolean, maintenant: string) =>
	!lectureSeule && etatSondage(ligne.sondageOuverture, ligne.sondageCloture, maintenant) === 'ouvert';

// Relancer les convoqués qui n'ont pas répondu (« Incertain » est une réponse) : par qui suit la publication (droits.suivre),
// une fois par événement et par jour (heure de Paris), toutes personnes confondues. Les lectures, puis un seul batch : la trace,
// le fil de la cloche et la file des envois, qui ne s'écrivent que si la trace écrite est celle-ci (deux clics simultanés).
// Rend le nombre de personnes relancées.
export async function relancer(base: Base, acteur: Acteur, id: number, maintenant: string): Promise<number> {
	const jour = exigerDateHeure(maintenant, 'Date');
	if (acteur.type !== 'personne') throw new DonneeInvalide('Réservé aux personnes ayant une fiche');
	const { ligne, cle, mur, droits } = await cible(base, acteur, id, jour);
	if (!droits.suivre) throw refusMur(cle, 'moderer');
	// Hors événement, seul un sondage nominatif se relance : ceux qui n'ont pas voté (un sondage anonyme ne dit pas qui).
	const surSondage = ligne.debut === null;
	if (surSondage && ligne.sondageReponses === null) throw new DonneeInvalide('Pas un événement');
	if (surSondage && ligne.sondageNominatif !== 1) throw new DonneeInvalide('Sondage anonyme');
	if (surSondage && !sondageARelancer(ligne, mur.lectureSeule, maintenant))
		throw new DonneeInvalide(mur.lectureSeule ? 'Ce mur est en lecture seule' : etatSondage(ligne.sondageOuverture, ligne.sondageCloture, maintenant) === 'avenir' ? 'Sondage pas encore ouvert' : 'Sondage fermé');
	if (!surSondage && ligne.annuleeLe !== null) throw new DonneeInvalide('Cet événement est annulé');
	if (!surSondage && !relanceOuverte(ligne, mur.lectureSeule, maintenant)) throw new DonneeInvalide(mur.lectureSeule ? 'Ce mur est en lecture seule' : 'Cet événement a commencé');
	const convoques: Convocation | null = surSondage ? null : JSON.parse(ligne.convoques ?? '"tous"');

	const [agents, affectations, tenues, reponses, relances, fiches] = await base.batch([
		...lecturesAgents(base, jour, true),
		surSondage
			? base.select({ personneId: voteSondage.personneId }).from(voteSondage).where(eq(voteSondage.publicationId, id))
			: base.select({ personneId: reponseEvenement.personneId }).from(reponseEvenement).where(eq(reponseEvenement.publicationId, id)),
		relanceDuJour(base, id, jour),
		base.select({ prenom: personne.prenom, nom: personne.nom }).from(personne).where(eq(personne.id, acteur.id))
	]);
	if (relances.length > 0) throw new DonneeInvalide('Déjà relancé aujourd’hui');
	const parAgent = agentsDuJour([agents, affectations, tenues], jour);
	const attendus = convoques === null ? votantsDuMur(membresDe(parAgent, cle), cle) : parAgent.filter((x) => estConvoque(x.a, cle, convoques, x.id, ligne.auteur));
	const sansReponse = attendus.filter((x) => !reponses.some((r) => r.personneId === x.id)).map((x) => x.id);
	const ids = sansReponse.filter((x) => x !== acteur.id);
	if (ids.length === 0) throw new DonneeInvalide(sansReponse.length > 0 ? 'Personne d’autre à relancer' : 'Tout le monde a répondu');

	const jeton = crypto.randomUUID();
	const laSienne = sql`exists (select 1 from ${relanceEvenement} where ${relanceEvenement.publicationId} = ${id} and ${relanceEvenement.jour} = ${jour} and ${relanceEvenement.jeton} = ${jeton})`;
	const nom = `${fiches[0]?.prenom ?? ''} ${fiches[0]?.nom ?? ''}`.trim();
	const [ecrite] = await base.batch([
		base.insert(relanceEvenement).values({ publicationId: id, jour, parId: acteur.id, le: maintenant, jeton }).onConflictDoNothing().returning({ jour: relanceEvenement.jour }),
		...ecrireRelance(base, ids, { id, mur: cle, auteur: ligne.auteur, texte: ligne.texte, debut: ligne.debut, question: ligne.sondageQuestion }, { id: acteur.id, nom }, maintenant, laSienne)
	]);
	if (ecrite.length === 0) throw new DonneeInvalide('Déjà relancé aujourd’hui');
	return ids.length;
}
