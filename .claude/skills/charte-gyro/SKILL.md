---
name: charte-gyro
description: Charte graphique de Gyro Caserne. À lire avant de créer ou de modifier un écran, un composant ou un style de l'appli (apps/web), même pour un petit ajout : couleurs, cartes, titres, boutons, champs, icônes, mouvement, textes. Dit ce qui fait l'identité de l'appli et ce qui la ferait ressembler à une interface générée.
---

# Charte de Gyro Caserne

Décision : [0026](../../../docs/decisions/0026-refonte-ui-2.md) (direction B). Détail technique : [`docs/technique/interface.md`](../../../docs/technique/interface.md).

Une appli de caserne, sobre et lisible, qui se tient au téléphone d'abord. Son caractère tient en quelques éléments : on n'en ajoute pas d'autres.

Pour écrire un écran : regarder d'abord un écran modèle (en bas), suivre les règles, puis vérifier.

## L'identité

- L'en-tête anthracite, « GYRO CASERNE » en Barlow Condensed, et la fine bande de marquage jaune et rouge dessous.
- Barlow Condensed pour les titres, Barlow pour le texte.
- La plaque d'astreinte (`CarteAstreinte`, l'encart en tête de l'accueil et du planning) : un à-plat de la couleur de l'équipe, le grand compte à rebours.
- La tuile de date (jour, numéro, mois).
- Gyro, seulement sur l'accueil, la connexion, les écrans vides et les réussites.
- Les couleurs d'équipe, qui viennent du centre (`centres/<id>/centre.ts`), avec le texte noir ou blanc choisi par `encreSur`.
- L'écusson du centre, s'il en a déposé un (Réglages) : à la connexion, au-dessus du titre, et en petit dans l'en-tête, devant le nom du centre. Nulle part ailleurs, jamais dans le dépôt ([0027](../../../docs/decisions/0027-ecusson-du-centre.md)). Sans écusson, l'en-tête et la connexion restent tels quels.

## Les règles

Chaque règle vérifiable est gardée par un test (`apps/web/src/formes.test.ts`, `jetons.test.ts`). Un test qui échoue dit pourquoi : on corrige l'écran, pas le test.

**Valeurs.** Couleurs, tailles de texte (`--texte-12` à `--texte-30`), espacements (`--espace-4` à `--espace-48`), rayons, largeurs de page (`--largeur-lecture`, `--largeur-liste`, `--largeur-page`), courbes et durées : toujours un jeton d'`apps/web/src/app.css`, jamais une valeur écrite dans un écran.

**Page.** Chaque écran a sa `.page` en colonne, avec la largeur qui lui va : `--largeur-lecture` pour un formulaire ou une fiche, `--largeur-liste` pour une liste, `--largeur-page` pour un tableau de bord. Une page étroite est centrée (`margin-inline: auto`), sauf dans une colonne flexible (pages filles des réglages).

**Surfaces.**
- Fond gris clair, cartes blanches et plates : ni ombre, ni bord fin, ni dégradé (seule la bande de marquage en est un). Seul trait admis : le séparateur fin entre les lignes d'une carte.
- Une carte par groupe de lignes (`ListeRangees`, `.lignes`) ; des sections qui se suivent forment une seule carte (`.pile`). Jamais une carte par ligne.
- Aucune bande ni trait de couleur sur un côté. Seule exception : la citation d'un message. Une équipe se dit par un carré de couleur et son nom.

**Titres.** Un vrai titre en Barlow Condensed (`.titre-groupe`, `.rubrique`), à l'encre, sans majuscules espacées. Sous un titre, une phrase seulement si elle apprend quelque chose.

**Icônes.** À l'encre, sans tuile colorée, et seulement si elles distinguent quelque chose (type, rôle, comité, ressource). Sinon un visage, une date, ou rien.

