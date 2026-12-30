import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import { AU_CHEF, AVIS_ETE, ETAPES_FIXES_DEMANDE, FIL_DEMANDE, QUESTIONS_DEMANDE, type ReglageDemandes, AVIS_REMPLACEMENT, AVIS_RESERVATION, checkDans, ETATS_DEMANDE, ETATS_ENGIN, ETATS_RENFORT, ETAPES_ANOMALIE, ETATS_PRISE, GENRES_DEMANDE, GENRES_ECART, MOTIFS_ATTENTE, SUIVIS_ANOMALIE, SITUATIONS_ENGIN, DROITS, ETATS_RESERVATION, FETES, FORMES_RESSOURCE, NATURES_RESPONSABILITE, REACTIONS, REPONSES_EVENEMENT, RESPONSABILITES_SYSTEME, STATUTS_OPERATIONNELS, SUPPRESSIONS_MESSAGE, TYPES_CONVERSATION, TYPES_PERIMETRE, TYPES_PERSONNE, TYPES_PHOTO, TYPES_PUBLICATION } from './listes.ts';

export const profil = sqliteTable(
	'profil',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		nom: text('nom').notNull(),
		typePersonne: text('type_personne', { enum: TYPES_PERSONNE }).notNull(),
		// Murs ouverts à un profil extérieur, en JSON : {"vie":"lecture","comite:4":"ecriture"} (lireMursOuverts).
		mursOuverts: text('murs_ouverts').notNull().default('{}')
	},
	() => [check('profil_type_personne', checkDans('type_personne', TYPES_PERSONNE))]
);

export const profilDroit = sqliteTable(
	'profil_droit',
	{
		profilId: integer('profil_id')
			.notNull()
			.references(() => profil.id),
		droit: text('droit', { enum: DROITS }).notNull(),
		perimetreType: text('perimetre_type', { enum: TYPES_PERIMETRE }).notNull(),
		perimetreId: integer('perimetre_id')
	},
	() => [
		check('profil_droit_droit', checkDans('droit', DROITS)),
		check('profil_droit_perimetre_type', checkDans('perimetre_type', TYPES_PERIMETRE)),
		// Le centre n'a pas d'identifiant ; tout autre périmètre en exige un.
		check('profil_droit_perimetre_id', sql`(${sql.identifier('perimetre_type')} = 'centre') = (${sql.identifier('perimetre_id')} IS NULL)`)
	]
);

export const grade = sqliteTable('grade', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	code: text('code').notNull().unique(),
	libelle: text('libelle').notNull(),
	ordre: integer('ordre').notNull()
});

export const equipe = sqliteTable(
	'equipe',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		nom: text('nom').notNull(),
		couleur: text('couleur').notNull(),
		ordreRotation: integer('ordre_rotation').notNull(),
		active: integer('active').notNull().default(1)
	},
	() => [check('equipe_active', sql`${sql.identifier('active')} IN (0, 1)`)]
);

export const personne = sqliteTable(
	'personne',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		email: text('email').notNull().unique(),
		prenom: text('prenom').notNull(),
		nom: text('nom').notNull(),
		surnom: text('surnom'),
		photo: text('photo'),
		telephone: text('telephone'),
		telephoneVisible: integer('telephone_visible').notNull().default(0),
		naissance: text('naissance'),
		anniversaireVisible: integer('anniversaire_visible').notNull().default(1),
		entreeCentre: text('entree_centre'),
		engagementSpv: text('engagement_spv'),
		gradeId: integer('grade_id').references(() => grade.id),
		dateGrade: text('date_grade'),
		profilId: integer('profil_id').references(() => profil.id),
		statut: text('statut', { enum: STATUTS_OPERATIONNELS }).notNull().default('operationnel'),
		contactUrgence: text('contact_urgence'),
		// Messagerie : 0, la personne ne montre plus ses lectures et ne voit plus celles des autres.
		cochesLecture: integer('coches_lecture').notNull().default(1),
		creeLe: text('cree_le').notNull().default(sql`(datetime('now'))`),
		// Date du dernier départ (statut « parti ») ; vide au retour. Ses données sont effacées 12 mois après (partis.ts).
		partiLe: text('parti_le'),
		// Date d'effacement de ses données : la fiche ne dit plus que « Ancien agent ».
		effaceLe: text('efface_le'),
		// Suivi du centre (chef, adjoint) : la dernière ligne du journal vue ; les plus récentes sont ses nouveautés.
		suiviVu: integer('suivi_vu')
	},
	(t) => [
		check('personne_email_normalise', sql`${sql.identifier('email')} = lower(trim(${sql.identifier('email')}))`),
		check('personne_statut', checkDans('statut', STATUTS_OPERATIONNELS)),
		check('personne_telephone_visible', sql`${sql.identifier('telephone_visible')} IN (0, 1)`),
		check('personne_anniversaire_visible', sql`${sql.identifier('anniversaire_visible')} IN (0, 1)`)
	]
);

export const affectationEquipe = sqliteTable('affectation_equipe', {
	personneId: integer('personne_id')
		.notNull()
		.references(() => personne.id),
	equipeId: integer('equipe_id')
		.notNull()
		.references(() => equipe.id),
	debut: text('debut').notNull(),
	fin: text('fin')
});

export const champCentre = sqliteTable('champ_centre', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	nom: text('nom').notNull(),
	visibilite: text('visibilite').notNull()
});

export const valeurChamp = sqliteTable(
	'valeur_champ',
	{
		personneId: integer('personne_id')
			.notNull()
			.references(() => personne.id),
		champId: integer('champ_id')
			.notNull()
			.references(() => champCentre.id),
		valeur: text('valeur').notNull()
	},
	(t) => [primaryKey({ columns: [t.personneId, t.champId] })]
);

export const comite = sqliteTable('comite', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	nom: text('nom').notNull(),
	theme: text('theme').notNull(),
	// Date ISO de dissolution ; nul tant que le comité existe.
	dissousLe: text('dissous_le'),
	// Icône du mur du comité ; nulle, elle découle du thème.
	icone: text('icone')
});

export const responsabilite = sqliteTable(
	'responsabilite',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		nom: text('nom').notNull(),
		nature: text('nature', { enum: NATURES_RESPONSABILITE }).notNull(),
		typePerimetre: text('type_perimetre', { enum: TYPES_PERIMETRE }).notNull(),
		// Nul : pour un périmètre « comité », le comité visé attribue lui-même.
		comiteAttributeurId: integer('comite_attributeur_id').references(() => comite.id),
		systeme: text('systeme', { enum: RESPONSABILITES_SYSTEME }).unique(),
		// Date ISO d'archivage ; nul tant que la responsabilité sert.
		archiveeLe: text('archivee_le'),
		// Identifiant du modèle d'origine (modeles.ts) d'un rôle créé par le centre ; nul pour un rôle natif (installé avec le centre).
		modele: text('modele'),
		// Nom d'icône (icones.ts) ; nul : l'appli choisit.
		icone: text('icone'),
		// Reçoit des demandes (demandes.ts) : ses étapes intermédiaires et le nom de la dernière ; nul : n'en reçoit pas.
		demandes: text('demandes', { mode: 'json' }).$type<ReglageDemandes>(),
		// Le dernier réglage d'un rôle décoché, repris s'il est recoché.
		demandesGardees: text('demandes_gardees', { mode: 'json' }).$type<ReglageDemandes>()
	},
	() => [
		check('responsabilite_nature', checkDans('nature', NATURES_RESPONSABILITE)),
		check('responsabilite_type_perimetre', checkDans('type_perimetre', TYPES_PERIMETRE)),
		check('responsabilite_systeme', sql`${sql.identifier('systeme')} IS NULL OR ${checkDans('systeme', RESPONSABILITES_SYSTEME)}`)
	]
);

