# Suivi des activités du planning et relance des convoqués (design)

Cadré avec le porteur le 30/11/2026.

## Pourquoi

Le suivi d'une manœuvre (qui vient, qui ne répond pas, le petit-déjeuner) n'est visible que du chef de centre et de l'adjoint. D'autres personnes organisent ou relancent dans les faits (chefs de garde, un responsable des manœuvres). Et pour relancer ceux qui n'ont pas répondu, il n'y a que la relance automatique du mercredi d'avant.

## Ce qui change

1. **Un droit « Suivre les activités du planning »**, que le centre attache à un rôle qu'il a créé, dans la fiche du rôle (partie Droits), comme les autres droits. Exemple : un rôle dédié « Suivi des activités » (mission) où l'on nomme qui l'on veut. Les rôles système (Chef de garde compris) ne changent pas : leurs droits sont fixés (réponse du porteur, 01/12). Les droits suivent la nomination : rien d'autre à régler.
   - Il donne la **vue complète du suivi** des publications signées « Planning » (manœuvres) : présents, absents, incertains, sans réponse, avec les noms, et les résultats du petit-déjeuner.
   - Il donne le bouton **Relancer** sur ces publications.
   - L'aide du droit dit que la liste nominative des réponses devient visible à ceux qui l'ont.
2. **« Relancer » sur tout événement** (manœuvre du planning ou événement publié sur un mur) :
   - **qui** : l'auteur de l'événement, les modérateurs de son mur et, pour une publication du planning, ceux qui ont le droit de suivi ;
   - **qui est relancé** : les seuls convoqués qui n'ont pas répondu, et pas ceux dont la réponse est « Incertain » ;
   - **fréquence** : une relance par événement et par jour, toutes personnes confondues. Après une relance, le bouton laisse place à « Relancé aujourd'hui par X » pour tous ceux qui pourraient relancer ;
   - **message** reçu, sur le téléphone et dans la cloche : « Marc Petit vous demande de répondre à la manœuvre du dimanche 13 décembre. » (ou « à l'événement … »), qui mène à la publication ;
   - **pas de relance** pour un événement annulé, commencé, ou sans personne à relancer (bouton absent, ou phrase « Tout le monde a répondu »).
   - La relance automatique du mercredi d'avant une manœuvre reste telle quelle.
3. Le bouton est **dans le bloc Suivi**, à côté de « Sans réponse (n) », et la ligne des présents (lot précédent) y mène.

## Non-objectifs

- Pas de relance pour les annonces à prendre en compte (déjà suivies par « 12 sur 38 ont confirmé ») : à voir plus tard si besoin.
- Pas de relance vers une personne choisie, pas de message libre.

## Contraintes

- Lancé **après** la fusion du lot « Demandes, écran iPhone, suivi en un geste » (mêmes écrans de suivi).
- Offre gratuite Cloudflare : aucune requête de plus au chargement d'un mur ; la relance écrit dans un seul `base.batch` (une ligne de journal ou de table, les notifications en file).
- Migration qui ne fait qu'ajouter, si besoin (trace des relances).
- Jamais « dédoublonner » chef de centre et adjoint ; la trace « Relancé aujourd'hui par X » remplace le « Déjà traité ».
- Charte, RGAA, téléphone d'abord ; textes sans « · », tiret cadratin ni deux-points entre deux idées.
- Doc : docs/utilisation (« Comment relancer ceux qui n'ont pas répondu ? », le droit dans nommer-quelqu-un ou la fiche rôle), docs/fonctionnel (salons, planning-de-l-annee, acces-et-attributions), une décision.

## Laissé au constructeur

- Le nom technique du droit et sa place dans la liste des droits.
- La forme de la trace des relances.
- Les phrases exactes, dans l'esprit de celles ci-dessus.
