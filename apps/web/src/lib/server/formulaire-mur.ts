import { error, fail, redirect } from '@sveltejs/kit';
import { DEJA_PREVENU, DonneeInvalide, encoderMentions, MENTIONS_MAX, RefusDroit, TAILLE_PDF_MAX, TAILLE_PHOTO_MAX, TOUS_REFUSE, type Acteur, type DonneesPublication, type IdMention } from '@gyro-caserne/socle';

// 4 photos de 200 Ko et 0,1 Mo pour le texte et les autres champs.
const ENVOI_MAX = 4 * TAILLE_PHOTO_MAX + 100 * 1024;
// « Publier » : en plus, un PDF de 2 Mo et l'aperçu de sa page 1.
export const ENVOI_PUBLIER_MAX = ENVOI_MAX + TAILLE_PDF_MAX + TAILLE_PHOTO_MAX;

export function exigerActeur(locals: App.Locals): Acteur {
	if (!locals.acteur) redirect(303, '/connexion');
	return locals.acteur;
}

// Refus du socle en lecture : mur inconnu (404), non accessible (403), page invalide (400).
export function erreurLecture(erreur: unknown): never {
	if (erreur instanceof RefusDroit) error(403, 'Vous n’avez pas accès à ce mur');
	if (erreur instanceof DonneeInvalide) error(erreur.message === 'Page invalide' ? 400 : 404, erreur.message);
	throw erreur;
}

// Saisie à réafficher après un refus (les photos ne reviennent pas : il faut les choisir à nouveau).
export type Valeurs = { mur?: string; auNomDe?: string; type?: string; texte?: string; priseDeConnaissance?: boolean; debut?: string; lieu?: string; equipes?: string[]; question?: string; reponses?: string[]; ouverture?: string; cloture?: string };
// `id` : ce qui vient d'être créé (publication, commentaire), pour y mettre le focus.
export type Reponse = { cible: string; succes?: string; id?: number; message?: string; erreurs?: Record<string, string>; valeurs?: Valeurs };

const texte = (f: FormData, cle: string) => {
	const v = f.get(cle);
	return typeof v === 'string' ? v : '';
};

// Le texte saisi (« @Julie Martin ») et les mentions choisies dans les suggestions (champ « mentions », en JSON) : le texte à
// enregistrer, mentions par identifiant. Un champ illisible est ignoré ; le socle vérifie chaque mention.
export function texteMentionne(f: FormData, cle = 'texte'): string {
	const saisi = texte(f, cle);
	let lues: unknown;
	try {
		lues = JSON.parse(texte(f, 'mentions') || '[]');
	} catch {
		return saisi;
	}
	if (!Array.isArray(lues)) return saisi;
	const choisies = lues
		.filter((m): m is { id: IdMention; nom: string } => m !== null && typeof m === 'object' && (m.id === 'tous' || (Number.isInteger(m.id) && m.id > 0)) && typeof m.nom === 'string' && m.nom.length <= 80)
		.slice(0, MENTIONS_MAX + 1);
	return encoderMentions(saisi, choisies);
}

// Avant toute lecture du corps : un envoi sans longueur annoncée ou trop lourd est refusé, pour ne pas saturer la mémoire du serveur.
export function envoiTropLourd(request: Request, max = ENVOI_MAX): boolean {
	const longueur = Number(request.headers.get('content-length') ?? NaN);
	return !Number.isFinite(longueur) || longueur > max;
}

// Envoi fait avec JavaScript : SvelteKit ajoute cet en-tête, et les photos ont été réduites dans le navigateur.
export const avecJavaScript = (request: Request) => request.headers.get('x-sveltekit-action') === 'true';

