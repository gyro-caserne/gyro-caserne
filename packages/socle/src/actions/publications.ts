import { and, asc, count, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { Base, BasePhotos } from '../base.ts';
import { ajouterJours, exigerDate, exigerDateHeure, momentEvenement } from '../dates.ts';
import { droitsDe, type Acteur, type DroitAccorde } from '../droits.ts';
import { DonneeInvalide } from '../erreurs.ts';
import { ligneJournal } from '../journal.ts';
import { REPONSES_EVENEMENT, TYPES_PUBLICATION, type ReponseEvenement, type TypePublication } from '../listes.ts';
import { avecPdf, avecPhotos, effacerPhotos, exigerPdf, exigerPhotos, lireOctets, roleDe, texte, type Pdf, type Photo } from '../commun.ts';
import { iconeDuComite, type NomIcone } from '../icones.ts';
import { accesMur, agentsDuJour, equipesConvoquees, estConvoque, type Convocation, exigerMur, lecturesAgents, membresDe, refusMur, type AgentsLus, type Appartenances, type CleMur, type ComiteLu, type Mur } from '../murs.ts';
import { commentaire, equipe, jaime, journal, manoeuvre, pdfPublication, personne, photoPublication, priseConnaissance, publication, reponseEvenement, visiteMur, voteSondage } from '../schema.ts';
import { fichierLu, octetsDe, pdf as octetsPdf, photo as octetsPhoto } from '../schema-photos.ts';
import type { CommentaireVue } from './interactions.ts';
import { aLaMessagerie } from '../messagerie.ts';
import { nomActeur } from './personnes.ts';
import { marquerLueLaPublication, marquerLuesDuMur } from '../notifications.ts';
import { avecLimiteTous, exigerTexteMentions, traceTous } from '../mentions-murs.ts';
import { texteSimple } from '../mentions.ts';

// D1 lie 100 paramètres au plus par requête : épinglées et page restent sous ce seuil.
const EPINGLEES_MAX = 10;
const PAGE_MAX = 30;

export type Convoques = 'tous' | number[];

export type DonneesPublication = {
	type: TypePublication;
	texte: string;
	priseDeConnaissance?: boolean;
	evenement?: { debut: string; lieu: string; convoques: Convoques };
	sondage?: { question: string; reponses: string[]; plusieurs?: boolean; nominatif?: boolean; ouverture: string; cloture: string };
	photos?: Photo[];
	// Un PDF au plus, avec l'aperçu de sa page 1 fait par le navigateur.
	pdf?: Pdf | null;
	// Au nom de ce comité : son rapporteur en fonction, dans Vie du centre seulement.
	comiteId?: number | null;
};

export type PublicationVue = {
	id: number;
	cle: CleMur;
	// `couleur` : celle de son équipe en cours ; `role` : Chef de centre, Adjoint ou Chef de garde. Null pour un auteur parti ou le super administrateur.
	// `ecrireA` : l'auteur, à qui l'acteur peut répondre en privé (il a la messagerie, et ce n'est pas l'acteur) ; null sinon.
	// `appli` : publiée par l'appli (le planning), signée de son icône, sans initiales.
	auteur: { prenom: string; nom: string; couleur: string | null; role: string | null; ecrireA: number | null; appli?: true };
	// Publiée au nom d'un comité : son nom et son icône d'aujourd'hui, même s'il est dissous ou que l'auteur n'est plus rapporteur.
	comite: { nom: string; icone: NomIcone } | null;
	type: TypePublication;
	texte: string;
	creeLe: string;
	modifieeLe: string | null;
	// Ce que l'appli a publié, changé par une personne (manœuvre modifiée ou annulée) : son nom et quand.
	modifieePar: { nom: string; le: string } | null;
	epinglee: boolean;
	commentairesFermes: boolean;
	// Une manœuvre annulée par le planning : la publication reste, on n'y répond plus.
	annulee: boolean;
	photos: number[];
	// Le PDF joint : servi par pdfDePublication, son aperçu par apercuPdf. `pages` : null si le navigateur n'a pas pu le lire.
	pdf: { nom: string; pages: number | null; taille: number; apercu: boolean } | null;
	jaime: number;
	commentaires: number;
	jaimeParMoi: boolean;
	// `moment` : à venir, en cours (3 h après le début) ou passé ; on ne répond plus dès le début.
	evenement: { debut: string; fin: string | null; lieu: string; convoques: Convoques; convoque: boolean; moment: 'avenir' | 'enCours' | 'passe'; reponse: ReponseEvenement | null; compte: Record<ReponseEvenement, number>; presents: { prenom: string; nom: string; couleur: string | null }[] } | null;
	// `resultats` et `votants` : null pour qui n'a pas voté, sauf qui suit la publication (droits.suivre) ; donnés à tous une fois le sondage fermé,
	// jamais avant l'ouverture. `votes` : les rangs choisis par la personne. `seul` : le rang de la réponse qui se prend seule (« Rien pour moi »).
	// `nominatif` : qui suit la publication voit qui a choisi quoi.
	sondage: { question: string; reponses: string[]; plusieurs: boolean; seul: number | null; nominatif: boolean; ouverture: string | null; cloture: string | null; etat: EtatSondage; resultats: number[] | null; votes: number[]; votants: number | null } | null;
	// `le` : quand l'acteur a pris connaissance, null s'il ne l'a pas encore fait. `faites` sur `attendues` : parmi les membres naturels du mur, sans l'auteur.
	priseDeConnaissance: { le: string | null; faites: number; attendues: number } | null;
	// Les 2 derniers, du plus ancien au plus récent.
	derniersCommentaires: CommentaireVue[];
	// `suivre` : voir le suivi (noms des réponses) et relancer : l'auteur, les modérateurs et, pour le planning, qui a le droit de le suivre.
	droits: { modifier: boolean; supprimer: boolean; epingler: boolean; fermer: boolean; suivre: boolean };
};

export type EtatSondage = 'avenir' | 'ouvert' | 'ferme';

// Comparaison à la minute. Sans dates (sondage publié avant les dates) : toujours ouvert.
export function etatSondage(ouverture: string | null, cloture: string | null, maintenant: string): EtatSondage {
	const m = maintenant.slice(0, 16);
	if (ouverture === null || cloture === null) return 'ouvert';
	if (m < ouverture) return 'avenir';
	return m >= cloture ? 'ferme' : 'ouvert';
}

function exigerSondage(sondage: DonneesPublication['sondage'], debutEvenement: string | undefined, maintenant: string) {
	if (!sondage) return { sondageQuestion: null, sondageReponses: null, sondageOuverture: null, sondageCloture: null, sondagePlusieurs: 0, sondageNominatif: 0 };
	const question = texte(sondage.question, 'Question', 200, true);
	const reponses = Array.isArray(sondage.reponses) ? sondage.reponses.map((r) => texte(r, 'Réponse', 100, true)) : [];
	if (reponses.length < 2 || reponses.length > 10) throw new DonneeInvalide('De 2 à 10 réponses');
	if (!sondage.ouverture || !sondage.cloture) throw new DonneeInvalide('Dates du sondage manquantes');
	exigerDateHeure(sondage.ouverture, 'Ouverture');
	exigerDateHeure(sondage.cloture, 'Clôture');
	const ouverture = sondage.ouverture.slice(0, 16);
	const cloture = sondage.cloture.slice(0, 16);
	if (cloture <= ouverture) throw new DonneeInvalide('Clôture avant l’ouverture');
	if (cloture <= maintenant.slice(0, 16)) throw new DonneeInvalide('Clôture déjà passée');
	if (cloture > `${ajouterJours(ouverture.slice(0, 10), 365)}${ouverture.slice(10)}`) throw new DonneeInvalide('Clôture dans plus d’un an');
	if (debutEvenement && cloture > debutEvenement.slice(0, 16)) throw new DonneeInvalide('Clôture après le début de l’événement');
	return { sondageQuestion: question, sondageReponses: JSON.stringify(reponses), sondageOuverture: ouverture, sondageCloture: cloture, sondagePlusieurs: sondage.plusieurs === true ? 1 : 0, sondageNominatif: sondage.nominatif === true ? 1 : 0 };
}

async function exigerEvenement(base: Base, mur: Mur, donnees: DonneesPublication, maintenant: string) {
	const ev = donnees.evenement;
	if (donnees.type !== 'evenement') {
		if (ev) throw new DonneeInvalide('Date et lieu réservés aux événements');
		return { debut: null, lieu: null, convoques: null };
	}
	if (!ev) throw new DonneeInvalide('Date et lieu de l’événement manquants');
	exigerDateHeure(ev.debut, 'Début');
	// Date et heure, à la minute : un événement qui commence maintenant peut encore être publié.
	if (ev.debut.slice(0, 16) < maintenant.slice(0, 16)) throw new DonneeInvalide('Événement passé');
	const lieu = texte(ev.lieu, 'Lieu', 200);
	// Dans un mur d'équipe, on convoque cette équipe.
	let convoques: Convoques;
	if (mur.type === 'equipe') convoques = [Number(mur.cle.slice('equipe:'.length))];
	else if (ev.convoques === 'tous') convoques = 'tous';
	else {
		convoques = Array.isArray(ev.convoques) ? [...new Set(ev.convoques)] : [];
		if (convoques.length === 0 || convoques.length > 30 || !convoques.every((id) => Number.isInteger(id) && id > 0)) throw new DonneeInvalide('Convoqués invalides');
		const connues = await base.select({ id: equipe.id }).from(equipe).where(inArray(equipe.id, convoques));
		if (connues.length !== convoques.length) throw new DonneeInvalide('Équipe inconnue');
	}
	return { debut: ev.debut, lieu, convoques: JSON.stringify(convoques) };
}

// Le comité au nom duquel on publie : dans Vie du centre, par son rapporteur en fonction, s'il n'est pas dissous. Absent : la personne seule.
function exigerComite(comiteId: unknown, cle: string, a: Appartenances, comites: ComiteLu[]): ComiteLu | null {
	if (comiteId === undefined || comiteId === null) return null;
	if (!Number.isInteger(comiteId) || (comiteId as number) <= 0) throw new DonneeInvalide('Comité inconnu');
	if (cle !== 'vie') throw new DonneeInvalide('Publication au nom d’un comité réservée à Vie du centre');
	const c = comites.find((x) => x.id === comiteId);
	if (!c || c.dissousLe !== null || !a.rapporteur.has(c.id)) throw refusMur(`comite:${comiteId}`, 'moderer', 'Seul le rapporteur du comité publie en son nom');
	return c;
}

// Les octets d'abord, dans la base des photos ; puis la publication et ses références, dans la base principale.
export async function publier(base: Base, basePhotos: BasePhotos, acteur: Acteur, cle: string, donnees: DonneesPublication, maintenant: string): Promise<number> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const { mur, appartenances, comites } = await accesMur(base, acteur, cle, aujourdhui, 'publier');
	const auNomDe = exigerComite(donnees.comiteId, cle, appartenances, comites);
	if (!(TYPES_PUBLICATION as readonly string[]).includes(donnees.type)) throw new DonneeInvalide('Type inconnu');
	const { texte: corps, compte } = await exigerTexteMentions(base, acteur, donnees.texte, 'Texte', 4000, cle, appartenances, aujourdhui);
	if (donnees.priseDeConnaissance) {
		if (donnees.type !== 'annonce') throw new DonneeInvalide('Prise de connaissance réservée aux annonces');
		if (!mur.peutModerer) throw refusMur(cle, 'moderer');
	}
	const photos = exigerPhotos(donnees.photos);
	const pdf = exigerPdf(donnees.pdf);
	const sondage = exigerSondage(donnees.sondage, donnees.type === 'evenement' ? donnees.evenement?.debut : undefined, maintenant);
	const evenement = await exigerEvenement(base, mur, donnees, maintenant);

	// Le @tous compté (droit MENTIONNER_TOUS) : sa trace part avec la publication.
	const tracee = compte && acteur.type === 'personne' ? acteur.id : null;
	const ecritures = [
		base
			.insert(publication)
			.values({ mur: cle, auteur: nomActeur(acteur), comiteId: auNomDe?.id ?? null, type: donnees.type, texte: corps, priseDeConnaissance: donnees.priseDeConnaissance ? 1 : 0, creeLe: maintenant, ...evenement, ...sondage })
			.returning({ id: publication.id }),
		// Juste après l'insertion, last_insert_rowid() est l'id de la publication. Jamais le texte au journal.
		ligneJournal(base, { acteur: nomActeur(acteur), action: 'publier', cibleType: 'publication', cibleId: sql`last_insert_rowid()`, details: { mur: cle, type: donnees.type, photos: photos.length, ...(pdf && { pdf: true }), ...(auNomDe && { comite: auNomDe.nom }) } }, maintenant),
		...(tracee !== null ? [traceTous(base, tracee, maintenant)] : [])
	] as const;
	// Le batch est une transaction : aucune autre écriture ne s'intercale, et AUTOINCREMENT donne le plus grand id à la publication qui vient d'être insérée.
	const derniere = sql`(select max(${publication.id}) from ${publication})`;
	// L'aperçu du PDF est écrit avec les photos, en dernier.
	const octets = pdf?.apercu ? [...photos, pdf.apercu] : photos;
	return avecPdf(basePhotos, pdf, maintenant, (pdfId) =>
		avecPhotos(basePhotos, octets, maintenant, async (ids) => {
			const references = [
				...(photos.length === 0 ? [] : [base.insert(photoPublication).values(photos.map((p, ordre) => ({ publicationId: derniere, ordre, type: p.type, photoId: ids[ordre]! })))]),
				...(pdf === null || pdfId === null ? [] : [base.insert(pdfPublication).values({ publicationId: derniere, pdfId, apercuId: pdf.apercu ? ids[photos.length]! : null, nom: pdf.nom, pages: pdf.pages, taille: pdf.donnees.length })])
			];
			const [lignes] = await avecLimiteTous(base, tracee, maintenant, base.batch([...ecritures, ...references]));
			return lignes[0]!.id;
		})
	);
}