**Insigne de grade.** `Insigne` (galons sur un carré noir, jetons `--insigne-*`), à côté du nom d'un agent, et seulement dans la liste des agents, sur sa fiche et dans « Comités et référents » : pas sur chaque visage ailleurs. Le grade reste écrit (alors l'insigne est `decoratif`) ; sinon l'insigne est nommé par le grade. Un grade inconnu n'en a pas ([0028](../../../docs/decisions/0028-insignes-de-grade.md)).

**États.** Une information se dit une fois.
- Un état durable : une `Pastille` (`ok`, `info`, `alerte`, `danger`, `neutre`), avec son mot.
- Une chose à traiter : le signe `alerte` de `Rangee` (à droite), avec le fait en sous-ligne.
- Jamais les deux pour la même chose. Le compteur d'un groupe (`compte` de `ListeRangees`) seulement s'il aide à décider (à traiter, non lus).
- `Rangee` : `valeur` pour un texte court à droite, `droite` pour une pastille ou des gestes ; pas les deux.

**Actions.**
- Rouge pour l'action courante de l'écran, une seule par zone : `Bouton` principal pour agir sur place dans un formulaire, `action` d'`EnTetePage` pour un lien vers un écran de saisie (« Écrire », « Réserver »).
- Un lien d'en-tête rare reste à côté du titre mais n'est pas rouge (`discrete: true` : « Préparer l'année »). Les gestes rares dans la page se rangent sous un bouton écrit, `<details class="plus">` (« Plus », « Gérer la zone »), où ils s'empilent en `Bouton` secondaire ou `.lien-secondaire`. Une carte d'un fil (une publication du mur) n'a pas de « Plus » : ses gestes restent visibles en petits boutons du style de « Commenter », sur la même ligne (« Répondre en privé », « Gérer », qui mène en bas de sa page de détail, à « Gérer la publication »).
- `grave` (contour rouge) pour ce qui est difficile à défaire, avec un libellé sans ambiguïté (« Dissoudre le comité ») et toujours une confirmation : un dépliage qui dit ce qui sera perdu, avec « Je confirme » (`confirmation=oui`), ou un `Panneau`. Jamais au premier appui, et jamais en vue d'emblée : sous `.plus` ou dans le détail.
- Un libellé d'action : un verbe à l'infinitif et son objet (« Signaler un manque »). Jamais « OK ». « Valider » seul seulement quand l'écran ne laisse aucun doute, la suite étant lue par les lecteurs d'écran (`.masque`).
- Boutons et liens d'action en rectangles arrondis ; la pilule est réservée aux états (pastilles, compteurs).
- Un choix entre quelques options : un bloc segmenté (`.segments`).
- Des filtres d'une liste : `.filtres-defilants` et `.filtre` d'`app.css` (agents, suivi du centre), une ligne qui défile et déborde jusqu'au bord de l'écran, pour qu'un filtre coupé montre la suite.
- Un réglage oui ou non : `Interrupteur`, une ligne pleine largeur, le libellé à gauche, la glissière à droite, sans contour de pilule ; toute la ligne se touche.
- Une plage d'heures sur une période (une partie d'un remplacement) : `Plage`, une barre sobre aux jetons, deux poignées qu'on fait glisser (cible de 44 px, trait d'encre, pas de pilule), chacune un curseur ARIA réglable au clavier, toujours doublée des deux champs Début et Fin à la minute. Pas d'animation : la poignée suit le doigt.

**Contrôles et composants.** Ceux d'`apps/web/src/lib/ui/` d'abord : `Bouton`, `Champ`, `Choix`, `ChoixRadio`, `Interrupteur`, `Plage`, `ChampPhoto`, `ListeRangees`, `Rangee`, `Carte`, `Pastille`, `Visage`, `TuileDate`, `Vide`, `EnTetePage`, `Retour`, `Groupe`, `BarreActions`, `Panneau` (`lib/planning`) ; les classes d'`app.css` : `.lignes`, `.pile`, `.segments`, `.filtres-defilants` et `.filtre`, `.plus`, `.repli`, `.lien-secondaire`, les cases à cocher. Les dates, heures et listes gardent le sélecteur du téléphone, avec le style commun. Jamais un contrôle refait à la main dans un écran.