// Lit le formulaire « Publier » (corps déjà limité par envoiTropLourd). Une photo de plus de 200 Ko (envoyée sans JavaScript,
// donc sans réduction) est refusée avant d'être copiée pour le socle. `js` : le conseil « sans JavaScript » n'est pas donné.
export async function lirePublication(f: FormData, js = false): Promise<{ donnees?: DonneesPublication; valeurs: Valeurs; erreurs?: Record<string, string> }> {
	const valeurs: Valeurs = {
		mur: texte(f, 'mur'),
		auNomDe: texte(f, 'auNomDe'),
		type: texte(f, 'type'),
		texte: texte(f, 'texte'),
		priseDeConnaissance: f.get('priseDeConnaissance') === 'oui',
		debut: texte(f, 'debut'),
		lieu: texte(f, 'lieu'),
		equipes: f.getAll('equipe').filter((v) => typeof v === 'string'),
		question: texte(f, 'question'),
		reponses: f.getAll('reponse').filter((v) => typeof v === 'string'),
		ouverture: texte(f, 'ouverture'),
		cloture: texte(f, 'cloture')
	};
	const envoyes = f.getAll('photos').filter((v): v is File => typeof v !== 'string' && v.size > 0);
	// Sans JavaScript, le PDF arrive avec les photos ; avec, à part (champ « pdf »), avec l'aperçu et le nombre de pages lus par le navigateur.
	const pdfs = [...f.getAll('pdf').filter((v): v is File => typeof v !== 'string' && v.size > 0), ...envoyes.filter(estPdf)];
	const fichiers = envoyes.filter((p) => !estPdf(p));
	const refus = fichiers.some(estWord) ? 'Enregistrez-le d’abord en PDF.' : pdfs.length > 1 ? 'Un seul PDF par publication.' : pdfs.some((p) => p.size > TAILLE_PDF_MAX) ? 'Ce PDF dépasse 2 Mo.' : null;
	if (refus) return { valeurs, erreurs: { photos: refus } };
	if (fichiers.some((p) => p.size > TAILLE_PHOTO_MAX))
		return { valeurs, erreurs: { photos: `Photo trop lourde, 200 Ko au plus.${js ? '' : ' Sans JavaScript, les photos ne sont pas réduites. Réduisez-les avant de les envoyer.'}` } };

	// Le socle refuse un type inconnu.
	const type = valeurs.type as DonneesPublication['type'];
	const reponses = valeurs.reponses!.map((r) => r.trim()).filter(Boolean);
	const donnees: DonneesPublication = { type, texte: texteMentionne(f), priseDeConnaissance: type === 'annonce' && valeurs.priseDeConnaissance };
	if (valeurs.question!.trim() || reponses.length > 0) donnees.sondage = { question: valeurs.question!, reponses, ouverture: valeurs.ouverture!, cloture: valeurs.cloture! };
	// Les champs d'un événement ne comptent que pour un événement (la case de prise de connaissance, que pour une annonce) ; aucune équipe cochée : tout le mur.
	if (type === 'evenement') donnees.evenement = { debut: valeurs.debut!, lieu: valeurs.lieu!, convoques: valeurs.equipes!.length > 0 ? valeurs.equipes!.map(Number) : 'tous' };
	// « Moi » : la valeur vide.
	if (valeurs.auNomDe) donnees.comiteId = Number(valeurs.auNomDe);
	if (fichiers.length > 0) donnees.photos = await Promise.all(fichiers.map(octetsPhoto));
	const [lePdf] = pdfs;
	if (lePdf) {
		const apercu = f.get('pdfApercu');
		const pages = texte(f, 'pdfPages');
		donnees.pdf = { nom: lePdf.name, donnees: new Uint8Array(await lePdf.arrayBuffer()), pages: pages ? Number(pages) : null, apercu: typeof apercu !== 'string' && apercu && apercu.size > 0 ? await octetsPhoto(apercu) : null };
	}
	return { donnees, valeurs };
}

const octetsPhoto = async (p: File) => ({ type: p.type, donnees: new Uint8Array(await p.arrayBuffer()) });
// Le type déclaré ou l'extension : le socle vérifie ensuite la signature du PDF.
const estPdf = (p: File) => p.type === 'application/pdf' || /\.pdf$/i.test(p.name);
const estWord = (p: File) => /\.(docx?|odt|rtf)$/i.test(p.name) || p.type === 'application/msword' || p.type.startsWith('application/vnd.openxmlformats-officedocument.wordprocessingml');