// « fermer » : fermer les commentaires s'ils sont ouverts (auteur ou modérateur), les rouvrir sinon (modérateur seulement).
// `droits` : ceux de l'acteur, lus seulement pour une publication du planning (voir suitLePlanning).
export function droitsSur(acteur: Acteur, mur: Mur, p: { auteur: string; commentairesFermes: number; convoques: string | null }, droits: DroitAccorde[] = []): PublicationVue['droits'] {
	const moi = p.auteur === nomActeur(acteur);
	const supprimer = moi || mur.peutModerer;
	return { modifier: moi && mur.peutPublier, supprimer, epingler: mur.peutModerer, fermer: mur.peutModerer || (moi && p.commentairesFermes === 0), suivre: supprimer || suitLePlanning(droits, p) };
}

// Le droit de suivre les activités du planning : tenu sur le centre, toutes ses publications ; sur une équipe, celles qui la convoquent.
export function suitLePlanning(droits: DroitAccorde[], p: { auteur: string; convoques: string | null }): boolean {
	if (p.auteur !== 'planning') return false;
	const equipes = equipesConvoquees(JSON.parse(p.convoques ?? '"tous"') as Convocation);
	return droits.some((d) => d.droit === 'SUIVRE_PLANNING' && (d.perimetre.type === 'centre' || (d.perimetre.type === 'equipe' && (equipes === 'tous' || equipes.includes(d.perimetre.id)))));
}