export const responsabiliteDroit = sqliteTable(
	'responsabilite_droit',
	{
		responsabiliteId: integer('responsabilite_id')
			.notNull()
			.references(() => responsabilite.id),
		droit: text('droit', { enum: DROITS }).notNull(),
		verrouille: integer('verrouille').notNull().default(0)
	},
	(t) => [
		primaryKey({ columns: [t.responsabiliteId, t.droit] }),
		check('responsabilite_droit_droit', checkDans('droit', DROITS)),
		check('responsabilite_droit_verrouille', sql`${sql.identifier('verrouille')} IN (0, 1)`)
	]
);

export const attribution = sqliteTable(
	'attribution',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: integer('personne_id')
			.notNull()
			.references(() => personne.id),
		responsabiliteId: integer('responsabilite_id')
			.notNull()
			.references(() => responsabilite.id),
		perimetreType: text('perimetre_type', { enum: TYPES_PERIMETRE }).notNull(),
		perimetreId: integer('perimetre_id'),
		debut: text('debut').notNull(),
		fin: text('fin'),
		// Format du journal : personne:<id> ou super:<email>.
		saisiePar: text('saisie_par').notNull(),
		saisieLe: text('saisie_le').notNull(),
		compteRendu: text('compte_rendu')
	},
	() => [
		check('attribution_perimetre_type', checkDans('perimetre_type', TYPES_PERIMETRE)),
		check('attribution_perimetre_id', sql`(${sql.identifier('perimetre_type')} = 'centre') = (${sql.identifier('perimetre_id')} IS NULL)`)
	]
);

export const journal = sqliteTable(
	'journal',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		quand: text('quand').notNull(),
		acteur: text('acteur').notNull(),
		action: text('action').notNull(),
		cibleType: text('cible_type').notNull(),
		cibleId: integer('cible_id'),
		details: text('details').notNull().default('{}')
	},
	// L'effacement d'un agent (partis.ts) relit ses lignes sans parcourir tout le journal ; l'armement des gardes lit ses marques
	// (mise en service, réveil du jour) par leur action (décision 0052).
	(t) => [index('journal_cible').on(t.cibleType, t.cibleId), index('journal_action').on(t.action, t.quand)]
);

// Dernier lien de connexion envoyé à chaque adresse : un lien par minute au plus.
export const envoiLien = sqliteTable('envoi_lien', {
	adresse: text('adresse').primaryKey(),
	envoyeLe: integer('envoye_le', { mode: 'timestamp_ms' }).notNull()
});

// Murs : une publication appartient à un mur désigné par sa clé (« centre », « vie », « equipe:<id> », « comite:<id> », voir murs.ts).
// Format de l'auteur comme le journal : personne:<id> ou super:<email>.
export const publication = sqliteTable(
	'publication',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		mur: text('mur').notNull(),
		auteur: text('auteur').notNull(),
		type: text('type', { enum: TYPES_PUBLICATION }).notNull(),
		texte: text('texte').notNull(),
		priseDeConnaissance: integer('prise_de_connaissance').notNull().default(0),
		epinglee: integer('epinglee').notNull().default(0),
		commentairesFermes: integer('commentaires_fermes').notNull().default(0),
		creeLe: text('cree_le').notNull(),
		modifieeLe: text('modifiee_le'),
		// Événement : début (date et heure), lieu, convoqués (JSON : « tous » ou liste d'identifiants d'équipes).
		debut: text('debut'),
		// Fin (date et heure) d'un événement qui en a une (une manœuvre) ; sinon, il dure 3 h.
		fin: text('fin'),
		lieu: text('lieu'),
		convoques: text('convoques'),
		// Sondage : question et réponses (JSON, liste de textes).
		sondageQuestion: text('sondage_question'),
		sondageReponses: text('sondage_reponses'),
		// Dates du sondage (« AAAA-MM-JJTHH:MM », heure de Paris) ; vides pour un sondage publié sans dates.
		sondageOuverture: text('sondage_ouverture'),
		sondageCloture: text('sondage_cloture'),
		// Plusieurs réponses possibles (1) ou une seule (0) ; `sondageSeul` : le rang de la réponse qui se prend seule (« Rien pour moi »).
		sondagePlusieurs: integer('sondage_plusieurs').notNull().default(0),
		sondageSeul: integer('sondage_seul'),
		// Votes nominatifs (1) : l'auteur, les modérateurs et, pour une manœuvre, qui suit le planning voient qui a choisi quoi ; anonymes (0) sinon.
		sondageNominatif: integer('sondage_nominatif').notNull().default(0),
		// Manœuvre annulée (planning) : la publication reste, marquée « Annulée ».
		annuleeLe: text('annulee_le'),
		// Publiée par le rapporteur au nom de ce comité (Vie du centre seulement) ; l'auteur reste la personne.
		comiteId: integer('comite_id').references(() => comite.id)
	},
	(t) => [
		check('publication_type', checkDans('type', TYPES_PUBLICATION)),
		check('publication_prise_de_connaissance', sql`${sql.identifier('prise_de_connaissance')} IN (0, 1)`),
		check('publication_epinglee', sql`${sql.identifier('epinglee')} IN (0, 1)`),
		check('publication_commentaires_fermes', sql`${sql.identifier('commentaires_fermes')} IN (0, 1)`),
		index('publication_mur').on(t.mur, t.creeLe),
		// La conservation (tâche de nuit) : les vieilles publications non épinglées, sans parcourir toute la table.
		index('publication_conservation').on(t.epinglee, t.creeLe)
	]
);

const versPublication = () => integer('publication_id').notNull().references(() => publication.id, { onDelete: 'cascade' });
const versPersonne = () => integer('personne_id').notNull().references(() => personne.id);

export const commentaire = sqliteTable(
	'commentaire',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		publicationId: versPublication(),
		auteur: text('auteur').notNull(),
		texte: text('texte').notNull(),
		creeLe: text('cree_le').notNull()
	},
	(t) => [index('commentaire_publication').on(t.publicationId)]
);

export const jaime = sqliteTable('jaime', { publicationId: versPublication(), personneId: versPersonne() }, (t) => [primaryKey({ columns: [t.publicationId, t.personneId] })]);

export const reponseEvenement = sqliteTable(
	'reponse_evenement',
	{ publicationId: versPublication(), personneId: versPersonne(), reponse: text('reponse', { enum: REPONSES_EVENEMENT }).notNull() },
	(t) => [primaryKey({ columns: [t.publicationId, t.personneId] }), check('reponse_evenement_reponse', checkDans('reponse', REPONSES_EVENEMENT))]
);

// Une ligne par réponse choisie : son rang dans la liste des réponses du sondage (une seule ligne par personne, sauf à plusieurs réponses).
export const voteSondage = sqliteTable(
	'vote_sondage',
	{ publicationId: versPublication(), personneId: versPersonne(), reponse: integer('reponse').notNull() },
	(t) => [primaryKey({ columns: [t.publicationId, t.personneId, t.reponse] })]
);