// Message du socle -> champ du formulaire et phrase claire. Un message absent de la table s'affiche tel quel.
const DONNEES: Record<string, { champ?: string; texte: string }> = {
	'Texte vide': { champ: 'texte', texte: 'Écrivez le texte de la publication.' },
	'Texte trop long': { champ: 'texte', texte: 'Le texte ne peut pas dépasser 4 000 caractères.' },
	'Mention invalide': { champ: 'texte', texte: 'Une personne mentionnée ne voit pas ce mur.' },
	[`${MENTIONS_MAX} mentions au plus`]: { champ: 'texte', texte: `${MENTIONS_MAX} personnes mentionnées au plus.` },
	[DEJA_PREVENU]: { champ: 'texte', texte: 'Vous avez déjà prévenu tout le mur aujourd’hui.' },
	'Type inconnu': { champ: 'type', texte: 'Choisissez le type de publication.' },
	'Prise de connaissance réservée aux annonces': { champ: 'type', texte: 'La prise de connaissance ne se demande que pour une annonce.' },
	'4 photos au plus': { champ: 'photos', texte: '4 photos au plus.' },
	'Photo JPEG ou WebP seulement': { champ: 'photos', texte: 'Les photos doivent être en JPEG ou WebP.' },
	'Photo trop lourde (200 Ko au plus)': { champ: 'photos', texte: 'Photo trop lourde, 200 Ko au plus.' },
	'PDF seulement': { champ: 'photos', texte: 'Ce fichier n’est pas un PDF valide.' },
	'PDF invalide': { champ: 'photos', texte: 'Ce fichier n’est pas un PDF valide.' },
	'PDF trop lourd': { champ: 'photos', texte: 'Ce PDF dépasse 2 Mo.' },
	'Un seul PDF': { champ: 'photos', texte: 'Un seul PDF par publication.' },
	'Question vide': { champ: 'sondage', texte: 'Indiquez la question du sondage.' },
	'Question trop longue': { champ: 'sondage', texte: 'La question ne peut pas dépasser 200 caractères.' },
	'Réponse trop longue': { champ: 'sondage', texte: 'Une réponse ne peut pas dépasser 100 caractères.' },
	'De 2 à 6 réponses': { champ: 'sondage', texte: 'Proposez de 2 à 6 réponses.' },
	'Mur inconnu': { champ: 'mur', texte: 'Choisissez où publier.' },
	'Comité inconnu': { champ: 'auNomDe', texte: 'Choisissez au nom de qui publier.' },
	'Publication au nom d’un comité réservée à Vie du centre': { champ: 'auNomDe', texte: 'On ne publie au nom d’un comité que dans Vie du centre.' },
	'Ouverture invalide': { champ: 'ouverture', texte: 'Indiquez une date et une heure d’ouverture valides.' },
	'Clôture invalide': { champ: 'cloture', texte: 'Indiquez une date et une heure de clôture valides.' },
	'Dates du sondage manquantes': { champ: 'cloture', texte: 'Indiquez les dates d’ouverture et de clôture du sondage.' },
	'Clôture avant l’ouverture': { champ: 'cloture', texte: 'Le sondage doit se clore après son ouverture.' },
	'Clôture déjà passée': { champ: 'cloture', texte: 'Cette date de clôture est déjà passée. Choisissez-en une à venir.' },
	'Clôture dans plus d’un an': { champ: 'cloture', texte: 'Le sondage ne peut pas durer plus d’un an.' },
	'Clôture après le début de l’événement': { champ: 'cloture', texte: 'Le sondage doit se clore au plus tard au début de l’événement.' },
	'Date et lieu de l’événement manquants': { champ: 'debut', texte: 'Indiquez la date et l’heure.' },
	'Début invalide': { champ: 'debut', texte: 'Indiquez la date et l’heure.' },
	'Événement passé': { champ: 'debut', texte: 'Cet événement est déjà passé.' },
	'Lieu vide': { champ: 'lieu', texte: 'Indiquez le lieu.' },
	'Lieu trop long': { champ: 'lieu', texte: 'Le lieu ne peut pas dépasser 200 caractères.' },
	'Convoqués invalides': { champ: 'convoques', texte: 'Choisissez les équipes convoquées.' },
	'Équipe inconnue': { champ: 'convoques', texte: 'Une des équipes choisies n’existe pas.' },
	'Publication inconnue': { texte: 'Cette publication n’existe plus.' },
	'Commentaire vide': { texte: 'Écrivez votre commentaire.' },
	'Commentaire trop long': { texte: 'Le commentaire ne peut pas dépasser 2 000 caractères.' },
	'Commentaires fermés': { texte: 'Les commentaires sont fermés.' },
	'Commentaire inconnu': { texte: 'Ce commentaire n’existe plus.' },
	'2 photos au plus': { texte: '2 photos au plus.' },
	'Réponse inconnue': { texte: 'Choisissez une réponse.' },
	'Sondage pas encore ouvert': { texte: 'Ce sondage n’est pas encore ouvert.' },
	'Sondage fermé': { texte: 'Ce sondage est fermé.' },
	'Cet événement est passé': { texte: 'Cet événement est passé. Vous ne pouvez plus répondre.' },
	'Déjà relancé aujourd’hui': { texte: 'Déjà relancé aujourd’hui.' },
	'Tout le monde a répondu': { texte: 'Tout le monde a répondu.' },
	'Personne d’autre à relancer': { texte: 'Personne d’autre à relancer.' },
	'Cet événement a commencé': { texte: 'Cet événement a commencé. On ne relance plus.' },
	'Pas un événement': { texte: 'Seul un événement se relance.' },
	'Ce mur est en lecture seule': { texte: 'Ce mur est en lecture seule.' },
	'Réservé aux personnes ayant une fiche': { texte: 'Le super administrateur n’a pas de fiche. Ce geste est réservé aux agents.' }
};