**Vide.** `Vide` remplace la liste, pas l'en-tête : l'action principale reste en vue. Un titre court et ce à quoi l'écran servira. Gyro y est par défaut ; `gyro={false}` pour un vide secondaire (un onglet, un sous-groupe, une conversation à commencer). Un groupe vide se masque, sauf si l'on peut y ajouter quelque chose : alors une ligne `discret` le dit.

**Navigation.** Un retour `‹ Nom` au-dessus du titre (`Retour`). Un dépliage par le chevron de `.repli`. L'action d'un écran à côté de son titre.

**Ordinateur.** Trois largeurs de page ; une page étroite est centrée. Pas de colonne vide : une colonne seule prend la place. Un écran n'est fini que soigné aux deux tailles.

## Le mouvement

- Retour à l'appui (`scale(0.97)`, 160 ms), chevron de `.repli` qui tourne, contenu qui s'ouvre sans animation, panneaux qui glissent de leur bord (240 ms, `--courbe-tiroir`), fenêtres qui apparaissent : déjà posés par `app.css` et `Panneau`. Ne pas en ajouter d'autres sans raison.
- Rien sur la navigation entre pages, les onglets ni le clavier.
- `transform` et `opacity` seulement. Le survol sous `@media (hover: hover) and (pointer: fine)`.
- « Réduire les animations » coupe tout mouvement. Un décor qui bouge s'arrête seul (10 s au plus).
- Un écran d'urgence (alerte, départ en intervention) n'a ni mouvement ni humour.

## Les textes

Règles validées par le porteur le 21/11/2026. Elles valent pour les écrans, les notifications, les e-mails et les données saisies pour un centre (fiches, rôles, comités, fêtes).

