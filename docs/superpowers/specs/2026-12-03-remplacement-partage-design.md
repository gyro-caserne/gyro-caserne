# Remplacement partagé : prendre tout ou une partie (design)

Cadré avec le porteur le 03/12/2026, après une discussion ouverte aux agents (piste 1 retenue).

## Pourquoi

Aujourd'hui, celui qui remplace ne peut qu'accepter ou refuser la période telle qu'elle est demandée. Dans la réalité, une nuit de 19 h à 7 h se partage souvent entre plusieurs collègues (Marc jusqu'à 23 h, Paul de 23 h à 3 h, Léa à partir de 3 h). L'appli doit le permettre, sans alourdir le geste pour qui prend tout.

## Ce qui change

1. **Accepter tout ou une partie.** Sur une demande « Une ou plusieurs gardes » ou « Un créneau », en attente, celui qui accepte choisit **Tout** (le geste actuel, inchangé) ou **Une partie** : un début et une fin, à la minute, dans ce qui reste à pourvoir. Pas de durée minimale (porteur).
2. **La partie prise est conclue pour lui** (ou à valider par le chef si une aptitude contrôlée lui manque, règles actuelles, sur cette partie seulement). **Le reste reste ouvert** aux autres disponibles, qui sont prévenus de ce qui reste.
3. **Pas de chevauchement** : une minute n'est prise que par une seule personne.
4. **La demande montre où on en est** :
   ```
   Nuit du mardi 8 décembre, 19 h à 7 h
     Marc Petit        19 h à 23 h
     Julie Martin      23 h à 3 h
     Reste à pourvoir   3 h à 7 h
   ```
5. **Personne ne prend le reste** : le demandeur reste d'astreinte sur ces heures ; à l'échéance, comme aujourd'hui pour une demande non pourvue.
6. **Annulation** : celui qui a pris une partie peut se retirer jusqu'à son début (sa partie redevient ouverte, le demandeur est prévenu, les disponibles aussi) ; le demandeur peut annuler ce qui n'est pas encore pris (les parties conclues restent).
7. **Demande sur plusieurs nuits** : le partage se fait nuit par nuit (une partie est dans une seule période de la demande).
8. **Hors périmètre** : « Quelques heures aujourd'hui » (court) et les échanges restent tels quels. Une demande adressée à un collègue précis : il peut prendre une partie ; le reste s'ouvre alors à tous (comme « Ouvrir à tous » aujourd'hui).

## Précisions (relecture du 03/12)

- **Le reste expire morceau par morceau** (porteur) : chaque morceau non pris expire à son propre début ; à 22 h, on peut encore prendre 3 h-7 h ; pour une demande sur plusieurs nuits, les nuits suivantes restent ouvertes.
- **Destinataires** (porteur) : sont prévenus aussi ceux qui ne sont libres que sur une partie du reste, avec la partie qu'ils peuvent prendre ; la règle de la nuit s'applique (22 h-7 h, cloche sans sonnerie).
- **Une partie qui se libère** (retrait ou refus du chef) revient dans la demande d'origine ; ses heures se recollent au reste (choix de Claude).
- **Annulation par un chef** de la demande d'origine : seul le reste est annulé ; les parties prises ou à valider restent, annulables une par une (choix de Claude). Le demandeur qui annule garde de même les parties à valider.

## Interface (porteur : approche moderne, charte mise à jour s'il le faut)

- Une **barre de la période** (de 19 h à 7 h) : parties prises en couleur avec le prénom, reste à pourvoir en clair ; chaque partie a aussi son texte (jamais la couleur seule).
- **Prendre une partie** : deux poignées sur la barre (heure affichée en direct), raccourcis à toucher (« Tout le reste », « Jusqu'à … », « À partir de … »), les deux heures modifiables à la minute dessous (clavier et lecteurs d'écran), bouton qui résume (« Prendre de 3 h à 7 h »).
- « Tout » reste le geste actuel, d'un seul appui.
- Si la charte doit évoluer (poignées, barre), elle est mise à jour dans le lot, avec ses gardes, et le changement est listé dans la PR.

## Approches

- **Choisie (A)** : chaque partie prise devient sa propre demande conclue (même genre, une période, un remplaçant), rattachée à la demande d'origine ; la demande d'origine ne garde que le reste. Planning, plaque, agenda, armement, notifications et départ d'un agent lisent déjà une demande conclue à un remplaçant : peu de code touché, faible risque de régression sur la fonction la plus utilisée.
- **Écartée (B)** : une demande avec une liste de parties et de remplaçants. Plus naturel en base, mais tout ce qui suppose « un remplaçant par demande » serait à revoir.

## Contraintes

- Non-régression des cinq façons de se faire remplacer (le geste « Tout » reste exactement celui d'aujourd'hui), de l'armement des gardes, des empreintes horaires-non-regression.
- Migration seulement additive (lien vers la demande d'origine).
- Offre gratuite Cloudflare : l'acceptation est déjà lourde (~15 ms en local) ; une partie ne doit pas coûter de requête de plus que « Tout » ; banc apparié avant/après ; budget.test.ts vert sans relever de plafond.
- Écritures d'une acceptation partielle dans un seul `base.batch`, sûres face à deux acceptations simultanées (pas de chevauchement possible).
- Jamais « dédoublonner » chef de centre et adjoint.
- Charte, RGAA (saisie début et fin accessible, au clavier), téléphone d'abord ; textes sans « · », tiret cadratin, deux-points entre deux idées, emoji.
- Doc : repondre-a-une-demande-de-remplacement.md, me-faire-remplacer.md, valider-un-remplacement.md, docs/fonctionnel/remplacements-et-echanges.md, une décision.

## Laissé au constructeur

- Le nom du lien en base et la forme des requêtes.
- La présentation exacte du choix Tout / Une partie et des champs de saisie (dans l'esprit des champs du créneau).
- Les phrases des notifications, dans l'esprit des actuelles.