// Les droits de l'acteur, s'il y a une publication du planning : déjà lus par l'en-tête de la page, ils ne coûtent pas de requête.
const droitsPourLePlanning = (base: Base, acteur: Acteur, lignes: { auteur: string }[], aujourdhui: string) => (lignes.some((p) => p.auteur === 'planning') ? droitsDe(base, acteur, aujourdhui) : Promise.resolve([]));

// La publication, son mur (que l'acteur doit pouvoir lire, celui de la publication et non un autre) et les droits de l'acteur dessus.
export async function cible(base: Base, acteur: Acteur, id: number, aujourdhui: string) {
	const [ligne] = await base.select().from(publication).where(eq(publication.id, id));
	if (!ligne) throw new DonneeInvalide('Publication inconnue');
	const { mur, appartenances, comites } = await accesMur(base, acteur, ligne.mur, aujourdhui, 'lire');
	return { ligne, mur, appartenances, comites, cle: ligne.mur, droits: droitsSur(acteur, mur, ligne, await droitsPourLePlanning(base, acteur, [ligne], aujourdhui)) };
}

// Le texte d'une publication, si l'acteur peut lire son mur (« Répondre en privé »), ses mentions écrites « @Julie Martin ». Deux requêtes.
export async function textePublication(base: Base, acteur: Acteur, id: number, aujourdhui: string): Promise<string> {
	exigerDate(aujourdhui);
	return texteSimple((await cible(base, acteur, id, aujourdhui)).ligne.texte);
}

