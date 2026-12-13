import { type SQL, sql } from 'drizzle-orm';

export const DROITS = [
	'VOIR_PLANNING',
	'VOIR_ANNUAIRE',
	'VOIR_ENGINS',
	'VOIR_ANOMALIES',
	'SIGNALER_ANOMALIE',
	'SIGNALER_BESOIN_STOCK',
	'DEMANDER_REMPLACEMENT',
	'DECLARER_DISPONIBILITE',
	'UTILISER_MESSAGERIE',
	'FAIRE_PRISE_DE_GARDE',
	'PRENDRE_EN_CHARGE_ANOMALIE',
	'TRAITER_ANOMALIE',
	'GERER_FICHES',
	'GERER_STOCK',
	'GERER_PLANNING',
	'SUIVRE_PLANNING',
	'VALIDER_REMPLACEMENT',
	'VOIR_MOTIFS_ABSENCE',
	'LIRE_SALON',
	'PUBLIER_SALON',
	'MODERER_SALON',
	'EPINGLER_SALON',
	'MENTIONNER_TOUS',
	'RENFORT_POLYVALENT',
	'RESERVER',
	'GERER_RESERVATIONS',
	'MODERER_MESSAGERIE',
	'GERER_LISTES',
	'GERER_ACCES',
	'GERER_COMITES',
	'ATTRIBUER_RESPONSABILITE',
] as const;
export type Droit = (typeof DROITS)[number];

// Droits qui donnent du pouvoir sur l'appli ; tous les autres sont des droits métier.
export const DROITS_POUVOIR = ['GERER_ACCES', 'ATTRIBUER_RESPONSABILITE', 'GERER_LISTES', 'GERER_COMITES'] as const;

export function estDroitPouvoir(d: Droit): boolean {
	return (DROITS_POUVOIR as readonly Droit[]).includes(d);
}

// Droits de pouvoir qui ne se donnent que sur tout le centre : les écrans les exigent sur le centre. (Le socle lit encore GERER_ACCES
// sur une équipe, pour un rôle ancien qui l'aurait.)
// Nommer (ATTRIBUER_RESPONSABILITE) n'en est pas : le rapporteur nomme dans son comité.
export const DROITS_DU_CENTRE = ['GERER_ACCES', 'GERER_LISTES', 'GERER_COMITES'] as const satisfies readonly Droit[];
export function estDroitDuCentre(d: Droit): boolean {
	return (DROITS_DU_CENTRE as readonly Droit[]).includes(d);
}

// Droits qui ne servent nulle part : gardés dans DROITS pour les lignes existantes (sans effet), jamais montrés ni proposés.
export const DROITS_SANS_EFFET = ['VOIR_MOTIFS_ABSENCE', 'VOIR_ANNUAIRE'] as const satisfies readonly Droit[];
export const estSansEffet = (d: Droit) => (DROITS_SANS_EFFET as readonly Droit[]).includes(d);

export const TYPES_PERIMETRE = ['centre', 'equipe', 'comite', 'salon', 'ressource'] as const;
export type TypePerimetre = (typeof TYPES_PERIMETRE)[number];

export const TYPES_PERSONNE = ['agent', 'exterieur'] as const;
export type TypePersonne = (typeof TYPES_PERSONNE)[number];

export const STATUTS_OPERATIONNELS = ['operationnel', 'stagiaire', 'inapte_temporaire', 'suspendu', 'parti'] as const;
export type StatutOperationnel = (typeof STATUTS_OPERATIONNELS)[number];

export const STATUTS_AVEC_ACCES = ['operationnel', 'stagiaire', 'inapte_temporaire'] as const;

export const NATURES_RESPONSABILITE = ['fonction', 'mission'] as const;

export const TYPES_PUBLICATION = ['message', 'annonce', 'evenement', 'bravo'] as const;
export type TypePublication = (typeof TYPES_PUBLICATION)[number];

export const REPONSES_EVENEMENT = ['present', 'absent', 'incertain'] as const;
export type ReponseEvenement = (typeof REPONSES_EVENEMENT)[number];

export const TYPES_PHOTO = ['image/jpeg', 'image/webp'] as const;

export const TYPES_CONVERSATION = ['deux', 'groupe'] as const;
export type TypeConversation = (typeof TYPES_CONVERSATION)[number];

export const SUPPRESSIONS_MESSAGE = ['auteur', 'moderation'] as const;

export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '👏'] as const;
export type Reaction = (typeof REACTIONS)[number];

// Réservations : une ressource se prend par jours (avec un stock) ou par créneau horaire.
export const FORMES_RESSOURCE = ['jours', 'creneau'] as const;
export type FormeRessource = (typeof FORMES_RESSOURCE)[number];

export const ETATS_RESERVATION = ['attente', 'acceptee', 'refusee', 'annulee'] as const;
export type EtatReservation = (typeof ETATS_RESERVATION)[number];

export const AVIS_RESERVATION = ['acceptee', 'refusee', 'annulee'] as const;
export type AvisReservation = (typeof AVIS_RESERVATION)[number];
export const FETES = ['noel', 'nouvel_an'] as const;