export const priseConnaissance = sqliteTable(
	'prise_connaissance',
	{ publicationId: versPublication(), personneId: versPersonne(), le: text('le').notNull() },
	(t) => [primaryKey({ columns: [t.publicationId, t.personneId] })]
);

// Un « @tous » écrit grâce au droit MENTIONNER_TOUS : un par personne et par jour (heure de Paris). La clé tranche deux envois simultanés.
export const mentionTous = sqliteTable(
	'mention_tous',
	{
		personneId: integer('personne_id')
			.notNull()
			.references(() => personne.id),
		jour: text('jour').notNull(),
		le: text('le').notNull()
	},
	(t) => [primaryKey({ columns: [t.personneId, t.jour] })]
);

// Les équipes dont les murs font sonner un titulaire du renfort polyvalent (RENFORT_POLYVALENT) : il les choisit, aucune par défaut.
export const equipeSuivie = sqliteTable(
	'equipe_suivie',
	{
		personneId: integer('personne_id')
			.notNull()
			.references(() => personne.id),
		equipeId: integer('equipe_id')
			.notNull()
			.references(() => equipe.id)
	},
	(t) => [primaryKey({ columns: [t.personneId, t.equipeId] })]
);

// Une relance des convoqués sans réponse à un événement, par une personne : une par événement et par jour (heure de Paris).
// `jeton` : celui de la relance qui a écrit la ligne ; ses notifications ne partent que s'il est le sien (deux clics simultanés).
export const relanceEvenement = sqliteTable(
	'relance_evenement',
	{
		publicationId: versPublication(),
		jour: text('jour').notNull(),
		parId: integer('par_id')
			.notNull()
			.references(() => personne.id),
		le: text('le').notNull(),
		jeton: text('jeton').notNull()
	},
	(t) => [primaryKey({ columns: [t.publicationId, t.jour] })]
);

// Les octets sont dans la base des photos (schema-photos.ts) : ici, la référence seulement (`photo_id`, sans lien vérifiable d'une base à l'autre).
// `commentaire_id` : la photo d'un commentaire (vide pour celles de la publication), effacée avec lui.
export const photoPublication = sqliteTable(
	'photo_publication',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		publicationId: versPublication(),
		ordre: integer('ordre').notNull(),
		type: text('type', { enum: TYPES_PHOTO }).notNull(),
		photoId: integer('photo_id').notNull(),
		commentaireId: integer('commentaire_id').references(() => commentaire.id, { onDelete: 'cascade' })
	},
	(t) => [check('photo_publication_type', checkDans('type', TYPES_PHOTO)), index('photo_publication_publication').on(t.publicationId), index('photo_publication_commentaire').on(t.commentaireId)]
);

// Le PDF joint à une publication (un au plus), effacé avec elle. `pdf_id` : ses octets, table pdf de la base des photos ;
// `apercu_id` : la page 1 en photo, table photo de la même base (vide si le navigateur n'a pas pu la faire) ; `pages` : vide si le navigateur n'a pas pu lire le PDF.
export const pdfPublication = sqliteTable('pdf_publication', {
	publicationId: integer('publication_id')
		.primaryKey()
		.references(() => publication.id, { onDelete: 'cascade' }),
	pdfId: integer('pdf_id').notNull(),
	apercuId: integer('apercu_id'),
	nom: text('nom').notNull(),
	pages: integer('pages'),
	taille: integer('taille').notNull()
});

// Dernière visite d'une personne sur un mur : sert à compter les nouveautés.
export const visiteMur = sqliteTable(
	'visite_mur',
	{ personneId: versPersonne(), mur: text('mur').notNull(), vueLe: text('vue_le').notNull() },
	(t) => [primaryKey({ columns: [t.personneId, t.mur] })]
);

// Messagerie (messagerie.ts). Une conversation à deux a une clé de paire « petit id:grand id » : une seule par paire de personnes.
export const conversation = sqliteTable(
	'conversation',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		type: text('type', { enum: TYPES_CONVERSATION }).notNull(),
		nom: text('nom'),
		icone: text('icone'),
		clePaire: text('cle_paire').unique(),
		creePar: integer('cree_par').notNull(),
		creeLe: text('cree_le').notNull(),
		dernierLe: text('dernier_le').notNull()
	},
	() => [check('conversation_type', checkDans('type', TYPES_CONVERSATION))]
);

// `lu_jusqu_a` : id du dernier message lu.
export const membreConversation = sqliteTable(
	'membre_conversation',
	{
		conversationId: integer('conversation_id')
			.notNull()
			.references(() => conversation.id, { onDelete: 'cascade' }),
		personneId: versPersonne(),
		animateur: integer('animateur').notNull().default(0),
		entreLe: text('entre_le').notNull(),
		luJusquA: integer('lu_jusqu_a').notNull().default(0)
	},
	(t) => [primaryKey({ columns: [t.conversationId, t.personneId] }), check('membre_conversation_animateur', sql`${sql.identifier('animateur')} IN (0, 1)`), index('membre_conversation_personne').on(t.personneId)]
);

// `auteur` nul : message système (`systeme`). Pour le rafraîchissement : `maj_le`, dernière création ou modification ;
// `lu_le`, dernière lecture par un autre membre (la coche de l'auteur peut changer).
export const message = sqliteTable(
	'message',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		conversationId: integer('conversation_id')
			.notNull()
			.references(() => conversation.id, { onDelete: 'cascade' }),
		auteur: integer('auteur').references(() => personne.id),
		texte: text('texte').notNull(),
		reponseA: integer('reponse_a'),
		systeme: text('systeme'),
		creeLe: text('cree_le').notNull(),
		majLe: text('maj_le').notNull(),
		modifie: integer('modifie').notNull().default(0),
		supprime: text('supprime', { enum: SUPPRESSIONS_MESSAGE }),
		luLe: text('lu_le')
	},
	(t) => [
		check('message_modifie', sql`${sql.identifier('modifie')} IN (0, 1)`),
		check('message_supprime', sql`${sql.identifier('supprime')} IS NULL OR ${checkDans('supprime', SUPPRESSIONS_MESSAGE)}`),
		index('message_conversation').on(t.conversationId, t.id),
		index('message_conversation_maj').on(t.conversationId, t.majLe),
		// La conservation (tâche de nuit) : les vieux messages.
		index('message_cree_le').on(t.creeLe)
	]
);

const versMessage = () => integer('message_id').notNull().references(() => message.id, { onDelete: 'cascade' });

// Une réaction par personne et par message.
export const reactionMessage = sqliteTable(
	'reaction_message',
	{ messageId: versMessage(), personneId: versPersonne(), emoji: text('emoji', { enum: REACTIONS }).notNull() },
	(t) => [primaryKey({ columns: [t.messageId, t.personneId] }), check('reaction_message_emoji', checkDans('emoji', REACTIONS))]
);

// `photo_id` : la photo dans la base des photos (PHOTOS).
export const photoMessage = sqliteTable(
	'photo_message',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		messageId: versMessage(),
		ordre: integer('ordre').notNull(),
		type: text('type', { enum: TYPES_PHOTO }).notNull(),
		photoId: integer('photo_id').notNull()
	},
	(t) => [check('photo_message_type', checkDans('type', TYPES_PHOTO)), index('photo_message_message').on(t.messageId)]
);