const journalPublication = (base: Base, acteur: Acteur, action: string, id: number, maintenant: string, details?: object) =>
	ligneJournal(base, { acteur: nomActeur(acteur), action, cibleType: 'publication', cibleId: id, details }, maintenant);

// Une mention ajoutée prévient seulement qui ne l'a pas encore été (notifierModification).
export async function modifierPublication(base: Base, acteur: Acteur, id: number, champs: { texte: string }, maintenant: string): Promise<void> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const { ligne, cle, droits, appartenances } = await cible(base, acteur, id, aujourdhui);
	if (!droits.modifier) throw refusMur(cle, 'publier');
	const { texte: corps, compte } = await exigerTexteMentions(base, acteur, champs.texte, 'Texte', 4000, cle, appartenances, aujourdhui, ligne.texte);
	const tracee = compte && acteur.type === 'personne' ? acteur.id : null;
	await avecLimiteTous(
		base,
		tracee,
		maintenant,
		base.batch([
			base.update(publication).set({ texte: corps, modifieeLe: maintenant }).where(eq(publication.id, id)),
			journalPublication(base, acteur, 'modifier_publication', id, maintenant),
			...(tracee !== null ? [traceTous(base, tracee, maintenant)] : [])
		])
	);
}

const apercus = (pdfs: { apercuId: number | null }[]) => pdfs.map((p) => p.apercuId).filter((id) => id !== null);

// Photos, PDF, commentaires, j'aime, réponses et votes partent avec la publication (suppression en cascade) ; puis les octets des photos et du PDF, dans leur base.
export async function supprimerPublication(base: Base, basePhotos: BasePhotos, acteur: Acteur, id: number, maintenant: string): Promise<void> {
	const { cle, droits } = await cible(base, acteur, id, exigerDateHeure(maintenant, 'Date'));
	if (!droits.supprimer) throw refusMur(cle, 'moderer');
	const [photos, pdfs] = await base.batch([
		base.select({ photoId: photoPublication.photoId }).from(photoPublication).where(eq(photoPublication.publicationId, id)),
		base.select({ pdfId: pdfPublication.pdfId, apercuId: pdfPublication.apercuId }).from(pdfPublication).where(eq(pdfPublication.publicationId, id)),
		base.delete(publication).where(eq(publication.id, id)),
		journalPublication(base, acteur, 'supprimer_publication', id, maintenant, { mur: cle })
	]);
	await effacerPhotos(basePhotos, [...photos.map((p) => p.photoId), ...apercus(pdfs)], pdfs.map((p) => p.pdfId));
}

// Conservation (tâche de nuit) : efface les publications créées avant `avant` (AAAA-MM-JJ), sauf épinglées ou événement daté
// après la limite (il part quand sa date la passe). Commentaires, j'aime, réponses, votes, prises de connaissance, photos et notifications partent avec (suppression en
// cascade ; une manœuvre du planning garde sa ligne, sans publication) ; puis les octets des photos, dans leur base. Le journal
// reste. Par lots de 100 (deux requêtes chacun), 5 au plus par nuit : le reste part la nuit suivante. Rend le nombre effacé.
const LOT_CONSERVATION = 100;
const LOTS_PAR_NUIT = 5;
export async function effacerVieillesPublications(base: Base, basePhotos: BasePhotos, avant: string): Promise<number> {
	exigerDate(avant);
	const lot = base
		.select({ id: publication.id })
		.from(publication)
		.where(and(lt(publication.creeLe, avant), eq(publication.epinglee, 0), or(isNull(publication.debut), lt(publication.debut, avant))))
		.orderBy(asc(publication.id))
		.limit(LOT_CONSERVATION);
	let effacees = 0;
	for (let i = 0; i < LOTS_PAR_NUIT; i++) {
		const [photos, pdfs, parties] = await base.batch([
			base.select({ id: photoPublication.photoId }).from(photoPublication).where(inArray(photoPublication.publicationId, lot)),
			base.select({ pdfId: pdfPublication.pdfId, apercuId: pdfPublication.apercuId }).from(pdfPublication).where(inArray(pdfPublication.publicationId, lot)),
			base.delete(publication).where(inArray(publication.id, lot)).returning({ id: publication.id })
		]);
		await effacerPhotos(basePhotos, [...photos.map((p) => p.id), ...apercus(pdfs)], pdfs.map((p) => p.pdfId));
		effacees += parties.length;
		if (parties.length < LOT_CONSERVATION) break;
	}
	return effacees;
}

export async function epingler(base: Base, acteur: Acteur, id: number, oui: boolean, maintenant: string): Promise<void> {
	const { ligne, cle, droits } = await cible(base, acteur, id, exigerDateHeure(maintenant, 'Date'));
	if (!droits.epingler) throw refusMur(cle, 'moderer');
	// Au-delà de dix, une épinglée ne serait plus affichée : on refuse plutôt que de la cacher.
	if (oui && ligne.epinglee === 0) {
		const [{ n }] = (await base.select({ n: count() }).from(publication).where(and(eq(publication.mur, cle), eq(publication.epinglee, 1)))) as [{ n: number }];
		if (n >= EPINGLEES_MAX) throw new DonneeInvalide('Dix publications sont déjà épinglées. Désépinglez-en une d’abord');
	}
	await base.batch([base.update(publication).set({ epinglee: oui ? 1 : 0 }).where(eq(publication.id, id)), journalPublication(base, acteur, oui ? 'epingler' : 'desepingler', id, maintenant)]);
}

export async function fermerCommentaires(base: Base, acteur: Acteur, id: number, oui: boolean, maintenant: string): Promise<void> {
	const { cle, droits } = await cible(base, acteur, id, exigerDateHeure(maintenant, 'Date'));
	// Rouvrir est réservé aux modérateurs : l'auteur ne passe pas outre leur décision.
	if (!droits.fermer || (!oui && !droits.epingler)) throw refusMur(cle, 'moderer');
	await base.batch([
		base.update(publication).set({ commentairesFermes: oui ? 1 : 0 }).where(eq(publication.id, id)),
		journalPublication(base, acteur, oui ? 'fermer_commentaires' : 'ouvrir_commentaires', id, maintenant)
	]);
}