- Français simple, phrases courtes.
- **Titre de page** : un nom, sans verbe ni ponctuation finale, majuscule au premier mot seulement (« Suivi du centre », « Me faire remplacer »).
- **Titre d'onglet** (`<title>`) : la page seule, sans le nom de l'appli (« Accueil », « Julie Martin », « FPT, prise du ven. 3 nov. »).
- **Titre de section ou de zone** : un nom simple qui dit où l'on est (« Dessus de cabine », « Tiroir rouge », « Mes demandes ») ; pas de numérotation, sauf une vraie suite d'étapes.
- **Libellé d'une ligne** : le nom de la chose, au plus court (« Masques FFP2 », « Julie Martin ») ; la quantité va dans sa colonne ou sa pastille, sauf si elle fait partie du nom (« Bouteille d'O2 5 L »).
- **Sous-ligne** : une phrase ou un groupe de mots, avec des virgules et des mots de liaison, jamais un séparateur graphique (« Remplacé par Marc, de 20 h à 22 h »).
- **Bouton** : un verbe à l'infinitif qui dit ce qui se passe (« Valider la prise ») ; une action grave nomme son objet (« Supprimer la fête »).
- **Pastille** : un ou deux mots pour un état (« Annulée », « À pourvoir »), jamais une phrase.
- **Notification** : le titre dit le fait, le texte le détail, en phrases (« Manœuvre modifiée par Claire Martin », puis « Feux de forêt, samedi 6 décembre à 8 h »).
- **Écran vide, erreur** : ce qui se passe, puis quoi faire, sans excuse (« Aucune demande en cours. Pour en créer une, appuyez sur Me faire remplacer. »).
- **Précisions** entre parenthèses (« Sac PS, pochette rouge (pansement) »).
- **Interdits partout** : point médian « · » comme séparateur, tiret cadratin « — » en incise, barre « | » ou flèche « → » comme séparateur, emoji (sauf la règle plus bas), majuscules espacées, deux-points suivis d'une révélation (« Résultat : … »), guillemets autour d'un mot inventé. Une garde automatique (`apps/web/src/textes.test.ts`) fait échouer la CI sur ces séparateurs, sur « … » dans un bouton ou un lien, sur un lien collé derrière une phrase, et sur « de : » et « : vous ».
- **Emoji** (décision du porteur du 25/11/2026). À l'écran, jamais : on garde les icônes dessinées. Dans une notification ou un e-mail, un seul, en fin de message, et seulement dans un moment convivial (anniversaire 🎂, félicitations d'ancienneté 🎖️, un bravo 👏, les fêtes du centre 🎉, l'Amicale). Jamais dans l'opérationnel ni l'urgence (astreinte, remplacements, anomalies, engins), ni dans un titre, un bouton, un libellé, ni comme séparateur. La garde (`textes.test.ts`) tient la liste des avis conviviaux permis et refuse tout emoji ailleurs. Un signe typographique (✓, ⚠) n'est pas un emoji.
- **Deux-points entre deux idées** d'une même phrase : deux phrases (« L’engin reste disponible. Seuls le référent engins et les chefs décident d’une indisponibilité. », pas « disponible : seuls… »). La garde le voit dans les titres et textes des notifications du socle ; ailleurs, ces deux-points se relisent à la main.
- **Deux-points devant une info courte ou un nom** : une phrase accordée (« La prise sera à votre nom. », « La prise sera au nom de Julie Martin et de Marc Petit. », jamais « au nom de : vous »). Les étiquettes de formulaire et les paires libellé et valeur d'une liste ne sont pas concernées.
- **Points de suspension** dans un bouton ou un lien : jamais, même s'il ouvre une confirmation (« Abandonner la prise », pas « Abandonner la prise… »).
- **Une action n'est jamais un lien collé derrière une phrase** : un bouton secondaire, sur sa propre ligne (`Bouton` secondaire, ou `.lien-secondaire` dans un `<div>` quand l'action ouvre une adresse ou un panneau). Un lien de navigation qui fait partie de la phrase reste dans la phrase.
- Dates et heures par les fonctions communes, jamais à la main : `heure`, `jourEtHeure`, `deNom` (`lib/murs/quand.ts`), `jourLong`, `momentLong`, `duAu` (`lib/planning/dates.ts`), `dateCourte`, `jourCourt` (`lib/engins/textes.ts`) ; les nombres par `pluriel` (`lib/pluriel.ts`). Heures en « 19 h », « 16 h 04 ».
- « Appuyer », pas « toucher », sur un écran qui sert aussi à l'ordinateur.
- Un mot dit une fois : pas de description qui répète le titre, pas d'état dit deux fois (pastille et texte).
- Humour seulement au niveau « Vivant » du réglage Affichage (`sobre`, `equilibre`, `vivant`, voir `docs/technique/interface.md`), varié, jamais dans l'urgence.

## Ce qui ferait « interface générée »

À ne pas réintroduire : point médian « · » ou tiret cadratin pour séparer des infos, fond crème, cartes à ombre douce partout, petits titres en majuscules espacées, tuiles d'icônes pastel, dégradés, halo sous un bouton, bande de couleur sur le côté d'une carte, description sous chaque ligne, boutons de même poids alignés par cinq.

## Les écrans modèles

À imiter avant d'inventer :
- au téléphone : Caserne (`routes/caserne`), Connexion, la liste des messages ;
- à l'ordinateur : l'accueil d'un agent, une conversation, Habillement.

## Avant de dire qu'un écran est fini

1. Les tests rapides (`pnpm --filter @gyro-caserne/web test`) et les types.
2. Une capture au téléphone en clair et à l'ordinateur en sombre, regardée.
3. Accessibilité : clavier, contraste, mode contrasté, jamais une information par la seule couleur (vérifié en CI).
