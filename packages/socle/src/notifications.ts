import { and, asc, count, desc, eq, gte, inArray, isNull, lt, lte, ne, notExists, notInArray, or, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { ecussonDuCentre } from './ecusson.ts';
import { estChefOuAdjointSql, nouveautesSuiviSql } from './suivi.ts';
import type { BatchItem } from 'drizzle-orm/batch';
import type { Base } from './base.ts';
import { mentionsDe, texteSimple } from './mentions.ts';
import { estLaNuit, exigerDate, exigerDateHeure, formatDeDate, heureDeParis } from './dates.ts';
import { aLeDroit, aLeDroitAuCentreSql, type Acteur } from './droits.ts';
import { DonneeInvalide, RefusDroit } from './erreurs.ts';
import { iconeDuComite, type NomIcone } from './icones.ts';
import { aLaMessagerie, nombreSignalements, nonLusPour, signalementsPour } from './messagerie.ts';
import { aTrancherPar } from './reservations-gestion.ts';
import { nombreAValider } from './reservations.ts';
import { agentsDuJour, estConvoque, type AgentDuJour, type Convocation, estMembre, exigerMur, lecturesAgents, type CleMur, type ComiteLu } from './murs.ts';
import { voitLeMur } from './mentions-murs.ts';
import { periodeCourte } from './reservations-calcul.ts';
import { texteDemande } from './remplacements/tranches.ts';
import { aRepondrePar, aValiderPar, valideurSql } from './remplacements/compte.ts';
import { titreAvis } from './remplacements/titres.ts';
import type { AvisEte, AvisRemplacement, EtatDemande } from './listes.ts';
import { abonnementPush, affectationEquipe, avisAnciennete, avisAnomalie, avisArmement, avisDemandeReferent, avisNomination, avisEte, avisRemplacement, avisReservation, demandeRemplacement, comite, commentaire, conversation, coupure, ecusson, envoiPush, equipe, equipeSuivie, membreConversation, mentionTous, message, notification, personne, publication, reponseEvenement, reservation, ressource, souhaitAnniversaire } from './schema.ts';

// Les notifications : le fil de la cloche (publications et commentaires reçus), les appareils abonnés, ce que la personne a coupé,
// et la file des envois au téléphone. Les destinataires sont ceux qui peuvent lire au moment de l'envoi, jamais l'auteur.

const EXTRAIT = 100;
const FIL_MAX = 50;

// `lue` : la ligne de la cloche que la notification touchée marque lue (voir mettreEnFile) ; absente pour un message ou une vigilance.
export type DonneesPush = { titre: string; texte: string; url: string; tag: string; lue?: { genre: string; id: number | null } };
export type LigneFil = LigneMur | LigneReservation | LigneRemplacement | LigneEte | LigneAnomalie | LigneDemande | LigneNomination | LigneAnniversaire | LigneAnciennete | LigneArmement;
// Un collègue souhaite son anniversaire à la personne (décision 0033).
export type LigneAnniversaire = { id: number; type: 'anniversaire'; auteur: { prenom: string; nom: string; couleur: string | null }; creeLe: string; lue: boolean };
export type LigneAnomalie = { id: number; type: 'anomalie'; titre: string; texte: string; url: string; creeLe: string; lue: boolean };
// Une demande à un référent (demandes.ts).
export type LigneDemande = Omit<LigneAnomalie, 'type'> & { type: 'demande' };
export type LigneNomination = Omit<LigneAnomalie, 'type'> & { type: 'nomination' };
// Une garde non armée, de nouveau armée, un renfort (gardes/).
export type LigneArmement = Omit<LigneAnomalie, 'type'> & { type: 'armement' };
// Une félicitation pour un palier d'ancienneté, ou un palier dans 30 jours pour le chef et l'adjoint (anciennete.ts).
export type LigneAnciennete = Omit<LigneAnomalie, 'type'> & { type: 'anciennete' };
export type LigneEte = { id: number; type: 'ete'; quoi: AvisEte; titre: string; texte: string; url: string; creeLe: string; lue: boolean };
export const TITRES_ETE: Record<AvisEte, string> = { rappel: 'Vos vacances d’été', repartition: 'Planning d’été', vacances_changees: 'Vacances changées', semaine: 'Planning' };
// `issue` : une demande reçue puis tranchée sans soi (annulée, prise par un autre, expirée, refusée). La ligne compte alors pour lue.
export type IssueAvis = 'Annulée' | 'Prise' | 'Expirée' | 'Refusée';
export type LigneRemplacement = { id: number; type: 'remplacement'; demandeId: number; quoi: AvisRemplacement; titre: string; texte: string; issue: IssueAvis | null; creeLe: string; lue: boolean };
export type LigneReservation = { id: number; type: 'reservation'; reservationId: number; quoi: 'acceptee' | 'refusee' | 'annulee'; ressource: string; periode: string; motif: string | null; creeLe: string; lue: boolean };
// `relance` : une personne (l'auteur de la ligne) demande de répondre à un événement ; `phrase` le dit, `extrait` est celui de l'événement.
// `mention` : l'auteur mentionne la personne, ou tout le mur (@tous) ; `phrase` le dit.
type LigneMur = {
	id: number;
	type: 'publication' | 'commentaire' | 'relance' | 'mention';
	phrase?: string;
	cle: CleMur;
	nomMur: string;
	publicationId: number;
	// Une mention dans un commentaire : la ligne mène à ce commentaire.
	commentaireId?: number;
	// `appli` : publiée par l'appli (le planning), montrée avec son icône.
	auteur: { prenom: string; nom: string; couleur: string | null; appli?: true };
	// Une publication faite au nom d'un comité : montrée avec son nom et son icône.
	comite?: { nom: string; icone: NomIcone };
	extrait: string;
	creeLe: string;
	lue: boolean;
};

// Le début du texte, sur une ligne, ses mentions écrites « @Julie Martin » ; coupé, il finit par « … ».
export function extrait(texte: string): string {
	const ligne = texteSimple(texte).replace(/\s+/g, ' ').trim();
	return ligne.length > EXTRAIT ? `${ligne.slice(0, EXTRAIT - 1).trimEnd()}…` : ligne;
}
const idPersonne = (auteur: string | null) => {
	const id = /^personne:(\d+)$/.exec(auteur ?? '')?.[1];
	return id === undefined ? null : Number(id);
};
// Une liste d'identifiants en un seul paramètre (D1 : 100 paramètres au plus).
const parmi = (ids: number[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;

const auteurDe = (texte: SQL | string) => sql`'personne:' || ${personne.id} = ${texte}`;

// Couleur de l'équipe en cours d'une personne (colonne écrite en entier : dans une sous-requête, drizzle ne la qualifierait pas).
const couleurDe = (aujourdhui: string) =>
	sql<string | null>`(select e.couleur from ${affectationEquipe} a join ${equipe} e on e.id = a.equipe_id where a.personne_id = "personne"."id" and a.debut <= ${aujourdhui} and (a.fin is null or a.fin >= ${aujourdhui}) order by a.debut desc limit 1)`;

// « de Julie Martin », « d’Alice Martin ».
const deNom = (nom: string) => (/^[aeiouyhàâéèêëîïôöûü]/i.test(nom) ? `d’${nom}` : `de ${nom}`);

function nomDuMur(cle: string, equipes: { id: number; nom: string }[], comites: { id: number; nom: string }[]): string {
	if (cle === 'centre') return 'Le centre';
	if (cle === 'vie') return 'Vie du centre';
	const [type, numero] = cle.split(':');
	const liste = type === 'equipe' ? equipes : comites;
	return liste.find((x) => x.id === Number(numero))?.nom ?? '';
}

const nomsDesMurs = (base: Base) => [base.select({ id: equipe.id, nom: equipe.nom }).from(equipe), base.select({ id: comite.id, nom: comite.nom, icone: comite.icone, theme: comite.theme }).from(comite)] as const;

const moiDe = (acteur: Acteur) => {
	if (acteur.type !== 'personne') throw new DonneeInvalide('Réservé aux personnes ayant une fiche');
	return acteur.id;
};

// Les tables des lignes de la cloche, par genre.
const TABLES = { publication: notification, commentaire: notification, relance: notification, mention: notification, reservation: avisReservation, remplacement: avisRemplacement, ete: avisEte, anomalie: avisAnomalie, demande: avisDemandeReferent, nomination: avisNomination, anniversaire: souhaitAnniversaire, anciennete: avisAnciennete, armement: avisArmement };

// Les sujets qui se coupent un à un au téléphone (Moi, puis Notifications) ; la cloche les garde. Leur nom est le lieu de leurs envois.
// Remplacements ; mentions (@) dans les murs ; engins (anomalies, prises de garde) ; demandes aux référents ;
// planning (été, semaines changées, manœuvres) ; vie du centre (anniversaires, félicitations, nominations). Les urgences ont leur lieu, à part.
export const SUJETS = ['remplacements', 'mentions', 'engins', 'demandes', 'planning', 'vie'] as const;
export type Sujet = (typeof SUJETS)[number];
const estSujet = (lieu: string): lieu is Sujet => (SUJETS as readonly string[]).includes(lieu);

// Écritures : le fil, puis un envoi par appareil des destinataires qui n'ont coupé ni tout, ni ce lieu.
// `mention` : 1, la personne est mentionnée ; 2, tout le mur l'est (@tous).
function ecrireFil(base: Base, ids: number[], publicationId: number, commentaireId: number | null, maintenant: string, relancePar: number | null = null, si?: SQL, mention: 0 | 1 | 2 = 0) {
	return base.insert(notification).select(
		base
			.select({
				id: sql<number | null>`null`.as('id'),
				personneId: personne.id,
				publicationId: sql<number>`${publicationId}`.as('publication_id'),
				commentaireId: sql<number | null>`${commentaireId}`.as('commentaire_id'),
				creeLe: sql<string>`${maintenant}`.as('cree_le'),
				lueLe: sql<string | null>`null`.as('lue_le'),
				relancePar: sql<number | null>`${relancePar}`.as('relance_par'),
				mention: sql<number>`${mention}`.as('mention')
			})
			.from(personne)
			.where(and(inArray(personne.id, parmi(ids)), si))
	);
}

// `ids` : une liste, ou une sous-requête d'identifiants de personnes. Lieu « reservations » : seul « tout » le coupe.
// `si` : une condition de plus, vérifiée au moment de l'écriture. `ligne` : le genre de la ligne de cloche écrite juste avant
// dans le même batch, quand la page d'arrivée ne la marque pas lue (avis d'été), ou pour plus de sûreté (anomalies, demandes) ; chaque envoi porte celle de sa
// personne (sa plus récente), pour que la toucher la marque lue. Les autres pages marquent déjà lu ce qu'elles montrent.
// `lieu` : un lieu, ou plusieurs (une manœuvre vient de son mur et du sujet « planning ») ; une coupure de l'un d'eux suffit.
// `calcules` : un tag ou un texte calculés à l'écriture (une demande créée dans le même batch, le nom de l'auteur), à la place de ceux de `donnees`.
export function mettreEnFile(base: Base, ids: number[] | SQLWrapper, lieu: string | string[], donnees: DonneesPush, maintenant: string, si?: SQL, ligne?: 'ete' | 'anomalie' | 'demande' | 'nomination' | 'anniversaire' | 'anciennete' | 'armement', calcules: { tag?: SQL; texte?: SQL } = {}) {
	const coupe = base
		.select({ un: sql`1` })
		.from(coupure)
		.where(and(eq(coupure.personneId, abonnementPush.personneId), inArray(coupure.lieu, ['tout', ...(Array.isArray(lieu) ? lieu : [lieu])])));
	const json = JSON.stringify(donnees);
	const t = ligne === undefined ? null : TABLES[ligne];
	let brut = sql`${json}`;
	for (const [cle, valeur] of Object.entries(calcules)) brut = sql`json_set(${brut}, ${`$.${cle}`}, ${valeur})`;
	const contenu = t === null ? sql<string>`${brut}` : sql<string>`json_set(${brut}, '$.lue', json_object('genre', ${ligne}, 'id', (select max(${t.id}) from ${t} where ${t.personneId} = "abonnement_push"."personne_id")))`;
	return base.insert(envoiPush).select(
		base
			.select({ id: sql<number | null>`null`.as('id'), abonnementId: abonnementPush.id, donnees: contenu.as('donnees'), creeLe: sql<string>`${maintenant}`.as('cree_le'), jeton: sql<string | null>`null`.as('jeton'), reserveeLe: sql<string | null>`null`.as('reservee_le'), essais: sql<number>`0`.as('essais') })
			.from(abonnementPush)
			.where(and(inArray(abonnementPush.personneId, Array.isArray(ids) ? parmi(ids) : ids), notExists(coupe), si))
	);
}

const nomComplet = (p: { prenom: string; nom: string } | undefined, auteur: string) => (auteur.startsWith('super:') ? 'Super administrateur' : `${p?.prenom ?? ''} ${p?.nom ?? ''}`.trim());

// Une publication : tous ses lecteurs du jour. Une lecture, une écriture.
export async function notifierPublication(base: Base, id: number, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const [lignes, agents, affectations, tenues, equipes, comites, auteurs] = await base.batch([
		base.select({ mur: publication.mur, auteur: publication.auteur, texte: publication.texte, comiteId: publication.comiteId }).from(publication).where(eq(publication.id, id)),
		...lecturesAgents(base, aujourdhui, true),
		...nomsDesMurs(base),
		base
			.select({ prenom: personne.prenom, nom: personne.nom })
			.from(personne)
			.where(auteurDe(sql`(select ${publication.auteur} from ${publication} where ${publication.id} = ${id})`))
	]);
	const p = lignes[0];
	if (!p) return;
	const auteur = idPersonne(p.auteur);
	const { lecteurs, voient } = lecteursDe(agentsDuJour([agents, affectations, tenues], aujourdhui), p.mur, auteur);
	// Une personne mentionnée l'apprend par sa mention, pas deux fois.
	const mentionnes = destinatairesMentions(p.texte, lecteurs, voient);
	const ids = lecteurs.filter((x) => !mentionnes.has(x));
	const auNomDe = comites.find((c) => c.id === p.comiteId);
	const nomMur = nomDuMur(p.mur, equipes, comites);
	const titre = auNomDe ? `${auNomDe.nom} a publié dans ${nomMur}` : `Publication ${deNom(nomComplet(auteurs[0], p.auteur))} (${nomMur})`;
	const donnees = { titre, texte: extrait(p.texte), url: `/echanges/${p.mur}/${id}`, tag: `publication:${id}` };
	const ecritures: BatchItem<'sqlite'>[] = [
		...(ids.length === 0 ? [] : [ecrireFil(base, ids, id, null, maintenant), mettreEnFile(base, ids, `mur:${p.mur}`, donnees, maintenant)]),
		...ecrireMentions(base, mentionnes, { id, mur: p.mur, nomMur }, null, nomComplet(auteurs[0], p.auteur), p.texte, maintenant)
	];
	const [premiere, ...autres] = ecritures;
	if (premiere) await base.batch([premiere, ...autres]);
}

// Les lecteurs prévenus d'un mur (ses membres naturels, le chef de centre et l'adjoint), et tous ceux qui le voient : en plus, le renfort
// polyvalent sur une équipe qu'il ne suit pas, prévenu seulement quand on le nomme. Jamais l'auteur.
function lecteursDe(agents: AgentDuJour[], mur: string, auteur: number | null) {
	const autres = agents.filter((x) => x.id !== auteur);
	return { lecteurs: autres.filter((x) => x.a.tous || estMembre(x.a, mur)).map((x) => x.id), voient: autres.filter((x) => voitLeMur(x.a, mur)).map((x) => x.id) };
}

// Les mentions d'un texte publié : à qui elles s'adressent, et comment (1 : nommée, parmi `voient`, qui voient le mur ; 2 : par @tous,
// parmi `lecteurs`). Nommée et comprise dans @tous : nommée. Ni l'un ni l'autre ne comprend l'auteur.
function destinatairesMentions(texte: string, lecteurs: number[], voient: number[]): Map<number, 1 | 2> {
	const { ids, tous } = mentionsDe(texte);
	const cibles = new Map<number, 1 | 2>();
	for (const x of ids) if (voient.includes(x)) cibles.set(x, 1);
	if (tous) for (const x of lecteurs) if (!cibles.has(x)) cibles.set(x, 2);
	return cibles;
}

// Les écritures des mentions : la ligne de la cloche (« Julie Martin vous a mentionné ») et, sauf la nuit (22 h-7 h), l'envoi au
// téléphone, qui se coupe par le sujet « mentions ». `commentaireId` : la mention est dans ce commentaire.
function ecrireMentions(base: Base, cibles: Map<number, 1 | 2>, p: { id: number; mur: string; nomMur: string }, commentaireId: number | null, nom: string, texte: string, maintenant: string): BatchItem<'sqlite'>[] {
	const ecritures: BatchItem<'sqlite'>[] = [];
	for (const genre of [1, 2] as const) {
		const ids = [...cibles].filter(([, g]) => g === genre).map(([x]) => x);
		if (ids.length === 0) continue;
		ecritures.push(ecrireFil(base, ids, p.id, commentaireId, maintenant, null, undefined, genre));
		if (estLaNuit(maintenant)) continue;
		const titre = `${nom} ${genre === 1 ? 'vous a mentionné' : 'prévient tout le mur'} (${p.nomMur})`;
		const url = `/echanges/${p.mur}/${p.id}${commentaireId === null ? '' : `#commentaire-${commentaireId}`}`;
		ecritures.push(mettreEnFile(base, ids, 'mentions', { titre, texte: extrait(texte), url, tag: `mention:${p.id}` }, maintenant));
	}
	return ecritures;
}

// Une publication modifiée : seulement les mentions nouvelles, à qui n'en a pas déjà été prévenu (une ligne « mention » de la cloche
// pour cette publication). Une lecture, une écriture au plus.
export async function notifierModification(base: Base, id: number, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const [lignes, agents, affectations, tenues, equipes, comites, auteurs, deja] = await base.batch([
		base.select({ mur: publication.mur, auteur: publication.auteur, texte: publication.texte }).from(publication).where(eq(publication.id, id)),
		...lecturesAgents(base, aujourdhui, true),
		...nomsDesMurs(base),
		base
			.select({ prenom: personne.prenom, nom: personne.nom })
			.from(personne)
			.where(auteurDe(sql`(select ${publication.auteur} from ${publication} where ${publication.id} = ${id})`)),
		base
			.select({ personneId: notification.personneId })
			.from(notification)
			.where(and(eq(notification.publicationId, id), isNull(notification.commentaireId), ne(notification.mention, 0)))
	]);
	const p = lignes[0];
	if (!p) return;
	const auteur = idPersonne(p.auteur);
	const pasDeja = (x: number) => !deja.some((d) => d.personneId === x);
	const { lecteurs, voient } = lecteursDe(agentsDuJour([agents, affectations, tenues], aujourdhui), p.mur, auteur);
	const [premiere, ...autres] = ecrireMentions(base, destinatairesMentions(p.texte, lecteurs.filter(pasDeja), voient.filter(pasDeja)), { id, mur: p.mur, nomMur: nomDuMur(p.mur, equipes, comites) }, null, nomComplet(auteurs[0], p.auteur), p.texte, maintenant);
	if (premiere) await base.batch([premiere, ...autres]);
}

// Une publication du planning (manœuvre annoncée, changée, annulée ou relancée) : ses convoqués du jour seulement,
// ou ceux qui n'ont pas encore répondu. Une lecture, une écriture.
export async function notifierConvoques(base: Base, id: number, maintenant: string, message: { titre: string; texte: string; seulementSansReponse: boolean }): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const [lignes, agents, affectations, tenues, reponses] = await base.batch([
		base.select({ mur: publication.mur, auteur: publication.auteur, convoques: publication.convoques }).from(publication).where(eq(publication.id, id)),
		...lecturesAgents(base, aujourdhui, true),
		base.select({ personneId: reponseEvenement.personneId }).from(reponseEvenement).where(eq(reponseEvenement.publicationId, id))
	]);
	const p = lignes[0];
	if (!p) return;
	const convoques = JSON.parse(p.convoques ?? '"tous"') as Convocation;
	const ids = agentsDuJour([agents, affectations, tenues], aujourdhui)
		.filter((x) => estConvoque(x.a, p.mur, convoques, x.id, p.auteur) && !(message.seulementSansReponse && reponses.some((r) => r.personneId === x.id)))
		.map((x) => x.id);
	if (ids.length === 0) return;
	const donnees = { titre: message.titre, texte: extrait(message.texte), url: `/echanges/${p.mur}/${id}`, tag: `publication:${id}` };
	// Une manœuvre se coupe par son mur ou par le sujet « planning ».
	await base.batch([ecrireFil(base, ids, id, null, maintenant), mettreEnFile(base, ids, [`mur:${p.mur}`, 'planning'], donnees, maintenant)]);
}

// « Marc Petit vous demande de répondre à la manœuvre du dimanche 13 décembre. » (à l'événement, hors planning).
export function phraseRelance(nom: string, auteur: string, debut: string | null, question: string | null = null): string {
	// Un sondage hors événement : on rappelle sa question.
	if (debut === null) return `${nom} vous demande de répondre au sondage « ${question ?? ''} ».`;
	const jour = formatDeDate({ weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${debut.slice(0, 10)}T00:00Z`));
	return `${nom} vous demande de répondre ${auteur === 'planning' ? 'à la manœuvre' : 'à l’événement'} du ${jour}.`;
}

// Les écritures d'une relance (à placer dans son batch, après la trace) : le fil de la cloche et la file des envois, de `ids`,
// seulement si `si` est vrai au moment de l'écriture (la trace écrite est bien celle de cette relance).
export function ecrireRelance(base: Base, ids: number[], p: { id: number; mur: string; auteur: string; texte: string; debut: string | null; question: string | null }, par: { id: number; nom: string }, maintenant: string, si: SQL) {
	const donnees = { titre: extrait(p.texte), texte: phraseRelance(par.nom, p.auteur, p.debut, p.question), url: `/echanges/${p.mur}/${p.id}`, tag: `publication:${p.id}` };
	// Comme les autres envois d'une manœuvre, elle se coupe aussi par le sujet « planning ».
	const lieux = p.auteur === 'planning' ? [`mur:${p.mur}`, 'planning'] : `mur:${p.mur}`;
	return [ecrireFil(base, ids, p.id, null, maintenant, par.id, si), mettreEnFile(base, ids, lieux, donnees, maintenant, si)] as const;
}

// Un commentaire : l'auteur de la publication, s'il lit encore le mur et n'a pas commenté lui-même ; et les personnes qu'il
// mentionne (l'auteur de la publication mentionné ne l'apprend qu'une fois). Une lecture, une écriture.
export async function notifierCommentaire(base: Base, id: number, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const [lignes, agents, affectations, tenues, auteurs, equipes, comites] = await base.batch([
		base
			.select({ publicationId: commentaire.publicationId, mur: publication.mur, destinataire: sql<string>`${publication.auteur}`.as('destinataire'), auteur: commentaire.auteur, texte: commentaire.texte })
			.from(commentaire)
			.innerJoin(publication, eq(publication.id, commentaire.publicationId))
			.where(eq(commentaire.id, id)),
		...lecturesAgents(base, aujourdhui, true),
		base
			.select({ prenom: personne.prenom, nom: personne.nom })
			.from(personne)
			.where(auteurDe(sql`(select ${commentaire.auteur} from ${commentaire} where ${commentaire.id} = ${id})`)),
		...nomsDesMurs(base)
	]);
	const c = lignes[0];
	if (!c) return;
	const auteur = idPersonne(c.auteur);
	const { lecteurs, voient } = lecteursDe(agentsDuJour([agents, affectations, tenues], aujourdhui), c.mur, auteur);
	const mentionnes = destinatairesMentions(c.texte, lecteurs, voient);
	const destinataire = idPersonne(c.destinataire);
	const nom = nomComplet(auteurs[0], c.auteur);
	const prevenir = destinataire !== null && c.auteur !== c.destinataire && voient.includes(destinataire) && !mentionnes.has(destinataire);
	const donnees = { titre: `${nom} a commenté votre publication`, texte: extrait(c.texte), url: `/echanges/${c.mur}/${c.publicationId}`, tag: `commentaires:${c.publicationId}` };
	const ecritures: BatchItem<'sqlite'>[] = [
		...(prevenir ? [ecrireFil(base, [destinataire], c.publicationId, id, maintenant), mettreEnFile(base, [destinataire], `mur:${c.mur}`, donnees, maintenant)] : []),
		...ecrireMentions(base, mentionnes, { id: c.publicationId, mur: c.mur, nomMur: nomDuMur(c.mur, equipes, comites) }, id, nom, c.texte, maintenant)
	];
	const [premiere, ...autres] = ecritures;
	if (premiere) await base.batch([premiere, ...autres]);
}

// Un message : les autres membres qui ont la messagerie, au téléphone seulement (les messages ont leur pastille). Une lecture, une écriture.
export async function notifierMessage(base: Base, id: number, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const leMessage = base.select({ conversationId: message.conversationId }).from(message).where(eq(message.id, id));
	const [lignes, membres] = await base.batch([
		base
			.select({ conversationId: message.conversationId, auteur: message.auteur, texte: message.texte, type: conversation.type, nomGroupe: conversation.nom, prenom: personne.prenom })
			.from(message)
			.innerJoin(conversation, eq(conversation.id, message.conversationId))
			.innerJoin(personne, eq(personne.id, message.auteur))
			.where(and(eq(message.id, id), isNull(message.supprime))),
		base
			.select({ id: membreConversation.personneId })
			.from(membreConversation)
			.where(
				and(
					inArray(membreConversation.conversationId, leMessage),
					ne(membreConversation.personneId, sql`(select ${message.auteur} from ${message} where ${message.id} = ${id})`),
					aLaMessagerie(membreConversation.personneId, aujourdhui)
				)
			)
	]);
	const m = lignes[0];
	const ids = membres.map((x) => x.id);
	if (!m || ids.length === 0) return;
	const donnees = {
		titre: m.type === 'deux' ? `Message de ${m.prenom}` : `Message de ${m.prenom} dans ${m.nomGroupe ?? 'un groupe'}`,
		texte: extrait(m.texte) || 'Photo',
		url: `/echanges/messages/${m.conversationId}`,
		tag: `conversation:${m.conversationId}`
	};
	await base.batch([mettreEnFile(base, ids, `conversation:${m.conversationId}`, donnees, maintenant)]);
}

// L'issue d'une demande reçue, pour `moi` : la même règle en JavaScript (le fil) et en SQL (les comptes).
function issueAvis(quoi: AvisRemplacement, etat: EtatDemande, remplacantId: number | null, moi: number): IssueAvis | null {
	if (quoi !== 'recue') return null;
	if (etat === 'a_valider' || etat === 'conclue') return remplacantId === moi ? null : 'Prise';
	return etat === 'annulee' ? 'Annulée' : etat === 'expiree' ? 'Expirée' : etat === 'refusee' ? 'Refusée' : null;
}
const avisTrancheSql = (qui: number | SQL) =>
	sql`${avisRemplacement.quoi} = 'recue' and exists (select 1 from ${demandeRemplacement} where ${demandeRemplacement.id} = ${avisRemplacement.demandeId} and (${demandeRemplacement.etat} in ('annulee', 'expiree', 'refusee') or (${demandeRemplacement.etat} in ('a_valider', 'conclue') and coalesce(${demandeRemplacement.remplacantId}, 0) <> ${qui})))`;

// Les non-lues de `qui` (un identifiant, ou la colonne d'une requête) : publications et commentaires, et les avis.
// Un avis de demande reçue puis tranchée sans `qui` ne compte plus.
const nonLuesSql = (qui: number | SQL) =>
	sql<number>`(select count(*) from ${notification} where ${notification.personneId} = ${qui} and ${notification.lueLe} is null) + (select count(*) from ${avisReservation} where ${avisReservation.personneId} = ${qui} and ${avisReservation.lueLe} is null) + (select count(*) from ${avisRemplacement} where ${avisRemplacement.personneId} = ${qui} and ${avisRemplacement.lueLe} is null and not (${avisTrancheSql(qui)})) + (select count(*) from ${avisEte} where ${avisEte.personneId} = ${qui} and ${avisEte.lueLe} is null) + (select count(*) from ${avisAnomalie} where ${avisAnomalie.personneId} = ${qui} and ${avisAnomalie.lueLe} is null) + (select count(*) from ${avisDemandeReferent} where ${avisDemandeReferent.personneId} = ${qui} and ${avisDemandeReferent.lueLe} is null) + (select count(*) from ${avisNomination} where ${avisNomination.personneId} = ${qui} and ${avisNomination.lueLe} is null) + (select count(*) from ${souhaitAnniversaire} where ${souhaitAnniversaire.personneId} = ${qui} and ${souhaitAnniversaire.lueLe} is null) + (select count(*) from ${avisAnciennete} where ${avisAnciennete.personneId} = ${qui} and ${avisAnciennete.lueLe} is null) + (select count(*) from ${avisArmement} where ${avisArmement.personneId} = ${qui} and ${avisArmement.lueLe} is null)`;

// Le chiffre de la cloche d'une personne (la colonne d'une requête), comme l'en-tête des pages le compose (+layout.server.ts) :
// non lues, remplacements à valider, messages signalés pour qui modère, réservations à trancher.
// Et une ligne pour les nouveautés du suivi du centre (chef, adjoint), comme l'en-tête. `qui` : la colonne "personne"."id" (le suivi lit sa ligne).
const clocheSql = (qui: SQL, aujourdhui: string, maintenant: string) => sql<number>`${nonLuesSql(qui)} + ${aValiderPar(qui, aujourdhui, maintenant)} + ${signalementsPour(qui, aujourdhui)} + ${aTrancherPar(qui, aujourdhui)} + (coalesce(${nouveautesSuiviSql(aujourdhui)}, 0) > 0)`;

// Les non-lues, et les remplacements à valider. Une requête.
const nonLuesDe = (base: Base, moi: number, aValider: SQL<number> = sql<number>`0`, suivi: SQL<number | null> = sql<number>`0`) =>
	base
		.select({ aValider: aValider.as('a_valider'), n: nonLuesSql(moi), suivi: sql<number | null>`${suivi}`.as('suivi') })
		.from(personne)
		.where(eq(personne.id, moi));

// Les avis de réservation reçus par la personne, les plus récents d'abord.
const avisDe = (base: Base, moi: number) =>
	base
		.select({ id: avisReservation.id, reservationId: avisReservation.reservationId, quoi: avisReservation.quoi, creeLe: avisReservation.creeLe, lueLe: avisReservation.lueLe, ressource: sql<string>`${ressource.nom}`.as('ressource'), forme: ressource.forme, debut: reservation.debut, fin: reservation.fin, motif: reservation.motif })
		.from(avisReservation)
		.innerJoin(reservation, eq(reservation.id, avisReservation.reservationId))
		.innerJoin(ressource, eq(ressource.id, reservation.ressourceId))
		.where(eq(avisReservation.personneId, moi))
		.orderBy(desc(avisReservation.id))
		.limit(FIL_MAX);

// Les avis de remplacement reçus par la personne, les plus récents d'abord.
const avisRemplacementsDe = (base: Base, moi: number) =>
	base
		.select({ id: avisRemplacement.id, demandeId: avisRemplacement.demandeId, quoi: avisRemplacement.quoi, creeLe: avisRemplacement.creeLe, lueLe: avisRemplacement.lueLe, genre: demandeRemplacement.genre, periodes: demandeRemplacement.periodes, creneau: demandeRemplacement.creneau, etat: demandeRemplacement.etat, remplacantId: demandeRemplacement.remplacantId, prenom: personne.prenom, nom: personne.nom, periodesAvis: sql<string | null>`${avisRemplacement.periodes}`.as('periodes_avis'), periodesDemandees: demandeRemplacement.periodesDemandees, auChef: demandeRemplacement.auChef })
		.from(avisRemplacement)
		.innerJoin(demandeRemplacement, eq(demandeRemplacement.id, avisRemplacement.demandeId))
		.innerJoin(personne, eq(personne.id, demandeRemplacement.demandeurId))
		.where(eq(avisRemplacement.personneId, moi))
		.orderBy(desc(avisRemplacement.id))
		.limit(FIL_MAX);

const avisEteDe = (base: Base, moi: number) => base.select().from(avisEte).where(eq(avisEte.personneId, moi)).orderBy(desc(avisEte.id)).limit(FIL_MAX);
const avisAnomaliesDe = (base: Base, moi: number) => base.select().from(avisAnomalie).where(eq(avisAnomalie.personneId, moi)).orderBy(desc(avisAnomalie.id)).limit(FIL_MAX);
const avisDemandesDe = (base: Base, moi: number) => base.select().from(avisDemandeReferent).where(eq(avisDemandeReferent.personneId, moi)).orderBy(desc(avisDemandeReferent.id)).limit(FIL_MAX);
const avisNominationsDe = (base: Base, moi: number) => base.select().from(avisNomination).where(eq(avisNomination.personneId, moi)).orderBy(desc(avisNomination.id)).limit(FIL_MAX);
const avisArmementDe = (base: Base, moi: number) => base.select().from(avisArmement).where(eq(avisArmement.personneId, moi)).orderBy(desc(avisArmement.id)).limit(FIL_MAX);
const avisAncienneteDe = (base: Base, moi: number) => base.select().from(avisAnciennete).where(eq(avisAnciennete.personneId, moi)).orderBy(desc(avisAnciennete.id)).limit(FIL_MAX);
const souhaitsDe = (base: Base, moi: number, aujourdhui: string) =>
	base
		.select({ id: souhaitAnniversaire.id, creeLe: souhaitAnniversaire.creeLe, lueLe: souhaitAnniversaire.lueLe, prenom: personne.prenom, nom: personne.nom, couleur: couleurDe(aujourdhui).as('couleur') })
		.from(souhaitAnniversaire)
		.innerJoin(personne, eq(personne.id, souhaitAnniversaire.auteurId))
		.where(eq(souhaitAnniversaire.personneId, moi))
		.orderBy(desc(souhaitAnniversaire.id))
		.limit(FIL_MAX);

// Écriture à placer dans le batch des écrans Remplacements : les avis sont vus.
export const marquerAvisRemplacementLus = (base: Base, moi: number, maintenant: string) => base.update(avisRemplacement).set({ lueLe: maintenant }).where(and(eq(avisRemplacement.personneId, moi), isNull(avisRemplacement.lueLe)));

// Écriture à placer dans le batch de « Mes réservations » : les avis sont vus.
export const marquerAvisLus = (base: Base, moi: number, maintenant: string) => base.update(avisReservation).set({ lueLe: maintenant }).where(and(eq(avisReservation.personneId, moi), isNull(avisReservation.lueLe)));

// Le fil de la cloche : les 50 plus récentes, et le nombre de non-lues. Une requête.
// `suivi` : les nouveautés du suivi du centre (chef, adjoint), une seule ligne de la cloche.
export async function filDeNotifications(base: Base, acteur: Acteur, maintenant: string): Promise<{ lignes: LigneFil[]; nonLues: number; remplacementsAValider: number; suivi: number }> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	if (acteur.type !== 'personne') return { lignes: [], nonLues: 0, remplacementsAValider: 0, suivi: 0 };
	const moi = acteur.id;
	// L'auteur d'une ligne : qui a relancé, sinon celui du commentaire, sinon celui de la publication.
	const auteur = sql<string>`coalesce('personne:' || ${notification.relancePar}, ${commentaire.auteur}, ${publication.auteur})`;
	const lesAuteurs = base.select({ auteur }).from(notification).innerJoin(publication, eq(publication.id, notification.publicationId)).leftJoin(commentaire, eq(commentaire.id, notification.commentaireId)).where(eq(notification.personneId, moi));
	const [lignes, [compte], equipes, comites, personnes, avis, remplacements, ete, anomalies, souhaits, nominations, demandes, anciennete, armement] = await base.batch([
		base
			.select({
				id: notification.id,
				publicationId: notification.publicationId,
				commentaireId: notification.commentaireId,
				creeLe: notification.creeLe,
				lueLe: notification.lueLe,
				mur: publication.mur,
				comiteId: publication.comiteId,
				relance: sql<number>`${notification.relancePar} is not null`.as('relance'),
				mention: notification.mention,
				debut: publication.debut,
				question: publication.sondageQuestion,
				publicationAuteur: sql<string>`${publication.auteur}`.as('publication_auteur'),
				auteur: auteur.as('auteur'),
				texte: sql<string>`substr(coalesce(${commentaire.texte}, ${publication.texte}), 1, 400)`.as('texte')
			})
			.from(notification)
			.innerJoin(publication, eq(publication.id, notification.publicationId))
			.leftJoin(commentaire, eq(commentaire.id, notification.commentaireId))
			.where(eq(notification.personneId, moi))
			.orderBy(desc(notification.id))
			.limit(FIL_MAX),
		nonLuesDe(base, moi, aValiderPar(moi, aujourdhui, maintenant), nouveautesSuiviSql(aujourdhui)),
		...nomsDesMurs(base),
		base
			.select({ id: personne.id, prenom: personne.prenom, nom: personne.nom, couleur: couleurDe(aujourdhui).as('couleur') })
			.from(personne)
			.where(inArray(sql`'personne:' || ${personne.id}`, lesAuteurs)),
		avisDe(base, moi),
		avisRemplacementsDe(base, moi),
		avisEteDe(base, moi),
		avisAnomaliesDe(base, moi),
		souhaitsDe(base, moi, aujourdhui),
		avisNominationsDe(base, moi),
		avisDemandesDe(base, moi),
		avisAncienneteDe(base, moi),
		avisArmementDe(base, moi)
	]);
	const dDemandes: LigneFil[] = demandes.map((a) => ({ id: a.id, type: 'demande', titre: a.titre, texte: a.texte, url: a.url, creeLe: a.creeLe, lue: a.lueLe !== null }));
	const dNominations: LigneFil[] = nominations.map((a) => ({ id: a.id, type: 'nomination', titre: a.titre, texte: a.texte, url: a.url, creeLe: a.creeLe, lue: a.lueLe !== null }));
	const dAnciennete: LigneFil[] = anciennete.map((a) => ({ id: a.id, type: 'anciennete', titre: a.titre, texte: a.texte, url: a.url, creeLe: a.creeLe, lue: a.lueLe !== null }));
	const dArmement: LigneFil[] = armement.map((a) => ({ id: a.id, type: 'armement', titre: a.titre, texte: a.texte, url: a.url, creeLe: a.creeLe, lue: a.lueLe !== null }));
	const dAnomalies: LigneFil[] = anomalies.map((a) => ({ id: a.id, type: 'anomalie', titre: a.titre, texte: a.texte, url: a.url, creeLe: a.creeLe, lue: a.lueLe !== null }));
	const dAnniversaire: LigneFil[] = souhaits.map((a) => ({ id: a.id, type: 'anniversaire', auteur: { prenom: a.prenom, nom: a.nom, couleur: a.couleur }, creeLe: a.creeLe, lue: a.lueLe !== null }));
	const dEte: LigneFil[] = ete.map((a) => ({ id: a.id, type: 'ete', quoi: a.quoi, titre: TITRES_ETE[a.quoi], texte: a.texte, url: a.url, creeLe: a.creeLe, lue: a.lueLe !== null }));
	const deRemplacements: LigneFil[] = remplacements.map((a) => {
		const issue = issueAvis(a.quoi, a.etat, a.remplacantId, moi);
		return {
			id: a.id,
			type: 'remplacement',
			demandeId: a.demandeId,
			quoi: a.quoi,
			titre: titreAvis(a.quoi, a.auChef),
			// Les périodes dont parle l'avis (notées à son écriture), sinon celles de la demande ; une demande partagée se dit par ses heures.
			texte: `${a.prenom} ${a.nom}, ${a.auChef === 'quitter' ? 'quitter une manœuvre' : a.auChef === 'rejoindre' ? 'rejoindre une manœuvre' : a.auChef === 'partir' ? `sans remplaçant, ${texteDemande(JSON.parse(a.periodesAvis ?? a.periodes), a.creneau === 1)}` : a.genre === 'manoeuvre' ? 'échange de manœuvre' : texteDemande(JSON.parse(a.periodesAvis ?? a.periodes), a.creneau === 1 || a.periodesDemandees !== null)}`,
			issue,
			creeLe: a.creeLe,
			lue: a.lueLe !== null || issue !== null
		};
	});
	const deReservations: LigneFil[] = avis.map((a) => ({ id: a.id, type: 'reservation', reservationId: a.reservationId, quoi: a.quoi, ressource: a.ressource, periode: periodeCourte(a.forme, a.debut, a.fin), motif: a.motif, creeLe: a.creeLe, lue: a.lueLe !== null }));
	return {
		nonLues: compte?.n ?? 0,
		remplacementsAValider: compte?.aValider ?? 0,
		suivi: compte?.suivi ?? 0,
		lignes: [...deMurs(lignes, personnes, equipes, comites), ...deReservations, ...deRemplacements, ...dEte, ...dAnomalies, ...dDemandes, ...dNominations, ...dAnniversaire, ...dAnciennete, ...dArmement].sort((a, b) => b.creeLe.localeCompare(a.creeLe)).slice(0, FIL_MAX)
	};
}

function deMurs(
	lignes: { id: number; publicationId: number; commentaireId: number | null; creeLe: string; lueLe: string | null; mur: string; comiteId: number | null; relance: number; mention: number; debut: string | null; question: string | null; publicationAuteur: string; auteur: string; texte: string }[],
	personnes: { id: number; prenom: string; nom: string; couleur: string | null }[],
	equipes: { id: number; nom: string }[],
	comites: Pick<ComiteLu, 'id' | 'nom' | 'icone' | 'theme'>[]
): LigneFil[] {
	return lignes.map((l) => {
			const p = personnes.find((x) => x.id === idPersonne(l.auteur));
			// Seule la publication est signée du comité : un commentaire, une relance ou une mention reste à son auteur.
			const auNomDe = l.commentaireId === null && l.relance === 0 && l.mention === 0 ? comites.find((c) => c.id === l.comiteId) : undefined;
			const auteur = p ? { prenom: p.prenom, nom: p.nom, couleur: p.couleur } : l.auteur === 'planning' ? { prenom: 'Planning', nom: '', couleur: null, appli: true as const } : l.auteur.startsWith('super:') ? { prenom: 'Super', nom: 'administrateur', couleur: null } : { prenom: '', nom: 'Personne inconnue', couleur: null };
			return {
				id: l.id,
				type: l.relance === 1 ? 'relance' : l.mention > 0 ? 'mention' : l.commentaireId === null ? 'publication' : 'commentaire',
				...(l.relance === 1 && { phrase: phraseRelance(`${auteur.prenom} ${auteur.nom}`.trim(), l.publicationAuteur, l.debut, l.question) }),
				...(l.mention > 0 && { phrase: `${`${auteur.prenom} ${auteur.nom}`.trim()} ${l.mention === 1 ? 'vous a mentionné' : 'prévient tout le mur'} (${nomDuMur(l.mur, equipes, comites)})`, ...(l.commentaireId !== null && { commentaireId: l.commentaireId }) }),
				cle: l.mur as CleMur,
				nomMur: nomDuMur(l.mur, equipes, comites),
				publicationId: l.publicationId,
				auteur,
				...(auNomDe && { comite: { nom: auNomDe.nom, icone: iconeDuComite(auNomDe) } }),
				extrait: extrait(l.texte),
				creeLe: l.creeLe,
				lue: l.lueLe !== null
			};
		});
}

// `suivi` : les nouveautés du suivi du centre (nul pour qui n'y a pas accès ; 0 pour le super administrateur, sans compteur).
// L'en-tête de chaque page : de quoi composer la cloche (non-lues, remplacements à valider, messages signalés pour qui modère,
// réservations à trancher), les messages non lus (la pastille d'Échanges), le visage de la personne et la version de l'écusson
// du centre (null sans écusson). Une requête légère, les mêmes comptes en SQL que la pastille d'un envoi (prendreEnvois).
// Pour le super administrateur, sans visage ni messages : les signalements et réservations par ses droits, et l'écusson.
export async function enTeteDe(
	base: Base,
	acteur: Acteur,
	aujourdhui: string,
	maintenant = `${aujourdhui}T00:00`
): Promise<{ nonLues: number; remplacementsAValider: number; remplacementsARepondre: number; signalements: number; aTrancher: number; nonLus: number; suivi: number | null; visage: { prenom: string; nom: string; couleur: string | null } | null; ecusson: number | null; exterieur: boolean; valideur: boolean }> {
	exigerDate(aujourdhui);
	if (acteur.type !== 'personne') {
		const [signalements, aTrancher, ecusson] = await Promise.all([nombreSignalements(base, acteur, aujourdhui), nombreAValider(base, acteur, aujourdhui), ecussonDuCentre(base)]);
		return { nonLues: 0, remplacementsAValider: 0, remplacementsARepondre: 0, signalements, aTrancher, nonLus: 0, suivi: 0, visage: null, ecusson, exterieur: false, valideur: false };
	}
	const qui = sql`"personne"."id"`;
	const [l] = await base
		.select({
			prenom: personne.prenom,
			nom: personne.nom,
			couleur: couleurDe(aujourdhui),
			// Chaque compte dans un sql`…` de plus, comme dans prendreEnvois : sinon drizzle écrirait les colonnes de ses sous-requêtes
			// sans leur table (requête sur une seule table), et SQLite ne saurait pas de laquelle il s'agit.
			nonLues: sql<number>`${nonLuesSql(qui)}`,
			aValider: sql<number>`${aValiderPar(qui, aujourdhui, maintenant)}`,
			// Les demandes à répondre : « Remplacements » le dit dans Moi et dans Planning.
			aRepondre: sql<number>`${aRepondrePar(qui, maintenant)}`,
			signalements: sql<number>`${signalementsPour(qui, aujourdhui)}`,
			aTrancher: sql<number>`${aTrancherPar(qui, aujourdhui)}`,
			nonLus: sql<number>`${nonLusPour(qui, aujourdhui)}`,
			// Les nouveautés du suivi du centre (chef, adjoint) : une ligne de la cloche, sans envoi au téléphone.
			suivi: sql<number | null>`${nouveautesSuiviSql(aujourdhui)}`,
			ecusson: sql<number | null>`(select ${ecusson.photoId} from ${ecusson})`,
			// Une personne d'un profil extérieur (retraité, réserve citoyenne) : la navigation n'offre pas le planning.
			exterieur: sql<number>`exists (select 1 from profil pr where pr.id = "personne"."profil_id" and pr.type_personne = 'exterieur')`,
			// Qui valide des remplacements : « Mes remplacements » le dit dans Moi.
			valideur: sql<number>`${valideurSql(qui, aujourdhui)}`
		})
		.from(personne)
		.where(eq(personne.id, acteur.id));
	if (!l) return { nonLues: 0, remplacementsAValider: 0, remplacementsARepondre: 0, signalements: 0, aTrancher: 0, nonLus: 0, suivi: null, visage: null, ecusson: await ecussonDuCentre(base), exterieur: false, valideur: false };
	return { nonLues: l.nonLues, remplacementsAValider: l.aValider, remplacementsARepondre: l.aRepondre, signalements: l.signalements, aTrancher: l.aTrancher, nonLus: l.nonLus, suivi: l.suivi, visage: { prenom: l.prenom, nom: l.nom, couleur: l.couleur }, ecusson: l.ecusson, exterieur: l.exterieur === 1, valideur: l.valideur === 1 };
}

export async function toutMarquerLu(base: Base, acteur: Acteur, maintenant: string): Promise<void> {
	exigerDateHeure(maintenant, 'Date');
	if (acteur.type !== 'personne') return;
	await base.batch([base.update(notification).set({ lueLe: maintenant }).where(and(eq(notification.personneId, acteur.id), isNull(notification.lueLe))), marquerAvisLus(base, acteur.id, maintenant), marquerAvisRemplacementLus(base, acteur.id, maintenant), base.update(avisEte).set({ lueLe: maintenant }).where(and(eq(avisEte.personneId, acteur.id), isNull(avisEte.lueLe))), base.update(avisAnomalie).set({ lueLe: maintenant }).where(and(eq(avisAnomalie.personneId, acteur.id), isNull(avisAnomalie.lueLe))), base.update(avisDemandeReferent).set({ lueLe: maintenant }).where(and(eq(avisDemandeReferent.personneId, acteur.id), isNull(avisDemandeReferent.lueLe))), base.update(avisNomination).set({ lueLe: maintenant }).where(and(eq(avisNomination.personneId, acteur.id), isNull(avisNomination.lueLe))), base.update(souhaitAnniversaire).set({ lueLe: maintenant }).where(and(eq(souhaitAnniversaire.personneId, acteur.id), isNull(souhaitAnniversaire.lueLe))), base.update(avisAnciennete).set({ lueLe: maintenant }).where(and(eq(avisAnciennete.personneId, acteur.id), isNull(avisAnciennete.lueLe))), base.update(avisArmement).set({ lueLe: maintenant }).where(and(eq(avisArmement.personneId, acteur.id), isNull(avisArmement.lueLe)))]);
}

// Ouvrir une ligne de la cloche la marque lue, quelle que soit la page où elle mène. Une requête ; seulement les siennes.
export async function marquerLue(base: Base, acteur: Acteur, genre: string, id: number, maintenant: string): Promise<void> {
	exigerDateHeure(maintenant, 'Date');
	if (!Object.hasOwn(TABLES, genre)) throw new DonneeInvalide('Notification inconnue');
	if (acteur.type !== 'personne') return;
	const t = TABLES[genre as keyof typeof TABLES];
	await base.update(t).set({ lueLe: maintenant }).where(and(eq(t.id, id), eq(t.personneId, acteur.id), isNull(t.lueLe)));
}

// Écritures à placer dans un batch de lecture : ouvrir un mur marque lues ses publications ; ouvrir une publication, elle et ses commentaires.
export const marquerLuesDuMur = (base: Base, moi: number, cle: string, maintenant: string) =>
	base
		.update(notification)
		.set({ lueLe: maintenant })
		.where(and(eq(notification.personneId, moi), isNull(notification.lueLe), isNull(notification.commentaireId), inArray(notification.publicationId, base.select({ id: publication.id }).from(publication).where(eq(publication.mur, cle)))));

export const marquerLueLaPublication = (base: Base, moi: number, id: number, maintenant: string) =>
	base
		.update(notification)
		.set({ lueLe: maintenant })
		.where(and(eq(notification.personneId, moi), isNull(notification.lueLe), eq(notification.publicationId, id)));

// Couper (oui) ou réactiver un lieu : « tout », « urgences » (celles du centre, pour le chef et l'adjoint), « courriel » (les demandes par e-mail), un sujet (SUJETS), « mur:<clé> » (un mur que la personne lit) ou « conversation:<id> » (dont elle est membre).
// Réactiver ne vérifie que la forme : on peut toujours retirer une coupure.
export async function couper(base: Base, acteur: Acteur, lieu: string, oui: boolean, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	const mur = /^mur:(.+)$/.exec(lieu)?.[1];
	const conv = /^conversation:([1-9]\d*)$/.exec(lieu)?.[1];
	if (lieu !== 'tout' && lieu !== 'urgences' && lieu !== 'courriel' && !estSujet(lieu) && mur === undefined && conv === undefined) throw new DonneeInvalide('Lieu inconnu');
	if (!oui) {
		await base.delete(coupure).where(and(eq(coupure.personneId, moi), eq(coupure.lieu, lieu)));
		return;
	}
	if (mur !== undefined) await exigerMur(base, acteur, mur, aujourdhui, 'lire');
	if (conv !== undefined) {
		const membre = await base
			.select({ id: membreConversation.personneId })
			.from(membreConversation)
			.where(and(eq(membreConversation.conversationId, Number(conv)), eq(membreConversation.personneId, moi)));
		if (membre.length === 0) throw new DonneeInvalide('Conversation inconnue');
	}
	await base.insert(coupure).values({ personneId: moi, lieu }).onConflictDoNothing();
}

// Le renfort polyvalent suit une équipe active (`oui`) : ses murs le font sonner. Ne plus la suivre se fait toujours.
export async function suivreEquipe(base: Base, acteur: Acteur, equipeId: number, oui: boolean, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	if (!oui) {
		await base.delete(equipeSuivie).where(and(eq(equipeSuivie.personneId, moi), eq(equipeSuivie.equipeId, equipeId)));
		return;
	}
	if (!(await aLeDroit(base, acteur, 'RENFORT_POLYVALENT', { type: 'centre' }, aujourdhui))) throw new RefusDroit('RENFORT_POLYVALENT', { type: 'centre' });
	const [active] = await base.select({ id: equipe.id }).from(equipe).where(and(eq(equipe.id, equipeId), eq(equipe.active, 1)));
	if (!active) throw new DonneeInvalide('Équipe inconnue');
	await base.insert(equipeSuivie).values({ personneId: moi, equipeId }).onConflictDoNothing();
}

export async function estCoupe(base: Base, acteur: Acteur, lieu: string): Promise<boolean> {
	if (acteur.type !== 'personne') return false;
	const lignes = await base
		.select({ lieu: coupure.lieu })
		.from(coupure)
		.where(and(eq(coupure.personneId, acteur.id), eq(coupure.lieu, lieu)));
	return lignes.length > 0;
}

const RANG_MUR: Record<string, number> = { centre: 0, vie: 1, equipe: 2, comite: 3 };

// Moi → Notifications : « tout » coupé ou non, les lieux coupés (murs puis conversations, nommés), le nombre d'appareils ;
// pour le chef de centre et l'adjoint, s'ils reçoivent les urgences du centre ; pour qui tient un rôle (et peut recevoir des demandes),
// s'il les reçoit par e-mail (nuls pour les autres). Une requête.
// `sujets` : pour chaque sujet, s'il sonne au téléphone. `renfort` : pour le renfort polyvalent, les équipes actives autres que la sienne,
// et s'il les suit (null pour les autres).
type EquipeSuivable = { id: number; nom: string; suivie: boolean };
export async function mesNotifications(
	base: Base,
	acteur: Acteur,
	aujourdhui: string
): Promise<{ tout: boolean; coupes: { lieu: string; nom: string }[]; appareils: number; urgences: boolean | null; courriel: boolean | null; renfort: EquipeSuivable[] | null; sujets: Record<Sujet, boolean> }> {
	exigerDate(aujourdhui);
	const tousLesSujets = (lieux: { lieu: string }[]) => Object.fromEntries(SUJETS.map((x) => [x, !lieux.some((l) => l.lieu === x)])) as Record<Sujet, boolean>;
	if (acteur.type !== 'personne') return { tout: false, coupes: [], appareils: 0, urgences: null, courriel: null, renfort: null, sujets: tousLesSujets([]) };
	const moi = acteur.id;
	const conversationsCoupees = base
		.select({ id: sql<number>`cast(substr(${coupure.lieu}, 14) as integer)` })
		.from(coupure)
		.where(and(eq(coupure.personneId, moi), sql`${coupure.lieu} like 'conversation:%'`));
	const [lieux, [appareils], equipes, comites, conversations, autres, suivables] = await base.batch([
		base.select({ lieu: coupure.lieu }).from(coupure).where(eq(coupure.personneId, moi)),
		base
			.select({
				n: count(),
				chef: sql<number>`${estChefOuAdjointSql(moi, aujourdhui)}`,
				role: sql<number>`exists (select 1 from attribution a join responsabilite r on r.id = a.responsabilite_id where a.personne_id = ${moi} and r.archivee_le is null and a.debut <= ${aujourdhui} and (a.fin is null or a.fin >= ${aujourdhui}))`,
				// Comme droitsDe : un rôle tenu pour le centre qui donne le renfort polyvalent.
				polyvalent: sql<number>`${aLeDroitAuCentreSql(sql`${moi}`, 'RENFORT_POLYVALENT', aujourdhui)}`
			})
			.from(abonnementPush)
			.where(eq(abonnementPush.personneId, moi)),
		...nomsDesMurs(base),
		base.select({ id: conversation.id, type: conversation.type, nom: conversation.nom }).from(conversation).where(inArray(conversation.id, conversationsCoupees)),
		base
			.select({ conversationId: membreConversation.conversationId, prenom: personne.prenom, nom: personne.nom })
			.from(membreConversation)
			.innerJoin(personne, eq(personne.id, membreConversation.personneId))
			.where(and(inArray(membreConversation.conversationId, conversationsCoupees), ne(membreConversation.personneId, moi))),
		base
			.select({
				id: equipe.id,
				nom: equipe.nom,
				suivie: sql<number>`exists (select 1 from ${equipeSuivie} s where s.personne_id = ${moi} and s.equipe_id = ${equipe.id})`,
				mienne: sql<number>`exists (select 1 from ${affectationEquipe} a where a.personne_id = ${moi} and a.equipe_id = ${equipe.id} and a.debut <= ${aujourdhui} and (a.fin is null or a.fin >= ${aujourdhui}))`
			})
			.from(equipe)
			.where(eq(equipe.active, 1))
			.orderBy(asc(equipe.ordreRotation))
	]);
	const murs = lieux
		.filter((l) => l.lieu.startsWith('mur:'))
		.map((l) => ({ lieu: l.lieu, cle: l.lieu.slice(4) }))
		.map((l) => ({ lieu: l.lieu, nom: nomDuMur(l.cle, equipes, comites), rang: RANG_MUR[l.cle.split(':')[0]!] ?? 9 }))
		.sort((a, b) => a.rang - b.rang || a.nom.localeCompare(b.nom, 'fr'))
		.map(({ lieu, nom }) => ({ lieu, nom }));
	const convs = conversations
		.map((c) => {
			const autre = autres.find((x) => x.conversationId === c.id);
			return { lieu: `conversation:${c.id}`, nom: c.type === 'deux' ? `${autre?.prenom ?? ''} ${autre?.nom ?? ''}`.trim() : (c.nom ?? '') };
		})
		.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
	return { tout: lieux.some((l) => l.lieu === 'tout'), coupes: [...murs, ...convs], appareils: appareils?.n ?? 0, urgences: appareils?.chef ? !lieux.some((l) => l.lieu === 'urgences') : null, courriel: appareils?.role ? !lieux.some((l) => l.lieu === 'courriel') : null,
		renfort: appareils?.polyvalent ? suivables.filter((e) => !e.mienne).map((e) => ({ id: e.id, nom: e.nom, suivie: e.suivie === 1 })) : null,
		sujets: tousLesSujets(lieux)
	};
}

export type Abonnement = { endpoint: string; p256dh: string; auth: string; appareil: string };

const CLE = /^[A-Za-z0-9_-]{1,200}$/;
const APPAREILS_MAX = 10;
// Les services push des navigateurs (Chrome et Edge, Firefox, Safari, anciens Edge) : le Worker ne poste jamais ailleurs.
const SERVICES_PUSH = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];

function servicePushConnu(endpoint: string): boolean {
	if (endpoint.length > 1000) return false;
	try {
		const url = new URL(endpoint);
		return url.protocol === 'https:' && url.username === '' && url.port === '' && SERVICES_PUSH.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
	} catch {
		return false;
	}
}

// Un appareil abonné : s'il l'était déjà (même adresse), il passe à cette personne, sans les envois encore en file pour l'ancienne.
// Dix appareils au plus par personne : le plus ancien laisse sa place.
export async function abonner(base: Base, acteur: Acteur, a: Abonnement, maintenant: string): Promise<void> {
	exigerDateHeure(maintenant, 'Date');
	const moi = moiDe(acteur);
	const endpoint = typeof a.endpoint === 'string' ? a.endpoint : '';
	if (!servicePushConnu(endpoint) || typeof a.p256dh !== 'string' || !CLE.test(a.p256dh) || typeof a.auth !== 'string' || !CLE.test(a.auth)) throw new DonneeInvalide('Abonnement invalide');
	const appareil = typeof a.appareil === 'string' ? a.appareil.slice(0, 80) : '';
	const lAbonnement = base.select({ id: abonnementPush.id }).from(abonnementPush).where(eq(abonnementPush.endpoint, endpoint));
	const recents = base.select({ id: abonnementPush.id }).from(abonnementPush).where(eq(abonnementPush.personneId, moi)).orderBy(desc(abonnementPush.creeLe), desc(abonnementPush.id)).limit(APPAREILS_MAX);
	await base.batch([
		base.delete(envoiPush).where(inArray(envoiPush.abonnementId, lAbonnement)),
		base
			.insert(abonnementPush)
			.values({ personneId: moi, endpoint, p256dh: a.p256dh, auth: a.auth, appareil, creeLe: maintenant })
			.onConflictDoUpdate({ target: abonnementPush.endpoint, set: { personneId: moi, p256dh: a.p256dh, auth: a.auth, appareil, creeLe: maintenant } }),
		base.delete(abonnementPush).where(and(eq(abonnementPush.personneId, moi), notInArray(abonnementPush.id, recents)))
	]);
}

export async function desabonner(base: Base, acteur: Acteur, endpoint: string): Promise<void> {
	if (acteur.type !== 'personne') return;
	await base.delete(abonnementPush).where(and(eq(abonnementPush.personneId, acteur.id), eq(abonnementPush.endpoint, endpoint)));
}

// « Me déconnecter de tous mes appareils » : aucun ne reçoit plus ses notifications (envois en file compris, en cascade).
export async function desabonnerPartout(base: Base, acteur: Acteur): Promise<void> {
	if (acteur.type !== 'personne') return;
	await base.delete(abonnementPush).where(eq(abonnementPush.personneId, acteur.id));
}

// `essais` : 1 au premier envoi, plus après une coupure. `pastille` : le chiffre de la cloche de la personne et ses messages non lus, au moment du lot.
export type Envoi = { id: number; abonnementId: number; personneId: number; endpoint: string; p256dh: string; auth: string; essais: number; donnees: DonneesPush; pastille: number };

// Un lot réserve ses envois, puis ne les retire de la file qu'une fois partis (finirEnvois). Coupé en route (Cloudflare arrête
// la requête), il laisse ses envois réservés : un passage suivant les reprend, cinq minutes au moins après (5 à 15 minutes avec le réveil de dix minutes), trois fois au plus.
// Un envoi repris alors qu'il était déjà parti remplace la notification encore affichée (même `tag`), sans en ajouter une ;
// arrivé après un plus récent du même fil, il ne le remplace pas (voir notification-recue.ts de l'appli).
export const REPRISE_MINUTES = 5;
export const ESSAIS_MAX = 3;

// Les plus anciens envois libres, réservés d'un même bloc (`jeton`) : deux lots qui se croisent ne prennent jamais le même.
// Dans le même bloc, ceux coupés ESSAIS_MAX fois sont abandonnés, et le chiffre de la cloche de chaque personne du lot est compté,
// plus ses messages non lus (la pastille sur l'icône de l'appli). Une requête à la base. `ici` : l'heure de Paris.
export async function prendreEnvois(base: Base, max: number, maintenant = new Date(), ici = heureDeParis(maintenant)): Promise<{ jeton: string; envois: Envoi[] }> {
	const aujourdhui = exigerDateHeure(ici, 'Date');
	const jeton = crypto.randomUUID();
	const limite = new Date(maintenant.getTime() - REPRISE_MINUTES * 60_000).toISOString();
	const libres = or(isNull(envoiPush.reserveeLe), and(lte(envoiPush.reserveeLe, limite), lt(envoiPush.essais, ESSAIS_MAX)));
	const premiers = base.select({ id: envoiPush.id }).from(envoiPush).where(libres).orderBy(asc(envoiPush.id)).limit(max);
	const duLot = base.select({ id: abonnementPush.personneId }).from(envoiPush).innerJoin(abonnementPush, eq(abonnementPush.id, envoiPush.abonnementId)).where(eq(envoiPush.jeton, jeton));
	const [abandonnes, , lignes, cloches] = await base.batch([
		base
			.delete(envoiPush)
			.where(and(lte(envoiPush.reserveeLe, limite), gte(envoiPush.essais, ESSAIS_MAX)))
			.returning({ id: envoiPush.id }),
		base
			.update(envoiPush)
			.set({ jeton, reserveeLe: maintenant.toISOString(), essais: sql`${envoiPush.essais} + 1` })
			.where(inArray(envoiPush.id, premiers)),
		base
			.select({ id: envoiPush.id, abonnementId: envoiPush.abonnementId, personneId: abonnementPush.personneId, endpoint: abonnementPush.endpoint, p256dh: abonnementPush.p256dh, auth: abonnementPush.auth, essais: envoiPush.essais, donnees: envoiPush.donnees })
			.from(envoiPush)
			.innerJoin(abonnementPush, eq(abonnementPush.id, envoiPush.abonnementId))
			.where(eq(envoiPush.jeton, jeton))
			.orderBy(asc(envoiPush.id)),
		base
			.select({ id: personne.id, n: sql<number>`${clocheSql(sql`"personne"."id"`, aujourdhui, ici)} + ${nonLusPour(sql`"personne"."id"`, aujourdhui)}`.as('n') })
			.from(personne)
			.where(inArray(personne.id, duLot))
	]);
	if (abandonnes.length > 0) console.warn('Notifications abandonnées après des envois coupés', abandonnes.length);
	const pastille = new Map(cloches.map((c) => [c.id, c.n]));
	return { jeton, envois: lignes.map((l) => ({ ...l, donnees: JSON.parse(l.donnees) as DonneesPush, pastille: pastille.get(l.personneId) ?? 0 })) };
}

// Aucun envoi en file, réservé ou non : le réveil n'a alors pas de lot à prendre (prendreEnvois n'aurait rien trouvé, rien retiré).
export async function fileDEnvoisVide(base: Base): Promise<boolean> {
	return (await base.select({ id: envoiPush.id }).from(envoiPush).limit(1)).length === 0;
}

// Le lot est parti : ses envois sont retirés de la file, qu'ils aient été reçus ou refusés (jamais renvoyés), et les abonnements
// périmés (le service push répond 404 ou 410) supprimés, avec leurs envois. Une requête à la base.
export async function finirEnvois(base: Base, jeton: string, perimes: number[]): Promise<void> {
	const retires = base.delete(envoiPush).where(eq(envoiPush.jeton, jeton));
	if (perimes.length === 0) await retires;
	else await base.batch([retires, base.delete(abonnementPush).where(inArray(abonnementPush.id, parmi(perimes)))]);
}

// Ménage de nuit : notifications et envois restés en file créés avant `avant` (AAAA-MM-JJ), et les traces des @tous de ces jours-là.
export async function effacerVieillesNotifications(base: Base, avant: string): Promise<void> {
	exigerDate(avant);
	await base.batch([base.delete(notification).where(lt(notification.creeLe, avant)), base.delete(avisReservation).where(lt(avisReservation.creeLe, avant)), base.delete(avisRemplacement).where(lt(avisRemplacement.creeLe, avant)), base.delete(avisEte).where(lt(avisEte.creeLe, avant)), base.delete(avisAnomalie).where(lt(avisAnomalie.creeLe, avant)), base.delete(avisDemandeReferent).where(lt(avisDemandeReferent.creeLe, avant)), base.delete(avisNomination).where(lt(avisNomination.creeLe, avant)), base.delete(avisAnciennete).where(lt(avisAnciennete.creeLe, avant)), base.delete(avisArmement).where(lt(avisArmement.creeLe, avant)), base.delete(envoiPush).where(lt(envoiPush.creeLe, avant)), base.delete(mentionTous).where(lt(mentionTous.jour, avant))]);
}

// Au départ d'une personne : ses appareils, son fil et ses coupures. Écritures à placer dans un batch.
export const effacerNotificationsDe = (base: Base, personneId: number) =>
	[base.delete(abonnementPush).where(eq(abonnementPush.personneId, personneId)), base.delete(notification).where(eq(notification.personneId, personneId)), base.delete(avisReservation).where(eq(avisReservation.personneId, personneId)), base.delete(avisRemplacement).where(eq(avisRemplacement.personneId, personneId)), base.delete(avisEte).where(eq(avisEte.personneId, personneId)), base.delete(avisAnomalie).where(eq(avisAnomalie.personneId, personneId)), base.delete(avisDemandeReferent).where(eq(avisDemandeReferent.personneId, personneId)), base.delete(avisNomination).where(eq(avisNomination.personneId, personneId)), base.delete(souhaitAnniversaire).where(or(eq(souhaitAnniversaire.personneId, personneId), eq(souhaitAnniversaire.auteurId, personneId))), base.delete(avisAnciennete).where(or(eq(avisAnciennete.personneId, personneId), eq(avisAnciennete.agentId, personneId), eq(avisAnciennete.auteurId, personneId))), base.delete(avisArmement).where(eq(avisArmement.personneId, personneId)), base.delete(coupure).where(eq(coupure.personneId, personneId))] as const;