// Un message signalé aux modérateurs. La copie (texte, identifiants des photos dans PHOTOS) survit au message et protège
// ses photos jusqu'au classement, qui l'efface. `message_id` devient nul quand le message est effacé.
export const signalementMessage = sqliteTable(
	'signalement_message',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		messageId: integer('message_id').references(() => message.id, { onDelete: 'set null' }),
		par: integer('par')
			.notNull()
			.references(() => personne.id),
		le: text('le').notNull(),
		auteur: integer('auteur')
			.notNull()
			.references(() => personne.id),
		envoyeLe: text('envoye_le').notNull(),
		texteCopie: text('texte_copie').notNull(),
		photosCopie: text('photos_copie').notNull().default('[]'),
		classeLe: text('classe_le')
	},
	(t) => [uniqueIndex('signalement_message_par').on(t.messageId, t.par), index('signalement_message_classe').on(t.classeLe)]
);

// Notifications (notifications.ts). Le fil de la cloche : une ligne par publication ou commentaire reçu ; `lue_le` nul tant qu'elle n'est pas lue.
export const notification = sqliteTable(
	'notification',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		publicationId: versPublication(),
		commentaireId: integer('commentaire_id').references(() => commentaire.id, { onDelete: 'cascade' }),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le'),
		// Une relance des convoqués : qui l'a faite (la ligne de la cloche le nomme). Vide pour une publication ou un commentaire.
		relancePar: integer('relance_par').references(() => personne.id),
		// 1 : la personne est mentionnée (@) dans la publication ou le commentaire ; la ligne garde qui a déjà été prévenu.
		mention: integer('mention').notNull().default(0)
	},
	(t) => [index('notification_personne').on(t.personneId, t.lueLe), index('notification_publication').on(t.publicationId)]
);

// Un appareil où la personne a activé les notifications (Web Push). Un même appareil n'est abonné qu'une fois.
export const abonnementPush = sqliteTable(
	'abonnement_push',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		endpoint: text('endpoint').notNull().unique(),
		p256dh: text('p256dh').notNull(),
		auth: text('auth').notNull(),
		appareil: text('appareil').notNull().default(''),
		creeLe: text('cree_le').notNull()
	},
	(t) => [index('abonnement_push_personne').on(t.personneId)]
);

// Ce que la personne a coupé au téléphone : « tout », « mur:<clé> » ou « conversation:<id> ».
export const coupure = sqliteTable('coupure', { personneId: versPersonne(), lieu: text('lieu').notNull() }, (t) => [primaryKey({ columns: [t.personneId, t.lieu] })]);

// La file des envois au téléphone, vidée par lots (dès le geste, puis au réveil). `donnees` : JSON { titre, texte, url, tag }.
// Un lot réserve ses lignes (`jeton`, `reservee_le` en heure UTC, `essais`) et ne les retire qu'une fois parti : coupé en route, il est repris.
export const envoiPush = sqliteTable('envoi_push', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	abonnementId: integer('abonnement_id')
		.notNull()
		.references(() => abonnementPush.id, { onDelete: 'cascade' }),
	donnees: text('donnees').notNull(),
	creeLe: text('cree_le').notNull(),
	jeton: text('jeton'),
	reserveeLe: text('reservee_le'),
	essais: integer('essais').notNull().default(0)
});

// Réservations (reservations.ts). Une ressource est gérée par un rôle ou par un comité, jamais les deux.
// `stock` : pour une ressource prise par jours ; vide pour un créneau. `retiree_le` : date de retrait, vide tant qu'elle sert.
export const ressource = sqliteTable(
	'ressource',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		nom: text('nom').notNull(),
		forme: text('forme', { enum: FORMES_RESSOURCE }).notNull(),
		stock: integer('stock'),
		icone: text('icone').notNull(),
		ouverteReserve: integer('ouverte_reserve').notNull().default(0),
		gereeParResponsabiliteId: integer('geree_par_responsabilite_id').references(() => responsabilite.id),
		gereeParComiteId: integer('geree_par_comite_id').references(() => comite.id),
		retireeLe: text('retiree_le'),
		creeLe: text('cree_le').notNull()
	},
	() => [
		check('ressource_forme', checkDans('forme', FORMES_RESSOURCE)),
		check('ressource_ouverte_reserve', sql`${sql.identifier('ouverte_reserve')} IN (0, 1)`),
		check('ressource_gestionnaire', sql`(${sql.identifier('geree_par_responsabilite_id')} IS NULL) <> (${sql.identifier('geree_par_comite_id')} IS NULL)`),
		check('ressource_stock', sql`(${sql.identifier('forme')} = 'jours') = (${sql.identifier('stock')} IS NOT NULL)`)
	]
);

// Jours « AAAA-MM-JJ » inclus pour une ressource prise par jours ; « AAAA-MM-JJTHH:MM », fin exclue, pour un créneau (heure de Paris).
// `nom_demandeur`, `telephone` : saisis par le compte partagé de la réserve citoyenne. `tranchee_par` : format du journal.
export const reservation = sqliteTable(
	'reservation',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		ressourceId: integer('ressource_id')
			.notNull()
			.references(() => ressource.id),
		personneId: versPersonne(),
		nomDemandeur: text('nom_demandeur'),
		telephone: text('telephone'),
		debut: text('debut').notNull(),
		fin: text('fin').notNull(),
		quantite: integer('quantite').notNull().default(1),
		mot: text('mot'),
		etat: text('etat', { enum: ETATS_RESERVATION }).notNull(),
		creeLe: text('cree_le').notNull(),
		trancheePar: text('tranchee_par'),
		trancheeLe: text('tranchee_le'),
		motif: text('motif')
	},
	(t) => [check('reservation_etat', checkDans('etat', ETATS_RESERVATION)), index('reservation_ressource').on(t.ressourceId, t.etat, t.debut), index('reservation_personne').on(t.personneId)]
);

// Ce que le demandeur apprend d'un gestionnaire (accord, refus, annulation) : sa ligne dans la cloche.
export const avisReservation = sqliteTable(
	'avis_reservation',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		reservationId: integer('reservation_id')
			.notNull()
			.references(() => reservation.id, { onDelete: 'cascade' }),
		quoi: text('quoi', { enum: AVIS_RESERVATION }).notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le')
	},
	(t) => [check('avis_reservation_quoi', checkDans('quoi', AVIS_RESERVATION)), index('avis_reservation_personne').on(t.personneId, t.lueLe)]
);

// Planning de l'année (planning/annee.ts). `ordre` : JSON, identifiants des équipes dans l'ordre du roulement, la première tient la première semaine.
// `publiee_le` nul : l'année n'est pas encore visible des agents.
// `horaires` : JSON des horaires de garde de l'année (relève, fin, semaine) ; vide, ceux du centre (centre.ts).
export const anneePlanning = sqliteTable('annee_planning', {
	annee: integer('annee').primaryKey(),
	ordre: text('ordre').notNull().default('[]'),
	publieeLe: text('publiee_le'),
	horaires: text('horaires')
});

// Une semaine dont le chef a changé l'équipe, désignée par son jour de relève.
export const semaineChangee = sqliteTable('semaine_changee', {
	debut: text('debut').primaryKey(),
	equipeId: integer('equipe_id')
		.notNull()
		.references(() => equipe.id)
});

