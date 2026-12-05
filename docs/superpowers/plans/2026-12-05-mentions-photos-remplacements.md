# Mentions, photos en commentaire, impression A4 ou A3, entrée Remplacements (plan)

Spec : [2026-12-05-mentions-photos-remplacements-design.md](../specs/2026-12-05-mentions-photos-remplacements-design.md). TDD, un commit poussé par tâche verte.

1. **Test instable** (`e2e/remplacement-partage.spec.ts:75`) : attendre chaque étape du parcours « Un créneau » avant le « Continuer » suivant, comme `remplacement-creneau.spec.ts`.
2. **Migration additive** : `photo_publication.commentaire_id` (photo d'un commentaire, effacée avec lui) et `notification.mention` (ligne de cloche « vous a mentionné », trace de qui a déjà été prévenu).
3. **Photos dans un commentaire** (socle) : `commenter` prend 2 photos au plus (même circuit que les publications) ; `lireCommentaires`, `vuesDe` rendent les photos de chaque commentaire, celles de la publication sans elles ; `supprimerCommentaire` efface ses photos.
4. **Photos dans un commentaire** (appli) : champ photo du formulaire « Commenter », réduction avant l'envoi, envoi limité ; miniatures sous le commentaire, une galerie par commentaire dans la visionneuse.
5. **Mentions, socle** : `mentions.ts` (format `@[Prénom Nom](id)`, `@[tous](tous)`, lecture, texte simple, encodage) ; `personnesDuMur` (qui voit le mur, droit à @tous) ; contrôle à l'écriture (publier, modifier, commenter) : seulement des personnes qui voient le mur, @tous seulement au chef de centre, à l'adjoint et au rapporteur pour son comité.
6. **Mentions, notifications** : sujet « mentions » ; `notifierMentions` (publication, commentaire, modification) : ni soi-même, ni qui a déjà été prévenu ; la nuit (22 h-7 h) la cloche seule ; la cloche dit « Julie Martin vous a mentionné » ; les extraits montrent « @Julie Martin ».
7. **Mentions, appli** : route `/echanges/[mur]/personnes` (une lecture, à la première frappe de @) ; combobox de suggestions au clavier (ARIA) dans « Publier », « Commenter » et « Modifier le texte » ; affichage sûr de « @Prénom Nom » (texte seulement) ; Moi, Notifications montre le sujet.
8. **Impression A4 ou A3** : choix au-dessus du bouton, `?format=a3`, `@page` et mise en page ; réduction calculée pour la feuille choisie ; le partage garde le format.
9. **Une entrée Remplacements** : compte « à vous répondre » dans l'en-tête (même requête) ; Moi : une entrée et sa ligne grise ; Planning : bouton « Remplacements » avec le compteur.
10. **Doc et liste ACTIONS**, budget de requêtes mesuré (la recherche de personnes comprise), compte rendu dans la PR.