// Trois requêtes : les droits, les publications, puis tout le reste d'un bloc (comptes, gestes de l'acteur, photos, auteurs, visite).
export async function lireMur(
	base: Base,
	acteur: Acteur,
	cle: string,
	page: { avant?: number; nombre?: number },
	maintenant: string
): Promise<{ mur: Mur; sienne: boolean; audience: number; epinglees: PublicationVue[]; publications: PublicationVue[]; suite: number | null }> {
	const aujourdhui = exigerDateHeure(maintenant, 'Date');
	const { avant, nombre = 20 } = page;
	if (avant !== undefined && !(Number.isInteger(avant) && avant > 0)) throw new DonneeInvalide('Page invalide');
	const taille = Number.isInteger(nombre) ? Math.min(Math.max(nombre, 1), PAGE_MAX) : 20;
	const { mur, appartenances, comites } = await accesMur(base, acteur, cle, aujourdhui, 'lire');

	const [epinglees, suivantes] = await base.batch([
		base.select().from(publication).where(and(eq(publication.mur, cle), eq(publication.epinglee, 1)))
			.orderBy(desc(publication.id))
			.limit(EPINGLEES_MAX),
		base
			.select()
			.from(publication)
			.where(and(eq(publication.mur, cle), eq(publication.epinglee, 0), avant === undefined ? undefined : lt(publication.id, avant)))
			.orderBy(desc(publication.id))
			.limit(taille + 1)
	]);
	// Les épinglées ne sont qu'en première page.
	const enTete = avant === undefined ? epinglees : [];
	const publications = suivantes.slice(0, taille);
	const lignes = [...enTete, ...publications];
	const { vues, audience } = await vuesDe(base, acteur, mur, appartenances, comites, lignes, { maintenant, visite: true });
	const vue = (p: (typeof lignes)[number]) => vues.find((v) => v.id === p.id)!;
	// Un mur d'équipe est « le sien » pour un membre de l'équipe ou son chef de garde, pas pour le chef de centre qui les lit tous.
	const equipeId = mur.type === 'equipe' ? Number(cle.slice('equipe:'.length)) : null;
	const sienne = equipeId !== null && (appartenances.membreEquipe.has(equipeId) || appartenances.chefEquipe.has(equipeId));
	return { mur, sienne, audience, epinglees: enTete.map(vue), publications: publications.map(vue), suite: suivantes.length > taille ? publications.at(-1)!.id : null };
}

// Une publication seule, avec tous ses commentaires (la visite du mur n'est pas marquée). Trois requêtes.
export async function lirePublication(base: Base, acteur: Acteur, id: number, maintenant: string): Promise<{ mur: Mur; publication: PublicationVue; commentaires: CommentaireVue[] }> {
	const { ligne, mur, appartenances, comites } = await cible(base, acteur, id, exigerDateHeure(maintenant, 'Date'));
	const tous: CommentaireVue[] = [];
	const {
		vues: [vue]
	} = await vuesDe(base, acteur, mur, appartenances, comites, [ligne], { maintenant, tous, lue: id });
	return { mur, publication: vue!, commentaires: tous };
}

export const auteurVu = (auteur: string, fiche: { prenom: string | null; nom: string | null } | undefined) =>
	auteur === 'planning' ? { prenom: 'Planning', nom: '', appli: true as const } : auteur.startsWith('super:') ? { prenom: 'Super', nom: 'administrateur' } : !fiche?.nom ? { prenom: '', nom: 'Personne inconnue' } : { prenom: fiche.prenom ?? '', nom: fiche.nom };

const modifieePar = (c: { quand: string; acteur: string; prenom: string | null; nom: string | null } | undefined) =>
	c === undefined ? null : { nom: c.acteur.startsWith('super:') ? 'Super administrateur' : c.nom === null ? 'Ancien agent' : `${c.prenom ?? ''} ${c.nom}`.trim(), le: c.quand };

// Couleur de l'équipe en cours et premier rôle tenu, pour un agent qui a accès ; rien sinon (parti, super administrateur).
function visage([agents, affectations, tenues]: AgentsLus, equipes: { id: number; couleur: string }[], personneId: number | null) {
	if (personneId === null || !agents.some((a) => a.id === personneId)) return { couleur: null, role: null };
	const affectation = affectations.find((x) => x.personneId === personneId);
	return { couleur: equipes.find((e) => e.id === affectation?.equipeId)?.couleur ?? null, role: roleDe(tenues, personneId) };
}

const PRESENTS_MAX = 3;

const pdfVu = (x: { nom: string; pages: number | null; taille: number; apercuId: number | null } | undefined) => (x ? { nom: x.nom, pages: x.pages, taille: x.taille, apercu: x.apercuId !== null } : null);

// « Répondre en privé » : la règle de peutEcrireA (messagerie.ts), refaite ici sur ce qui est déjà lu, sans requête de plus.
// Deux agents se joignent toujours ; une personne d'un profil extérieur, le chef, l'adjoint et qui partage un de ses comités en écriture.
// L'envoi reste contrôlé par la règle SQL.
function joignables(a: Appartenances | undefined, b: Appartenances | undefined): boolean {
	if (!a || !b) return false;
	if (a.ouverts === null && b.ouverts === null) return true;
	const lie = (ext: Appartenances, autre: Appartenances) =>
		ext.ouverts !== null &&
		((autre.ouverts === null && autre.tous) ||
			[...ext.ouverts].some(([cle, niveau]) => niveau === 'ecriture' && cle.startsWith('comite:') && (autre.ouverts === null ? autre.membreComite.has(Number(cle.slice('comite:'.length))) : autre.ouverts.get(cle) === 'ecriture')));
	return lie(a, b) || lie(b, a);
}

