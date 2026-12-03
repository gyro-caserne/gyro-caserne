# Photos, visionneuse et gestes d'une publication (plan)

**But :** mosaïque des photos cohérente, visionneuse en galerie, plus de « Plus » sur le mur.
**Spec :** [2026-12-03-photos-et-mur-design.md](../specs/2026-12-03-photos-et-mur-design.md). Exécution en ligne, TDD, un commit par tâche verte.

## Contraintes

- Aucune requête de plus (budget.test.ts sans relever de plafond), aucune dépendance (geste écrit à la main, pointer events).
- Charte, RGAA, téléphone d'abord, « réduire les animations », aucun « · », tiret cadratin, emoji.
- Classes CSS spécifiques (`mosaique`, `galerie-…`, `gerer-publication`).

## Points à surveiller

- Un glisser suivi d'un clic ne doit pas fermer la visionneuse (le clic sur le fond ferme).
- Deux fermetures rapprochées ne reculent qu'une fois (correctif iPhone conservé).
- Au bout de la galerie : pas de bouclage, résistance au glisser, flèche inactive sans perdre le focus.
- Supprimer depuis la page de la publication : la page n'existe plus, on revient au mur avec le message.
- Photos d'engins et de messagerie : une seule photo, comme avant.

## Tâches

### 1. Gestes de la galerie (visionneuse.ts)
- `photoVisee(e)` rend `{ liens, photos: {src, alt}[], index }` : les liens `a[data-visionneuse]` du même `[data-galerie]`, sinon le lien seul.
- `sensDuGeste(dx, dy)` : `'suivante' | 'precedente' | 'fermer' | null` (seuil 60 px horizontal, 90 px vers le bas, l'axe dominant l'emporte).
- `retenue(dx, index, nombre)` : le décalage freiné au bout de la galerie.
- Tests dans visionneuse.test.ts d'abord.

### 2. Visionneuse en galerie (Visionneuse.svelte, app.d.ts)
- `PageState.photo = { photos, index }` ; la position courante reste dans le composant : un seul pas d'historique.
- Bande de photos qui suit le doigt (pointer events, `touch-action: pinch-zoom`), glisser vers le bas ferme ; transition seulement sous `prefers-reduced-motion: no-preference`.
- Compteur « 2 sur 4 » (`aria-live="polite"`, « Photo » lu par les lecteurs d'écran), flèches à l'écran sur ordinateur (visibles au focus ailleurs), touches gauche et droite, `aria-disabled` au bout.
- Focus : `:focus-visible` seulement ; à l'ouverture et au retour, `focus({ focusVisible })` selon que le geste vient du clavier ; le retour va au lien de la photo regardée.
- Tests de rendu (compteur, flèches, nom de chaque photo) et de source (une seule `pushState`, `history.back()` gardé).

### 3. Mosaïque (Publication.svelte)
- `ul.mosaique.mosaique-{n}` avec `data-galerie` ; mêmes marges et coins pour 1 à 4.
- 1 : entière (`object-fit: contain`), hauteur limitée ; 2 : côte à côte ; 3 : une grande à gauche, deux empilées ; 4 : deux par deux.
- Tests dans echanges/[mur]/page.test.ts.

### 4. Gestes sans « Plus »
- Publication.svelte : « Répondre en privé » en lien discret dans la ligne des réactions ; plus de `details.plus`.
- Page de la publication : section « Gérer la publication » en bas (épingler, fermer ou rouvrir les commentaires, modifier, supprimer), pour qui en a le droit ; suppression en `repli` avec « Je confirme » et bouton grave.
- Actions `epingler`, `modifier`, `supprimer` déplacées du mur vers la page ; `supprimer` exige la confirmation et renvoie au mur (`?supprimee`), qui l'annonce.
- Tests : page.test.ts et page.server.test.ts des deux pages, formes.test.ts, budget.test.ts (gestes ajoutés, plafond inchangé).

### 5. e2e, doc, captures
- e2e/visionneuse.spec.ts : galerie de 3 photos (glisser, flèches, touches, compteur, glisser vers le bas, un seul pas d'historique) ; e2e du geste de gestion sur la page.
- Doc : docs/utilisation/publier-sur-un-mur.md, docs/fonctionnel/salons.md, pages qui citent « Plus » pour une publication.
- Captures téléphone en clair et ordinateur en sombre si chromium est disponible.