// Refus du socle dont la raison est à dire telle quelle.
const TOUS = TOUS_REFUSE;
const RAISONS = ['Vous n’êtes pas convoqué à cet événement', 'Seul le rapporteur du comité publie en son nom', TOUS];

// Traduit un refus du socle en réponse du formulaire visé ; toute autre erreur remonte.
export function echecMur(erreur: unknown, cible: string, valeurs?: Valeurs) {
	if (erreur instanceof RefusDroit) {
		const message = RAISONS.includes(erreur.message)
			? `${erreur.message}.`
			: cible !== 'publier'
				? 'Vous n’avez pas le droit de faire cela.'
				: erreur.droit === 'MODERER_SALON'
					? 'Seuls les modérateurs du mur demandent une prise de connaissance.'
					: 'Vous ne pouvez pas publier sur ce mur.';
		// Sur « Publier », le refus de la prise de connaissance s'affiche aussi sur sa case, celui du comité sur son choix.
		const champ = erreur.message === 'Seul le rapporteur du comité publie en son nom' ? 'auNomDe' : erreur.message === TOUS ? 'texte' : 'priseDeConnaissance';
		const erreurs = cible === 'publier' && erreur.droit === 'MODERER_SALON' ? { [champ]: message } : undefined;
		return fail<Reponse>(403, { cible, message, erreurs, valeurs });
	}
	if (erreur instanceof DonneeInvalide) {
		const connu = DONNEES[erreur.message];
		// Hors du formulaire « Publier », pas de champ : le message s'affiche sous la publication.
		if (connu?.champ && cible === 'publier') return fail<Reponse>(400, { cible, erreurs: { [connu.champ]: connu.texte }, valeurs });
		return fail<Reponse>(400, { cible, message: connu?.texte ?? erreur.message, valeurs });
	}
	throw erreur;
}