const idPersonne = (auteur: string) => {
	const id = /^personne:(\d+)$/.exec(auteur)?.[1];
	return id === undefined ? null : Number(id);
};

// Tout ce qui accompagne des publications, en une requête : comptes, gestes de l'acteur, photos, auteurs, derniers commentaires,
// membres naturels du mur (audience, prises de connaissance attendues) et visages (couleur, rôle).
// `visite` : marque la visite du mur (et ses publications lues) ; `tous` : reçoit tous les commentaires (d'une seule publication) au lieu des 2 derniers ;
// `lue` : la publication ouverte, marquée lue avec ses commentaires.
async function vuesDe(
	base: Base,
	acteur: Acteur,
	mur: Mur,
	appartenances: Appartenances,
	comites: ComiteLu[],
	lignes: (typeof publication.$inferSelect)[],
	options: { maintenant: string; visite?: boolean; tous?: CommentaireVue[]; lue?: number }
): Promise<{ vues: PublicationVue[]; audience: number }> {
	const cle = mur.cle;
	const ids = lignes.map((p) => p.id);
	const idsAuteurs = [...new Set(lignes.map((p) => idPersonne(p.auteur)).filter((x) => x !== null))];

	// Le super administrateur n'a pas de fiche : 0 ne désigne personne.
	const moi = acteur.type === 'personne' ? acteur.id : 0;
	const aujourdhui = options.maintenant.slice(0, 10);
	const lectures = [
		...lecturesAgents(base, aujourdhui, true),
		base.select({ id: equipe.id, couleur: equipe.couleur }).from(equipe),
		base
			.select({ publicationId: jaime.publicationId, n: count(), deMoi: sql<number>`max(${jaime.personneId} = ${moi})` })
			.from(jaime)
			.where(inArray(jaime.publicationId, ids))
			.groupBy(jaime.publicationId),
		base.select({ publicationId: commentaire.publicationId, n: count() }).from(commentaire).where(inArray(commentaire.publicationId, ids)).groupBy(commentaire.publicationId),
		base
			.select({ publicationId: reponseEvenement.publicationId, reponse: reponseEvenement.reponse, n: count(), deMoi: sql<number>`max(${reponseEvenement.personneId} = ${moi})` })
			.from(reponseEvenement)
			.where(inArray(reponseEvenement.publicationId, ids))
			.groupBy(reponseEvenement.publicationId, reponseEvenement.reponse),
		base
			.select({
				publicationId: voteSondage.publicationId,
				reponse: voteSondage.reponse,
				n: count(),
				deMoi: sql<number>`max(${voteSondage.personneId} = ${moi})`,
				// Les personnes qui ont voté, une fois chacune, même à plusieurs réponses.
				votants: sql<number>`(select count(distinct v.personne_id) from vote_sondage v where v.publication_id = ${voteSondage.publicationId})`
			})
			.from(voteSondage)
			.where(inArray(voteSondage.publicationId, ids))
			.groupBy(voteSondage.publicationId, voteSondage.reponse),
		base.select({ publicationId: priseConnaissance.publicationId, personneId: priseConnaissance.personneId, le: priseConnaissance.le }).from(priseConnaissance).where(inArray(priseConnaissance.publicationId, ids)),
		// Les 3 premiers présents de chaque événement, dans l'ordre des réponses.
		base
			.select({ publicationId: reponseEvenement.publicationId, personneId: reponseEvenement.personneId, prenom: personne.prenom, nom: personne.nom })
			.from(reponseEvenement)
			.innerJoin(personne, eq(personne.id, reponseEvenement.personneId))
			.where(
				and(
					inArray(reponseEvenement.publicationId, ids),
					sql`${reponseEvenement}.rowid in (select r.rowid from ${reponseEvenement} r where r.publication_id = ${reponseEvenement.publicationId} and r.reponse = 'present' order by r.rowid limit ${PRESENTS_MAX})`
				)
			)
			.orderBy(sql`${reponseEvenement}.rowid`),
		// Les identifiants seulement : les octets sont servis un par un, par photo(). Celles de la publication et de ses commentaires.
		base.select({ id: photoPublication.id, publicationId: photoPublication.publicationId, commentaireId: photoPublication.commentaireId }).from(photoPublication).where(inArray(photoPublication.publicationId, ids)).orderBy(photoPublication.ordre),
		base.select({ publicationId: pdfPublication.publicationId, nom: pdfPublication.nom, pages: pdfPublication.pages, taille: pdfPublication.taille, apercuId: pdfPublication.apercuId }).from(pdfPublication).where(inArray(pdfPublication.publicationId, ids)),
		base
			.select({ id: personne.id, prenom: personne.prenom, nom: personne.nom, messagerie: sql<number>`${aLaMessagerie(personne.id, aujourdhui)}` })
			.from(personne)
			.where(inArray(personne.id, idsAuteurs)),
		base
			.select({ id: commentaire.id, publicationId: commentaire.publicationId, auteur: commentaire.auteur, texte: commentaire.texte, creeLe: commentaire.creeLe, prenom: personne.prenom, nom: personne.nom })
			.from(commentaire)
			.leftJoin(personne, sql`${commentaire.auteur} = 'personne:' || ${personne.id}`)
			.where(
				and(
					inArray(commentaire.publicationId, ids),
					options.tous ? undefined : sql`${commentaire.id} in (select d.id from ${commentaire} d where d.publication_id = ${commentaire.publicationId} order by d.id desc limit 2)`
				)
			)
			.orderBy(asc(commentaire.id)),
		// Qui a changé en dernier ce que l'appli a publié : le journal des manœuvres modifiées ou annulées.
		base
			.select({ publicationId: manoeuvre.publicationId, quand: journal.quand, acteur: journal.acteur, prenom: personne.prenom, nom: personne.nom })
			.from(manoeuvre)
			.innerJoin(journal, and(eq(journal.cibleType, 'planning'), eq(journal.cibleId, manoeuvre.id), inArray(journal.action, ['modifier_manoeuvre', 'annuler_manoeuvre'])))
			.leftJoin(personne, sql`${journal.acteur} = 'personne:' || ${personne.id}`)
			.where(inArray(manoeuvre.publicationId, lignes.filter((p) => p.auteur === 'planning').map((p) => p.id)))
			.orderBy(desc(journal.id))
	] as const;
	const { maintenant } = options;
	const ecritures =
		acteur.type !== 'personne'
			? []
			: options.visite
				? [
						base
							.insert(visiteMur)
							.values({ personneId: moi, mur: cle, vueLe: maintenant })
							.onConflictDoUpdate({ target: [visiteMur.personneId, visiteMur.mur], set: { vueLe: maintenant } }),
						marquerLuesDuMur(base, moi, cle, maintenant)
					]
				: options.lue !== undefined
					? [marquerLueLaPublication(base, moi, options.lue, maintenant)]
					: [];
	// Les droits avant le batch : ses écritures (la visite) vident le cache des droits.
	const lesDroits = droitsPourLePlanning(base, acteur, lignes, aujourdhui);
	const [[agents, affectations, tenues, equipes, jaimes, commentaires, reponses, votes, prises, presents, photos, pdfs, auteurs, derniers, changements], droitsActeur] = await Promise.all([base.batch([...lectures, ...ecritures]), lesDroits]);
	const lus: AgentsLus = [agents, affectations, tenues];
	const parAgent = agentsDuJour(lus, aujourdhui);
	const membres = membresDe(parAgent, cle);
	const lui = parAgent.find((x) => x.id === moi)?.a;
	const vusCommentaires = derniers.map((c) => ({ ...commentaireVu(acteur, mur, c, photos), publicationId: c.publicationId }));
	options.tous?.push(...vusCommentaires.map(({ publicationId: _, ...c }) => c));

	// L'auteur n'a pas à prendre connaissance de sa propre annonce (comme dans suiviPublication).
	const priseVue = (p: (typeof lignes)[number]) => {
		const siennes = prises.filter((x) => x.publicationId === p.id);
		const attendus = membres.filter((m) => `personne:${m.id}` !== p.auteur);
		return {
			le: siennes.find((x) => x.personneId === moi)?.le ?? null,
			faites: attendus.filter((m) => siennes.some((x) => x.personneId === m.id)).length,
			attendues: attendus.length
		};
	};
	const vue = (p: (typeof lignes)[number]): PublicationVue => {
		const j = jaimes.find((x) => x.publicationId === p.id);
		const sesReponses = reponses.filter((r) => r.publicationId === p.id);
		const sesVotes = votes.filter((v) => v.publicationId === p.id);
		const choix: string[] = p.sondageReponses ? JSON.parse(p.sondageReponses) : [];
		const convocation: Convocation = JSON.parse(p.convoques ?? '"tous"');
		const convoques = equipesConvoquees(convocation);
		const droits = droitsSur(acteur, mur, p, droitsActeur);
		const mesVotes = sesVotes.filter((v) => v.deMoi === 1).map((v) => v.reponse).sort((a, b) => a - b);
		const etat = etatSondage(p.sondageOuverture, p.sondageCloture, maintenant);
		const fiche = auteurs.find((a) => `personne:${a.id}` === p.auteur);
		const auNomDe = comites.find((c) => c.id === p.comiteId);
		return {
			id: p.id,
			cle: p.mur as CleMur,
			auteur: { ...auteurVu(p.auteur, fiche), ...visage(lus, equipes, idPersonne(p.auteur)), ecrireA: fiche?.messagerie === 1 && fiche.id !== moi && joignables(lui, parAgent.find((x) => x.id === fiche.id)?.a) ? fiche.id : null },
			comite: auNomDe ? { nom: auNomDe.nom, icone: iconeDuComite(auNomDe) } : null,
			type: p.type,
			texte: p.texte,
			creeLe: p.creeLe,
			modifieeLe: p.modifieeLe,
			modifieePar: modifieePar(changements.find((c) => c.publicationId === p.id)),
			epinglee: p.epinglee === 1,
			commentairesFermes: p.commentairesFermes === 1,
			annulee: p.annuleeLe !== null,
			photos: photos.filter((ph) => ph.publicationId === p.id && ph.commentaireId === null).map((ph) => ph.id),
			pdf: pdfVu(pdfs.find((x) => x.publicationId === p.id)),
			jaime: j?.n ?? 0,
			commentaires: commentaires.find((c) => c.publicationId === p.id)?.n ?? 0,
			jaimeParMoi: j?.deMoi === 1,
			evenement:
				p.debut === null
					? null
					: {
							debut: p.debut,
							fin: p.fin,
							lieu: p.lieu ?? '',
							convoques,
							convoque: estConvoque(appartenances, cle, convocation, moi, p.auteur),
							moment: momentEvenement(p.debut, maintenant, p.fin),
							reponse: sesReponses.find((r) => r.deMoi === 1)?.reponse ?? null,
							compte: Object.fromEntries(REPONSES_EVENEMENT.map((r) => [r, sesReponses.find((x) => x.reponse === r)?.n ?? 0])) as Record<ReponseEvenement, number>,
							presents: presents
								.filter((x) => x.publicationId === p.id)
								.map((x) => ({ prenom: x.prenom, nom: x.nom, couleur: visage(lus, equipes, x.personneId).couleur }))
						},
			sondage:
				p.sondageQuestion === null
					? null
					: {
							question: p.sondageQuestion,
							reponses: choix,
							plusieurs: p.sondagePlusieurs === 1,
							seul: p.sondageSeul,
							nominatif: p.sondageNominatif === 1,
							ouverture: p.sondageOuverture,
							cloture: p.sondageCloture,
							etat,
							...(etat !== 'avenir' && (etat === 'ferme' || mesVotes.length > 0 || droits.suivre)
								? { resultats: choix.map((_, i) => sesVotes.find((v) => v.reponse === i)?.n ?? 0), votants: sesVotes[0]?.votants ?? 0 }
								: { resultats: null, votants: null }),
							votes: mesVotes
						},
			priseDeConnaissance: p.priseDeConnaissance === 1 ? priseVue(p) : null,
			derniersCommentaires: vusCommentaires
				.filter((c) => c.publicationId === p.id)
				.slice(-2)
				.map(({ publicationId: _, ...c }) => c),
			droits
		};
	};
	return { vues: lignes.map(vue), audience: membres.length };
}