// `convoques` : JSON, « tous » ou identifiants d'équipes. `publication_id` : son annonce sur « Le centre », une fois publiée (tâche de nuit).
export const manoeuvre = sqliteTable(
	'manoeuvre',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		debut: text('debut').notNull(),
		// Même jour que le début ; vide pour une manœuvre saisie avant l'heure de fin : elle dure alors 3 h.
		fin: text('fin'),
		theme: text('theme').notNull(),
		lieu: text('lieu').notNull(),
		convoques: text('convoques').notNull(),
		petitDejeuner: integer('petit_dejeuner').notNull().default(0),
		annuleeLe: text('annulee_le'),
		publicationId: integer('publication_id').references(() => publication.id, { onDelete: 'set null' }),
		relanceLe: text('relance_le'),
		// Annoncée sur « Le centre » : jamais une seconde fois, même si la publication est supprimée.
		annonceeLe: text('annoncee_le')
	},
	(t) => [check('manoeuvre_petit_dejeuner', sql`${sql.identifier('petit_dejeuner')} IN (0, 1)`), index('manoeuvre_debut').on(t.debut), index('manoeuvre_publication').on(t.publicationId)]
);

export const vacancesScolaires = sqliteTable('vacances_scolaires', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	nom: text('nom').notNull(),
	debut: text('debut').notNull(),
	fin: text('fin').notNull()
});

// Qui a tenu Noël et le Nouvel An les années passées (saisi par le chef), pour le tour des fêtes.
export const gardeFete = sqliteTable(
	'garde_fete',
	{
		annee: integer('annee').notNull(),
		fete: text('fete', { enum: FETES }).notNull(),
		equipeId: integer('equipe_id')
			.notNull()
			.references(() => equipe.id)
	},
	(t) => [primaryKey({ columns: [t.annee, t.fete] }), check('garde_fete_fete', checkDans('fete', FETES))]
);

// Une fête du centre (Sainte-Barbe, méchoui de l'Amicale) : pendant ces heures, l'équipe choisie tient l'astreinte à la place
// de celle du roulement (planning/fetes.ts). Au plus 24 h, jamais deux fêtes en même temps. `cree_par` : nom de l'auteur.
export const feteCentre = sqliteTable(
	'fete_centre',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		nom: text('nom').notNull(),
		debut: text('debut').notNull(),
		fin: text('fin').notNull(),
		equipeId: integer('equipe_id')
			.notNull()
			.references(() => equipe.id),
		creePar: text('cree_par').notNull(),
		creeLe: text('cree_le').notNull()
	},
	(t) => [index('fete_centre_debut').on(t.debut)]
);

// Qui a tenu une fête du centre les années passées (saisi par le chef), pour son tour. `nom` : celui de la fête.
export const gardeFeteCentre = sqliteTable(
	'garde_fete_centre',
	{
		annee: integer('annee').notNull(),
		nom: text('nom').notNull(),
		equipeId: integer('equipe_id')
			.notNull()
			.references(() => equipe.id)
	},
	(t) => [primaryKey({ columns: [t.annee, t.nom] })]
);

// La clé secrète du lien d'agenda d'une personne : la changer invalide l'ancien lien.
export const cleAgenda = sqliteTable('cle_agenda', {
	personneId: integer('personne_id')
		.primaryKey()
		.references(() => personne.id),
	cle: text('cle').notNull(),
	creeLe: text('cree_le').notNull()
});

// Aptitudes du centre (aptitudes.ts) : `controlee`, vérifiée lors d'un remplacement. `retiree_le` : plus proposée, gardée pour l'historique.
export const aptitude = sqliteTable(
	'aptitude',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		nom: text('nom').notNull().unique(),
		controlee: integer('controlee').notNull().default(0),
		ordre: integer('ordre').notNull(),
		retireeLe: text('retiree_le')
	},
	() => [check('aptitude_controlee', sql`${sql.identifier('controlee')} IN (0, 1)`)]
);

// L'aptitude d'un agent, datée ; sans expiration, elle vaut tant qu'on ne la retire pas.
export const aptitudeAgent = sqliteTable(
	'aptitude_agent',
	{
		personneId: versPersonne(),
		aptitudeId: integer('aptitude_id')
			.notNull()
			.references(() => aptitude.id),
		obtenueLe: text('obtenue_le').notNull(),
		expireLe: text('expire_le')
	},
	(t) => [primaryKey({ columns: [t.personneId, t.aptitudeId] })]
);

// Remplacements (remplacements/). `periodes` : JSON [{ debut, fin }] du demandeur ; `periodes_cible` : celles du collègue (échange).
// Échange de manœuvre : `manoeuvre_id` (celle du demandeur) contre `manoeuvre_cible_id`. `debut` : le premier début, où la demande expire.
// `equipe_id` : l'équipe dont le chef valide. `manque` : JSON, aptitudes contrôlées manquantes notées à l'acceptation.
export const demandeRemplacement = sqliteTable(
	'demande_remplacement',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		genre: text('genre', { enum: GENRES_DEMANDE }).notNull(),
		demandeurId: integer('demandeur_id')
			.notNull()
			.references(() => personne.id),
		cibleId: integer('cible_id').references(() => personne.id),
		periodes: text('periodes').notNull().default('[]'),
		periodesCible: text('periodes_cible'),
		manoeuvreId: integer('manoeuvre_id').references(() => manoeuvre.id),
		manoeuvreCibleId: integer('manoeuvre_cible_id').references(() => manoeuvre.id),
		equipeId: integer('equipe_id').references(() => equipe.id),
		debut: text('debut').notNull(),
		mot: text('mot'),
		etat: text('etat', { enum: ETATS_DEMANDE }).notNull(),
		remplacantId: integer('remplacant_id').references(() => personne.id),
		manque: text('manque'),
		creeLe: text('cree_le').notNull(),
		accepteeLe: text('acceptee_le'),
		trancheePar: text('tranchee_par'),
		trancheeLe: text('tranchee_le'),
		motif: text('motif'),
		relanceLe: text('relance_le'),
		// 1 : remplacement court, de 2 ou 3 h dans l'astreinte du jour (décision 0039). Vide sinon.
		court: integer('court'),
		// 1 : remplacement sur un créneau, début et fin libres dans ses astreintes (décision 0050). Vide sinon.
		creneau: integer('creneau'),
		// Une partie prise d'une demande (décision 0055) : la demande d'origine, qui ne garde dans `periodes` que le reste.
		origineId: integer('origine_id').references((): AnySQLiteColumn => demandeRemplacement.id),
		// Sur la demande d'origine, dès la première partie prise : ses périodes telles que demandées (JSON).
		periodesDemandees: text('periodes_demandees'),
		// Envoyée à plusieurs collègues cochés (décision 0057) : leurs identifiants (JSON). Vide pour tous ou un seul collègue.
		choisis: text('choisis'),
		// Une demande au chef, sans remplaçant : partir d'une garde, quitter ou rejoindre une manœuvre (AU_CHEF, vérifié par le code :
		// une liste figée obligerait à reconstruire la table, visée par des clés en cascade). Vide pour les autres demandes.
		auChef: text('au_chef', { enum: AU_CHEF }),
		// Le motif d'un départ (RAISONS_DEPART), vu du seul demandeur et des chefs ; sa précision va dans `mot`.
		raison: text('raison')
	},
	(t) => [
		check('demande_remplacement_genre', checkDans('genre', GENRES_DEMANDE)),
		check('demande_remplacement_etat', checkDans('etat', ETATS_DEMANDE)),
		index('demande_remplacement_etat').on(t.etat, t.debut),
		index('demande_remplacement_demandeur').on(t.demandeurId),
		index('demande_remplacement_origine').on(t.origineId)
	]
);

