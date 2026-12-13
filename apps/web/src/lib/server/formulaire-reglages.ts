import { error, fail, redirect } from '@sveltejs/kit';
import { asc, isNull } from 'drizzle-orm';
import { aLeDroit, comite, DonneeInvalide, RefusDroit, type Acteur, type Attributeur } from '@gyro-caserne/socle';
import { DOMAINES, type DomaineId } from '#lib/paquets.ts';

const CENTRE = { type: 'centre' } as const;

// Qui peut quoi sur le centre : comités (GERER_COMITES), responsabilités (GERER_LISTES), pouvoir (GERER_ACCES ou super).
export async function accesReglages(locals: App.Locals, aujourdhui: string) {
	const { acteur, base } = locals;
	if (!acteur) redirect(303, '/connexion');
	const [comites, listes, pouvoir] = await Promise.all([
		aLeDroit(base, acteur, 'GERER_COMITES', CENTRE, aujourdhui),
		aLeDroit(base, acteur, 'GERER_LISTES', CENTRE, aujourdhui),
		acteur.type === 'super' ? true : aLeDroit(base, acteur, 'GERER_ACCES', CENTRE, aujourdhui)
	]);
	if (!comites && !listes) error(403, 'Accès réservé à qui gère les comités ou les rôles du centre');
	return { acteur: acteur as Acteur, base, comites, listes, pouvoir };
}

export function texte(formulaire: FormData, cle: string): string | undefined {
	const brut = formulaire.get(cle);
	return typeof brut === 'string' ? brut : undefined;
}

export function numero(brut: string | undefined): number | null {
	return brut !== undefined && /^\d+$/.test(brut) ? Number(brut) : null;
}

export function attributeurDe(brut: string | undefined): Attributeur | null {
	if (brut === 'chef_centre' || brut === 'comite_vise') return { type: brut };
	const comite = /^comite:(\d+)$/.exec(brut ?? '');
	return comite ? { type: 'comite', id: Number(comite[1]) } : null;
}

// Le niveau choisi par domaine ; « sur_mesure » ou absent : le domaine n'est pas touché.
export function niveauxChoisis(formulaire: FormData): Partial<Record<DomaineId, number>> {
	const choix: Partial<Record<DomaineId, number>> = {};
	for (const d of DOMAINES) {
		const n = numero(texte(formulaire, `niveau-${d.id}`));
		if (n !== null && n < d.niveaux.length) choix[d.id] = n;
	}
	return choix;
}

// Les comités qui peuvent attribuer un rôle (non dissous), même sans le droit de gérer les comités.
export async function comitesChoix(base: App.Locals['base']) {
	return base.select({ id: comite.id, nom: comite.nom }).from(comite).where(isNull(comite.dissousLe)).orderBy(asc(comite.nom));
}

// Ce que reçoit la page après un envoi. `cible` dit quel formulaire est concerné (role, detail, archiver…) : le message s'affiche à côté.
export type Valeurs = { nom?: string; type?: string; theme?: string; nature?: string; portee?: string; attributeur?: string; icone?: string; droits?: string[]; niveaux?: Record<string, string>; admin?: string[] };
export type Reponse = { cible: string; succes?: string; message?: string; erreurs?: Record<string, string>; valeurs?: Valeurs };

