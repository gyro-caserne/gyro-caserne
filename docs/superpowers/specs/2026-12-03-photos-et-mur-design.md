# Photos, visionneuse et gestes d'une publication (design)

Cadré avec le porteur le 03/12/2026.

## Pourquoi

Les photos des publications s'affichent mal (recadrage 4/3 qui coupe les photos en portrait, une seule photo bord à bord et plusieurs en retrait, la troisième seule sur sa ligne). La visionneuse montre un contour bleu au doigt et ne permet pas de passer d'une photo à l'autre d'un geste. « Plus » sur chaque publication est lourd : pour un agent, il ne contient souvent qu'un geste.

## Ce qui change

1. **Mosaïque des photos** (apps/web/src/lib/ui/Publication.svelte), mêmes marges et mêmes coins quel que soit le nombre :
   - 1 photo : entière, sans recadrage, hauteur limitée ;
   - 2 : côte à côte ;
   - 3 : une grande à gauche, deux petites empilées à droite ;
   - 4 : deux par deux.
2. **Visionneuse** (apps/web/src/lib/ui/Visionneuse.svelte, visionneuse.ts) :
   - le contour de focus n'apparaît qu'au clavier (`:focus-visible`), ni à l'ouverture au doigt, ni au retour sur la photo d'origine ;
   - les photos d'une même publication s'enchaînent : glisser du doigt à gauche ou à droite, « 2 sur 4 » affiché, flèches à l'écran sur ordinateur, touches gauche et droite ;
   - glisser vers le bas ferme ; la croix, Échap et le retour du téléphone ferment toujours ; un seul pas d'historique pour toute la visite ;
   - « Réduire les animations » : passage sans mouvement ;
   - sans JavaScript, le lien mène toujours à la photo.
3. **Plus de « Plus » sur le mur** :
   - « Répondre en privé » : lien discret à côté de « Commenter » ;
   - épingler, fermer ou rouvrir les commentaires, modifier, supprimer : sur la page de la publication seulement, dans un bloc « Gérer la publication » en bas, pour qui en a le droit ; la suppression reste grave et confirmée ;
   - le suivi reste accessible par la ligne de présence ou de confirmation.

## Contraintes

- Aucune requête de plus ; budget.test.ts vert sans relever de plafond.
- Charte .claude/skills/charte-gyro/SKILL.md, RGAA (nom accessible de chaque photo et du compteur, annonce du changement de photo), téléphone d'abord, « réduire les animations » respecté ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji.
- Non-régression : l'iPhone avec l'appli installée (pas de bouton retour, correctif #106 de la visionneuse), les e2e qui ciblent la visionneuse et « Plus » sont adaptés ; classes CSS spécifiques.
- Doc : publier-sur-un-mur.md, moderer-un-message-signale.md si concerné, docs/fonctionnel/salons.md.