// Remplacements : céder une ou des périodes, échanger des périodes, échanger une manœuvre.
export const GENRES_DEMANDE = ['remplacement', 'echange', 'manoeuvre'] as const;
export type GenreDemande = (typeof GENRES_DEMANDE)[number];
// Un renfort « Je peux venir » : proposé par l'agent, confirmé ou décliné par un chef, retiré par l'agent avant le début.
export const ETATS_RENFORT = ['propose', 'confirme', 'decline', 'retire'] as const;
export type EtatRenfort = (typeof ETATS_RENFORT)[number];
// Une demande au chef, sans remplaçant : partir d'une garde, quitter une manœuvre, ou demander à la rejoindre.
export const AU_CHEF = ['partir', 'quitter', 'rejoindre'] as const;
export type AuChef = (typeof AU_CHEF)[number];
// Le motif d'un départ, toujours demandé (partir d'une garde, quitter une manœuvre).
export const RAISONS_DEPART = ['Malade', 'Imprévu professionnel', 'Imprévu familial', 'Autre'] as const;
export type RaisonDepart = (typeof RAISONS_DEPART)[number];
export const ETATS_DEMANDE =['attente', 'a_valider', 'conclue', 'refusee', 'annulee', 'expiree'] as const;
export type EtatDemande = (typeof ETATS_DEMANDE)[number];
export const AVIS_REMPLACEMENT = ['recue', 'acceptee', 'refusee', 'a_valider', 'validee', 'refus_chef', 'desistement', 'expiree', 'annulee', 'relance', 'informe'] as const;
export type AvisRemplacement = (typeof AVIS_REMPLACEMENT)[number];
// Ce qu'un agent apprend de l'été : rappel de ses vacances, sa place dans la répartition publiée, ou (chef) des vacances changées.
export const AVIS_ETE = ['rappel', 'repartition', 'vacances_changees', 'semaine'] as const;
export type AvisEte = (typeof AVIS_ETE)[number];

// Engins : au centre (le nôtre), prêté au centre (par un autre centre, le temps d'une réparation), parti (sorti de la liste, son historique reste).
export const SITUATIONS_ENGIN = ['centre', 'prete', 'parti'] as const;
export type SituationEngin = (typeof SITUATIONS_ENGIN)[number];
// Écrit par la décision du référent engins, du chef de garde ou du chef de centre (lot anomalies).
export const ETATS_ENGIN = ['disponible', 'indisponible'] as const;
export type EtatEngin = (typeof ETATS_ENGIN)[number];
// Prise de garde : un brouillon sur le serveur, puis validée. Un écart : manquant, abîmé ou à remplacer.
export const ETATS_PRISE = ['en_cours', 'validee'] as const;
export type EtatPrise = (typeof ETATS_PRISE)[number];
export const GENRES_ECART = ['manquant', 'abime', 'a_remplacer'] as const;
export type GenreEcart = (typeof GENRES_ECART)[number];
// Le suivi d'une anomalie : ses étapes (close à part, `close_le`), le motif d'attente, et les gestes de son historique.
export const ETAPES_ANOMALIE = ['signalee', 'prise_en_charge', 'en_attente', 'reparee', 'verifiee'] as const;
export type EtapeAnomalie = (typeof ETAPES_ANOMALIE)[number];
export const MOTIFS_ATTENTE = ['piece', 'garage', 'prestataire'] as const;
export type MotifAttente = (typeof MOTIFS_ATTENTE)[number];
export const SUIVIS_ANOMALIE = ['prise_en_charge', 'en_attente', 'reparee', 'verifiee', 'close', 'indisponible', 'remise_en_service'] as const;
export type SuiviAnomalie = (typeof SUIVIS_ANOMALIE)[number];

// Demandes aux référents : les étapes fixes (les trois dernières la finissent) ; les étapes intermédiaires sont réglées sur le rôle,
// repérées par un identifiant stable. Une question posée est un drapeau, pas une étape. Puis les lignes du fil.
export const ETAPES_FIXES_DEMANDE = ['demandee', 'prise', 'faite', 'refusee', 'annulee'] as const;
export type EtapeFixeDemande = (typeof ETAPES_FIXES_DEMANDE)[number];
export const QUESTIONS_DEMANDE = ['posee', 'repondue'] as const;
export type QuestionDemande = (typeof QUESTIONS_DEMANDE)[number];
export const FIL_DEMANDE = ['prise', 'reprise', 'question', 'reponse', 'precision', 'etape', 'fin', 'refus', 'annulation'] as const;
export type FilDemande = (typeof FIL_DEMANDE)[number];
// Le réglage d'un rôle qui reçoit des demandes : ses étapes intermédiaires, dans l'ordre, et le nom de sa dernière étape.
export type ReglageDemandes = { etapes: { id: string; nom: string }[]; derniere: string };

export const RESPONSABILITES_SYSTEME = ['chef_centre', 'chef_centre_adjoint', 'chef_equipe'] as const;
export type ResponsabiliteSysteme = (typeof RESPONSABILITES_SYSTEME)[number];

// Condition à passer à check() de Drizzle ; valeurs écrites en dur car une migration n'accepte pas de paramètre.
export function checkDans(colonne: string, liste: readonly string[]): SQL {
	const valeurs = liste.map((valeur) => sql.raw(`'${valeur.replaceAll("'", "''")}'`));
	return sql`${sql.identifier(colonne)} IN (${sql.join(valeurs, sql.raw(', '))})`;
}