// Qui a reçu la demande (le collègue visé, ou les disponibles) ; `refuse_le` : il l'a écartée.
export const destinataireRemplacement = sqliteTable(
	'destinataire_remplacement',
	{
		demandeId: integer('demande_id')
			.notNull()
			.references(() => demandeRemplacement.id, { onDelete: 'cascade' }),
		personneId: versPersonne(),
		refuseLe: text('refuse_le')
	},
	(t) => [primaryKey({ columns: [t.demandeId, t.personneId] }), index('destinataire_remplacement_personne').on(t.personneId)]
);

// Ce qu'une personne apprend d'une demande : sa ligne dans la cloche.
export const avisRemplacement = sqliteTable(
	'avis_remplacement',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		demandeId: integer('demande_id')
			.notNull()
			.references(() => demandeRemplacement.id, { onDelete: 'cascade' }),
		quoi: text('quoi', { enum: AVIS_REMPLACEMENT }).notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le'),
		// Les périodes dont parle l'avis (JSON), notées à l'écriture : celles de la demande peuvent changer ensuite (décision 0055).
		periodes: text('periodes')
	},
	(t) => [check('avis_remplacement_quoi', checkDans('quoi', AVIS_REMPLACEMENT)), index('avis_remplacement_personne').on(t.personneId, t.lueLe)]
);

// Règles d'armement (armement.ts) : une seule ligne, `valeur` JSON { engins, niveaux }. Absente : les règles par défaut.
export const reglageArmement = sqliteTable('reglage_armement', {
	id: integer('id').primaryKey(),
	valeur: text('valeur').notNull()
});

// L'écusson du centre (ecusson.ts) : une seule ligne, l'image dans la base des photos. Absente : pas d'écusson, l'appli reste sans.
export const ecusson = sqliteTable('ecusson', {
	id: integer('id').primaryKey(),
	photoId: integer('photo_id').notNull(),
	modifieLe: text('modifie_le').notNull()
});

// L'été d'une année (planning/ete.ts) : `debut` et `fin`, jours de relève de la première et de la dernière semaine.
// Ouvert par le chef : les agents donnent leurs vacances jusqu'à `date_limite`. `publiee_le` : la répartition est visible.
export const ete = sqliteTable('ete', {
	annee: integer('annee').primaryKey(),
	debut: text('debut').notNull(),
	fin: text('fin').notNull(),
	dateLimite: text('date_limite').notNull(),
	publieeLe: text('publiee_le'),
	rappelMoisLe: text('rappel_mois_le'),
	rappelSemaineLe: text('rappel_semaine_le')
});

// La réponse d'un agent pour l'été : `tout_ete`, disponible tout l'été ; sinon ses vacances sont dans vacances_agent.
export const reponseEte = sqliteTable(
	'reponse_ete',
	{
		annee: integer('annee').notNull(),
		personneId: versPersonne(),
		toutEte: integer('tout_ete').notNull().default(0),
		modifieeLe: text('modifiee_le').notNull()
	},
	(t) => [primaryKey({ columns: [t.annee, t.personneId] }), check('reponse_ete_tout_ete', sql`${sql.identifier('tout_ete')} IN (0, 1)`)]
);

export const vacancesAgent = sqliteTable(
	'vacances_agent',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		annee: integer('annee').notNull(),
		debut: text('debut').notNull(),
		fin: text('fin').notNull()
	},
	(t) => [index('vacances_agent_annee').on(t.annee, t.personneId)]
);

// Une plage de l'été (nuit de semaine, 24 h de week-end ou de férié) : les écarts à l'équipe de base de la semaine,
// en JSON d'identifiants : `ajoutes` (renforts), `retires` (vacances, ou retirés par le chef).
export const plageEte = sqliteTable(
	'plage_ete',
	{
		debut: text('debut').primaryKey(),
		fin: text('fin').notNull(),
		annee: integer('annee').notNull(),
		ajoutes: text('ajoutes').notNull().default('[]'),
		retires: text('retires').notNull().default('[]')
	},
	(t) => [index('plage_ete_annee').on(t.annee)]
);

// La cloche de l'été.
export const avisEte = sqliteTable(
	'avis_ete',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		quoi: text('quoi', { enum: AVIS_ETE }).notNull(),
		texte: text('texte').notNull(),
		url: text('url').notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le')
	},
	(t) => [check('avis_ete_quoi', checkDans('quoi', AVIS_ETE)), index('avis_ete_personne').on(t.personneId, t.lueLe)]
);

// Engins et fiches. Le type porte la fiche ; la fiche d'un type est sa dernière version.
export const typeEngin = sqliteTable('type_engin', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	nom: text('nom').notNull().unique(),
	ordre: integer('ordre').notNull()
});

// Une version pas encore utilisée par une prise de garde se réécrit sur place ; une version utilisée reste telle quelle.
export const ficheVersion = sqliteTable(
	'fiche_version',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		typeId: integer('type_id')
			.notNull()
			.references(() => typeEngin.id),
		numero: integer('numero').notNull(),
		auteur: text('auteur').notNull(),
		creeLe: text('cree_le').notNull(),
		utilisee: integer('utilisee').notNull().default(0)
	},
	(t) => [uniqueIndex('fiche_version_type_numero').on(t.typeId, t.numero), check('fiche_version_utilisee', sql`${sql.identifier('utilisee')} IN (0, 1)`)]
);

// `ref` : la même zone ou le même élément d'une version à l'autre (anomalies, fichier).
export const ficheZone = sqliteTable(
	'fiche_zone',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		versionId: integer('version_id')
			.notNull()
			.references(() => ficheVersion.id),
		ref: integer('ref').notNull(),
		nom: text('nom').notNull(),
		ordre: integer('ordre').notNull(),
		// Les rôles prévenus d'une anomalie de la zone (identifiants, en JSON) ; rien : ceux qui traitent les anomalies.
		prevenir: text('prevenir')
	},
	(t) => [uniqueIndex('fiche_zone_version_ref').on(t.versionId, t.ref)]
);

export const ficheElement = sqliteTable(
	'fiche_element',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		versionId: integer('version_id')
			.notNull()
			.references(() => ficheVersion.id),
		zoneId: integer('zone_id')
			.notNull()
			.references(() => ficheZone.id),
		ref: integer('ref').notNull(),
		libelle: text('libelle').notNull(),
		// Rien : présent ou manquant ; un nombre : la quantité attendue.
		quantite: integer('quantite'),
		ordre: integer('ordre').notNull()
	},
	(t) => [uniqueIndex('fiche_element_version_ref').on(t.versionId, t.ref), check('fiche_element_quantite', sql`${sql.identifier('quantite')} IS NULL OR ${sql.identifier('quantite')} >= 1`)]
);