// Un commentaire tel que l'acteur le voit : supprimable par son auteur ou un modérateur du mur ; ses photos parmi celles lues.
export function commentaireVu(acteur: Acteur, mur: Mur, c: { id: number; auteur: string; texte: string; creeLe: string; prenom: string | null; nom: string | null }, photos: { id: number; commentaireId: number | null }[] = []): CommentaireVue {
	return { id: c.id, auteur: auteurVu(c.auteur, c), texte: c.texte, creeLe: c.creeLe, supprimable: c.auteur === nomActeur(acteur) || mur.peutModerer, photos: photos.filter((p) => p.commentaireId === c.id).map((p) => p.id) };
}

// Une photo, à qui peut lire son mur : l'accès se vérifie dans la base principale, les octets se lisent dans la base des photos.
export async function photo(base: Base, basePhotos: BasePhotos, acteur: Acteur, idPhoto: number, aujourdhui: string): Promise<{ type: string; donnees: Uint8Array }> {
	exigerDate(aujourdhui);
	const [ligne] = await base
		.select({ mur: publication.mur, photoId: photoPublication.photoId })
		.from(photoPublication)
		.innerJoin(publication, eq(publication.id, photoPublication.publicationId))
		.where(eq(photoPublication.id, idPhoto));
	if (!ligne) throw new DonneeInvalide('Photo inconnue');
	await exigerMur(base, acteur, ligne.mur, aujourdhui, 'lire');
	return lireOctets(basePhotos, ligne.photoId);
}