// Message du socle -> champ du formulaire et phrase claire. Un message absent de la table s'affiche tel quel.
const DONNEES: Record<string, { champ?: string; texte: string }> = {
	'Nom vide': { champ: 'nom', texte: 'Indiquez le nom.' },
	'Au moins un palier': { texte: 'Cochez au moins un palier.' },
	'Palier de 2 à 60 ans': { texte: 'Un palier va de 2 à 60 ans.' },
	'Au moins une durée': { texte: 'Cochez au moins une durée.' },
	'Durée de 1 à 4 h': { texte: 'Une durée va de 1 à 4 h.' },
	'Nom trop long': { champ: 'nom', texte: 'Le nom ne peut pas dépasser 60 caractères.' },
	'Nom déjà utilisé': { champ: 'nom', texte: 'Ce nom est déjà utilisé (les majuscules et les espaces autour ne comptent pas).' },
	'Thème vide': { champ: 'theme', texte: 'Indiquez le thème.' },
	'Thème trop long': { champ: 'theme', texte: 'Le thème ne peut pas dépasser 60 caractères.' },
	'Le comité du centre ne se renomme pas': { champ: 'nom', texte: 'Le comité du centre ne se renomme pas.' },
	'Le comité du centre ne se dissout pas': { texte: 'Le comité du centre ne se dissout pas.' },
	'Comité inconnu': { texte: 'Ce comité n’existe pas.' },
	'Comité dissous': { texte: 'Ce comité est dissous. Il ne peut plus servir ni être modifié.' },
	'Comité déjà dissous': { texte: 'Ce comité est déjà dissous.' },
	'Nature inconnue': { champ: 'nature', texte: 'Dites si le rôle doit toujours être tenu.' },
	'Portée inconnue': { champ: 'portee', texte: 'Choisissez pour qui le rôle est tenu.' },
	'Droit inconnu': { champ: 'droits', texte: 'Un des droits envoyés n’existe pas.' },
	'Attributeur inconnu': { champ: 'attributeur', texte: 'Choisissez qui nomme à ce rôle.' },
	'Seule une responsabilité de portée « comité » est attribuée par le comité visé': { champ: 'attributeur', texte: 'Seul un rôle tenu pour chaque comité est nommé par son comité.' },
	'Une responsabilité de portée « comité » est attribuée par le comité visé ou par un comité désigné': {
		champ: 'attributeur',
		texte: 'Un rôle tenu pour chaque comité est nommé par son comité ou par un comité choisi, pas par le chef de centre.'
	},
	'Responsabilité inconnue': { texte: 'Ce rôle n’existe pas.' },
	'Responsabilité archivée': { texte: 'Ce rôle est archivé. Il ne peut plus être modifié.' },
	'Responsabilité déjà archivée': { texte: 'Ce rôle est déjà archivé.' },
	'Responsabilité non archivée': { texte: 'Ce rôle n’est pas archivé.' },
	'Nom déjà pris par un rôle actif': { texte: 'Un rôle actif porte déjà ce nom. Renommez-le, puis restaurez celui-ci.' },
	'La portée d’une responsabilité système ne change pas': { champ: 'portee', texte: 'Un rôle système reste tenu pour les mêmes.' },
	'Portée verrouillée, la responsabilité est tenue': { champ: 'portee', texte: 'Pour qui le rôle est tenu ne change pas tant que quelqu’un le tient ou le tiendra.' },
	'Droit verrouillé, impossible de le retirer': { champ: 'droits', texte: 'Un droit verrouillé ne se retire pas.' },
	'Une responsabilité système ne s’archive pas': { texte: 'Un rôle système (chef de centre, adjoint, chef de garde) ne s’archive pas.' },
	'Ce rôle reçoit des demandes': { texte: 'Ce rôle reçoit des demandes. Il reste tenu pour tout le centre.' },
	'Demande changée entre-temps': { texte: 'Le réglage ou une demande vient de changer. Rechargez la page, puis refaites votre geste.' },
	'Demandes en cours': { texte: 'Des demandes adressées à ce rôle sont en cours. Il s’archive une fois qu’elles sont finies.' },
	'Icône inconnue': { champ: 'icone', texte: 'Choisissez une icône de la liste.' },
	'Modèle inconnu': { texte: 'Ce modèle n’existe pas. Choisissez-en un dans la liste.' },
	'Profil inconnu': { texte: 'Ce profil n’existe pas.' },
	'Type inconnu': { champ: 'type', texte: 'Choisissez le type du profil.' },
	'Ce profil est encore attribué': { texte: 'Ce profil est encore attribué. Changez d’abord le profil des personnes qui l’ont.' },
	'Le profil des agents ne se supprime pas': { texte: 'Le profil des agents de départ ne se supprime pas.' },
	'Seul un profil extérieur reçoit des murs ouverts': { texte: 'Seul un profil extérieur reçoit des murs ouverts.' },
	'Mur inconnu': { texte: 'Un des murs n’existe plus. Rechargez la page.' },
	'Niveau inconnu': { texte: 'Choisissez Aucun accès, Lecture ou Écriture pour chaque mur.' },
	'Un profil ne donne pas de droit de pouvoir': { texte: 'Un profil ne donne pas de droit d’administration.' },
	'Le suivi des activités du planning se donne pour le centre ou une équipe': { texte: 'Le suivi des activités du planning se donne pour le centre ou une équipe.' },
	'Le droit de mentionner tout le mur se donne pour le centre ou une équipe': { texte: 'Le droit de mentionner tout le mur se donne pour le centre ou une équipe.' },
	'Le renfort polyvalent se donne pour tout le centre': { texte: 'Le renfort polyvalent se donne pour tout le centre.' },
	'Droit réservé au centre': {
		texte: '« Gérer les accès », « Gérer les comités » et « Gérer les rôles » valent pour tout le centre. Ils ne se donnent qu’à un rôle tenu pour tout le centre. Décochez-les ou choisissez Tout le centre.'
	}
};

const REFUS = [
	['Seuls le chef de centre ou un super administrateur donnent un droit de pouvoir', 'Seuls le chef de centre, son adjoint ou un super administrateur ajoutent ou retirent un droit d’administration.'],
	['Seuls le chef de centre ou un super administrateur modifient une responsabilité qui donne un droit de pouvoir', 'Seuls le chef de centre, son adjoint ou un super administrateur modifient ou archivent un rôle qui donne un droit d’administration.']
] as const;

function refus(erreur: RefusDroit): string {
	const connu = REFUS.find(([brut]) => brut === erreur.message);
	if (connu) return connu[1];
	if (erreur.droit === 'GERER_COMITES') return 'Vous n’avez pas le droit de gérer les comités.';
	if (erreur.droit === 'GERER_LISTES') return 'Vous n’avez pas le droit de gérer les rôles.';
	return 'Vous n’avez pas le droit de faire cette action.';
}

// Traduit un refus du socle en réponse du bon formulaire ; toute autre erreur remonte.
export function echec(erreur: unknown, cible: string, valeurs?: Valeurs) {
	if (erreur instanceof RefusDroit) return fail<Reponse>(403, { cible, message: refus(erreur), valeurs });
	if (erreur instanceof DonneeInvalide) {
		const connu = DONNEES[erreur.message];
		if (connu?.champ) return fail<Reponse>(400, { cible, erreurs: { [connu.champ]: connu.texte }, valeurs });
		return fail<Reponse>(400, { cible, message: connu?.texte ?? erreur.message, valeurs });
	}
	throw erreur;
}

export function manque(cible: string, message: string, valeurs?: Valeurs) {
	return fail<Reponse>(400, { cible, message, valeurs });
}