export const engin = sqliteTable(
	'engin',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		nom: text('nom').notNull(),
		immatriculation: text('immatriculation'),
		typeId: integer('type_id')
			.notNull()
			.references(() => typeEngin.id),
		situation: text('situation', { enum: SITUATIONS_ENGIN }).notNull().default('centre'),
		// Prêté : le centre qui le prête.
		provenance: text('provenance'),
		etat: text('etat', { enum: ETATS_ENGIN }).notNull().default('disponible'),
		partiLe: text('parti_le'),
		creeLe: text('cree_le').notNull()
	},
	() => [
		check('engin_situation', checkDans('situation', SITUATIONS_ENGIN)),
		check('engin_etat', checkDans('etat', ETATS_ENGIN)),
		check('engin_provenance', sql`${sql.identifier('situation')} <> 'prete' OR ${sql.identifier('provenance')} IS NOT NULL`),
		check('engin_parti', sql`(${sql.identifier('situation')} = 'parti') = (${sql.identifier('parti_le')} IS NOT NULL)`)
	]
);

// Une prise de garde : un engin, une relève (moment de prise d'astreinte, « AAAA-MM-JJTHH:MM »), la version de fiche suivie.
// `saisie` : JSON du brouillon (zones vues, écarts, anomalies retrouvées, participants). `compteur` : garde contre deux écritures croisées.
export const priseGarde = sqliteTable(
	'prise_garde',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		enginId: integer('engin_id')
			.notNull()
			.references(() => engin.id),
		releve: text('releve').notNull(),
		versionId: integer('version_id')
			.notNull()
			.references(() => ficheVersion.id),
		// L'équipe d'astreinte de la relève, d'après le planning publié.
		equipeId: integer('equipe_id').references(() => equipe.id),
		etat: text('etat', { enum: ETATS_PRISE }).notNull().default('en_cours'),
		saisie: text('saisie').notNull().default('{}'),
		compteur: integer('compteur').notNull().default(0),
		commenceePar: integer('commencee_par')
			.notNull()
			.references(() => personne.id),
		commenceeLe: text('commencee_le').notNull(),
		modifieePar: integer('modifiee_par')
			.notNull()
			.references(() => personne.id),
		modifieeLe: text('modifiee_le').notNull(),
		valideeLe: text('validee_le'),
		// Après la validation : participants modifiés, réouverture, demande de réouverture (qui, quand, motif), en JSON.
		traces: text('traces').notNull().default('{}')
	},
	(t) => [
		uniqueIndex('prise_garde_engin_releve').on(t.enginId, t.releve),
		check('prise_garde_etat', checkDans('etat', ETATS_PRISE)),
		check('prise_garde_validee', sql`(${sql.identifier('etat')} = 'validee') = (${sql.identifier('validee_le')} IS NOT NULL)`)
	]
);

// Un écart relevé à la prise (le lot anomalies y ajoutera le suivi). `ref` : l'élément de la fiche, d'une version à l'autre ;
// zone et libellé recopiés pour rester lisibles si la fiche change. `photoId` : dans la base des photos.
export const anomalie = sqliteTable(
	'anomalie',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		enginId: integer('engin_id')
			.notNull()
			.references(() => engin.id),
		ref: integer('ref'),
		zone: text('zone').notNull(),
		libelle: text('libelle').notNull(),
		genre: text('genre', { enum: GENRES_ECART }).notNull(),
		manque: integer('manque'),
		note: text('note'),
		photoId: integer('photo_id'),
		priseId: integer('prise_id').references(() => priseGarde.id),
		signaleePar: integer('signalee_par')
			.notNull()
			.references(() => personne.id),
		signaleeLe: text('signalee_le').notNull(),
		closePar: integer('close_par').references(() => personne.id),
		closeLe: text('close_le'),
		closePriseId: integer('close_prise_id').references(() => priseGarde.id),
		// Le suivi (lot C) : colonnes ajoutées, valeurs vérifiées par le socle (anomalies.ts).
		etape: text('etape', { enum: ETAPES_ANOMALIE }).notNull().default('signalee'),
		motifAttente: text('motif_attente', { enum: MOTIFS_ATTENTE }),
		priseEnChargePar: integer('prise_en_charge_par').references(() => personne.id),
		// 1 : l'engin a été rendu indisponible depuis cette anomalie.
		bloquante: integer('bloquante').notNull().default(0)
	},
	(t) => [
		index('anomalie_engin').on(t.enginId, t.closeLe),
		check('anomalie_genre', checkDans('genre', GENRES_ECART)),
		check('anomalie_manque', sql`${sql.identifier('manque')} IS NULL OR ${sql.identifier('manque')} >= 1`)
	]
);

// L'historique d'une anomalie : chaque geste du suivi, qui, quand, et un texte (motif, ce qui a été fait).
export const anomalieSuivi = sqliteTable(
	'anomalie_suivi',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		anomalieId: integer('anomalie_id')
			.notNull()
			.references(() => anomalie.id),
		quoi: text('quoi', { enum: SUIVIS_ANOMALIE }).notNull(),
		texte: text('texte'),
		par: integer('par')
			.notNull()
			.references(() => personne.id),
		le: text('le').notNull(),
		// Propre à chaque geste : reconnaît sa ligne d'historique (deux envois du même geste ne s'écrivent qu'une fois).
		jeton: text('jeton')
	},
	(t) => [index('anomalie_suivi_anomalie').on(t.anomalieId), check('anomalie_suivi_quoi', checkDans('quoi', SUIVIS_ANOMALIE))]
);

// La cloche des anomalies : signalement, changement d'étape, indisponibilité.
export const avisAnomalie = sqliteTable(
	'avis_anomalie',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		titre: text('titre').notNull(),
		texte: text('texte').notNull(),
		url: text('url').notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le')
	},
	(t) => [index('avis_anomalie_personne').on(t.personneId, t.lueLe)]
);

// Demandes aux référents : une demande en texte libre à un rôle qui en reçoit (`responsabilite.demandes`). `etape` : une étape fixe,
// ou l'identifiant d'une étape intermédiaire du rôle ; `question` : posée, ou répondue (en attente du référent) ; `prisePar` : qui la suit ;
// `mot` : le mot de fin (facultatif pour la dernière étape, obligatoire pour un refus) ; `finLe` : la conservation compte de là.
export const demandeReferent = sqliteTable(
	'demande_referent',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		responsabiliteId: integer('responsabilite_id')
			.notNull()
			.references(() => responsabilite.id),
		demandeurId: integer('demandeur_id')
			.notNull()
			.references(() => personne.id),
		texte: text('texte').notNull(),
		etape: text('etape').notNull().default('demandee'),
		question: text('question', { enum: QUESTIONS_DEMANDE }),
		prisePar: integer('prise_par').references(() => personne.id),
		mot: text('mot'),
		creeLe: text('cree_le').notNull(),
		majLe: text('maj_le').notNull(),
		finLe: text('fin_le'),
		// Une demande d'habillement reprise (migration 0036) : son numéro d'origine, pour retrouver les anciennes adresses.
		// Sans clé étrangère : l'ancienne table est supprimée (migration 0038).
		habillementId: integer('habillement_id')
	},
	(t) => [
		uniqueIndex('demande_referent_habillement').on(t.habillementId),
		index('demande_referent_demandeur').on(t.demandeurId),
		index('demande_referent_role').on(t.responsabiliteId, t.finLe),
		index('demande_referent_fin').on(t.finLe),
		check('demande_referent_etape', sql`${checkDans('etape', ETAPES_FIXES_DEMANDE)} OR ${sql.identifier('etape')} GLOB 'e?*'`),
		check('demande_referent_question', sql`${sql.identifier('question')} IS NULL OR ${checkDans('question', QUESTIONS_DEMANDE)}`)
	]
);