// Le PDF d'une publication (son id), à qui peut lire son mur : l'accès se vérifie dans la base principale, les octets se lisent dans la base des photos.
async function referencePdf(base: Base, acteur: Acteur, idPublication: number, aujourdhui: string) {
	exigerDate(aujourdhui);
	const [ligne] = await base
		.select({ mur: publication.mur, pdf: { pdfId: pdfPublication.pdfId, apercuId: pdfPublication.apercuId, nom: pdfPublication.nom } })
		.from(publication)
		.leftJoin(pdfPublication, eq(pdfPublication.publicationId, publication.id))
		.where(eq(publication.id, idPublication));
	if (!ligne) throw new DonneeInvalide('Publication inconnue');
	await exigerMur(base, acteur, ligne.mur, aujourdhui, 'lire');
	if (!ligne.pdf) throw new DonneeInvalide('PDF inconnu');
	return ligne.pdf;
}

export async function pdfDePublication(base: Base, basePhotos: BasePhotos, acteur: Acteur, idPublication: number, aujourdhui: string): Promise<{ nom: string; donnees: Uint8Array }> {
	const { pdfId, nom } = await referencePdf(base, acteur, idPublication, aujourdhui);
	const [ligne] = await basePhotos.select(fichierLu(octetsPdf)).from(octetsPdf).where(eq(octetsPdf.id, pdfId));
	if (!ligne) throw new DonneeInvalide('PDF inconnu');
	return { nom, donnees: octetsDe(ligne) };
}

// La page 1 du PDF en photo ; absente si le navigateur n'a pas pu la faire.
export async function apercuPdf(base: Base, basePhotos: BasePhotos, acteur: Acteur, idPublication: number, aujourdhui: string): Promise<Photo> {
	const { apercuId } = await referencePdf(base, acteur, idPublication, aujourdhui);
	if (apercuId === null) throw new DonneeInvalide('PDF inconnu');
	return lireOctets(basePhotos, apercuId);
}

// Une base D1 gratuite tient 500 Mo : alerte à 80 %, pour choisir à temps entre l'offre payante et un stockage R2 (décision 0010).
// Prudent : 500 millions d'octets, un peu moins que 500 × 1024 × 1024.
const LIMITE_PHOTOS = 500 * 1000 * 1000;
const SEUIL_ALERTE = 0.8;

export type RemplissagePhotos = { octets: number; limite: number; alerte: boolean };

// La place prise par les photos et les PDF, en une requête (`taille` : la place en base, texte base64 compris).
export async function remplissagePhotos(basePhotos: BasePhotos): Promise<RemplissagePhotos> {
	const [ligne] = await basePhotos.select({ octets: sql<number>`coalesce(sum(${octetsPhoto.taille}), 0) + (select coalesce(sum(${octetsPdf.taille}), 0) from ${octetsPdf})` }).from(octetsPhoto);
	const octets = Number(ligne?.octets ?? 0);
	return { octets, limite: LIMITE_PHOTOS, alerte: octets >= SEUIL_ALERTE * LIMITE_PHOTOS };
}