// Le fil d'une demande : questions, réponses, précisions, changements d'étape, reprises ; dans l'ordre. `etape` : l'étape atteinte
// (« etape », « fin »), et `nomEtape` son nom, suivi quand l'étape est renommée et gardé quand elle est retirée.
export const filDemandeReferent = sqliteTable(
	'fil_demande_referent',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		demandeId: integer('demande_id')
			.notNull()
			.references(() => demandeReferent.id),
		quoi: text('quoi', { enum: FIL_DEMANDE }).notNull(),
		etape: text('etape'),
		nomEtape: text('nom_etape'),
		texte: text('texte'),
		par: integer('par')
			.notNull()
			.references(() => personne.id),
		le: text('le').notNull(),
		// Propre à chaque envoi : reconnaît sa ligne (deux gestes au même instant : un seul s'écrit).
		jeton: text('jeton')
	},
	(t) => [index('fil_demande_referent_demande').on(t.demandeId), check('fil_demande_referent_quoi', checkDans('quoi', FIL_DEMANDE))]
);

// La cloche des demandes aux référents : nouvelle demande, question, réponse, changement d'étape.
export const avisDemandeReferent = sqliteTable(
	'avis_demande_referent',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		titre: text('titre').notNull(),
		texte: text('texte').notNull(),
		url: text('url').notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le')
	},
	(t) => [index('avis_demande_referent_personne').on(t.personneId, t.lueLe)]
);

// La cloche d'une nomination : l'agent nommé à un rôle, à la main (fiche, Nominations).
export const avisNomination = sqliteTable(
	'avis_nomination',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		titre: text('titre').notNull(),
		texte: text('texte').notNull(),
		url: text('url').notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le')
	},
	(t) => [index('avis_nomination_personne').on(t.personneId, t.lueLe)]
);

// Un collègue souhaite son anniversaire à un agent, le jour même : une fois par collègue. C'est aussi la ligne de la cloche
// de l'agent fêté. Effacé la nuit suivante (décision 0033).
export const souhaitAnniversaire = sqliteTable(
	'souhait_anniversaire',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		auteurId: integer('auteur_id')
			.notNull()
			.references(() => personne.id),
		jour: text('jour').notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le')
	},
	(t) => [uniqueIndex('souhait_anniversaire_unique').on(t.personneId, t.jour, t.auteurId)]
);

// Les paliers d'ancienneté du centre (anciennete.ts) : une seule ligne, `paliers` JSON (années, croissantes). Absente : tous les 5 ans.
export const reglageAnciennete = sqliteTable('reglage_anciennete', {
	id: integer('id').primaryKey(),
	paliers: text('paliers').notNull()
});

// Les durées proposées au remplacement court (remplacements/court.ts) : une seule ligne, `durees` JSON (heures, croissantes). Absente : 2 et 3 h.
export const reglageCourt = sqliteTable('reglage_court', {
	id: integer('id').primaryKey(),
	durees: text('durees').notNull()
});

// La cloche de l'ancienneté : un collègue félicite l'agent pour son palier (`auteur_id`), ou l'appli prévient le chef et l'adjoint
// d'un palier dans 30 jours (`auteur_id` vide). `agent_id` : l'agent du palier ; `jour` : la date du palier.
// Une félicitation par collègue et par palier ; effacée la nuit suivante, comme un souhait (décision 0047).
export const avisAnciennete = sqliteTable(
	'avis_anciennete',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		agentId: integer('agent_id')
			.notNull()
			.references(() => personne.id),
		auteurId: integer('auteur_id').references(() => personne.id),
		annees: integer('annees').notNull(),
		jour: text('jour').notNull(),
		titre: text('titre').notNull(),
		texte: text('texte').notNull(),
		url: text('url').notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le')
	},
	(t) => [uniqueIndex('avis_anciennete_unique').on(t.personneId, t.agentId, t.annees, t.auteurId), index('avis_anciennete_personne').on(t.personneId, t.lueLe)]
);

// Tables de connexion (Better Auth), dans la même base.
export * from './schema-auth.ts';

// Météo et vigilance (meteo.ts) : le dernier relevé de chaque source, « meteo » (Open-Meteo) ou « vigilance » (Météo-France). `donnees` : JSON.
export const releve = sqliteTable('releve', {
	cle: text('cle').primaryKey(),
	donnees: text('donnees').notNull(),
	majLe: text('maj_le').notNull()
});

// Armement des gardes (décision 0052) : l'état de chaque morceau de garde des 7 prochains jours, recalculé à l'écriture et au réveil.
// Un morceau : une part de tranche (nuit, 24 h) où les présents ne changent pas. `manque` : les postes du témoin restés vides (JSON) ;
// `candidats` : qui peut venir en renfort (JSON d'identifiants).
export const gardeArmement = sqliteTable(
	'garde_armement',
	{
		debut: text('debut').primaryKey(),
		fin: text('fin').notNull(),
		tranche: text('tranche').notNull(),
		trancheFin: text('tranche_fin').notNull(),
		equipeId: integer('equipe_id'),
		arme: integer('arme').notNull(),
		manque: text('manque').notNull(),
		candidats: text('candidats').notNull(),
		calculeLe: text('calcule_le').notNull()
	},
	(t) => [index('garde_armement_tranche').on(t.tranche)]
);

// Une tranche non armée dont les chefs ont été prévenus : une seule urgence tant qu'elle le reste.
export const alerteGarde = sqliteTable('alerte_garde', {
	tranche: text('tranche').primaryKey(),
	fin: text('fin').notNull(),
	creeLe: text('cree_le').notNull()
});

// « Je peux venir » : un agent propose de venir en renfort sur un morceau non armé ; confirmé, il compte dans les présents.
export const renfortGarde = sqliteTable(
	'renfort_garde',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		debut: text('debut').notNull(),
		fin: text('fin').notNull(),
		tranche: text('tranche').notNull(),
		trancheFin: text('tranche_fin').notNull(),
		equipeId: integer('equipe_id'),
		etat: text('etat', { enum: ETATS_RENFORT }).notNull(),
		creeLe: text('cree_le').notNull(),
		trancheePar: text('tranchee_par'),
		trancheeLe: text('tranchee_le')
	},
	// Un seul renfort en cours par agent et par morceau : deux « Je peux venir » à la même seconde n'en font pas deux.
	(t) => [check('renfort_garde_etat', checkDans('etat', ETATS_RENFORT)), index('renfort_garde_debut').on(t.debut), index('renfort_garde_personne').on(t.personneId), uniqueIndex('renfort_garde_en_cours').on(t.personneId, t.debut).where(sql`etat in ('propose', 'confirme')`)]
);

// La ligne de la cloche des avis d'armement (gardes non armées, renforts).
export const avisArmement = sqliteTable(
	'avis_armement',
	{
		id: integer('id').primaryKey({ autoIncrement: true }),
		personneId: versPersonne(),
		titre: text('titre').notNull(),
		texte: text('texte').notNull(),
		url: text('url').notNull(),
		creeLe: text('cree_le').notNull(),
		lueLe: text('lue_le')
	},
	(t) => [index('avis_armement_personne').on(t.personneId, t.lueLe)]
);
