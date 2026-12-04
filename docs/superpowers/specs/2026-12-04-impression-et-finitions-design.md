# Imprimer le planning de l'année, pastilles du super administrateur, boutons des publications (design)

Demande du porteur, le 04/12/2026. Validé.

1. **Imprimer l'année** : dans Planning, vue Année, un bouton « Imprimer l'année », pour tout agent qui voit le planning. Il ouvre une page faite pour l'affichage au centre (A4 paysage, agrandissable en A3) :
   - les 12 mois, semaine par semaine, avec le numéro de l'équipe d'astreinte et sa couleur (lisible en noir et blanc grâce au numéro) ;
   - les fêtes du centre et les semaines changées ;
   - la liste des manœuvres (date, heure, thème) ;
   - une légende des équipes, le nom du centre, l'année et la date d'impression ;
   - un bouton « Imprimer ou enregistrer en PDF » qui ouvre la fenêtre d'impression du navigateur ; règles `@media print` (sans barre, sans en-tête de l'appli, une page) ;
   - année publiée seulement (comme ce que voient les agents) ; aucune donnée personnelle de plus que le planning affiché.
2. **Pastilles du super administrateur** : les compteurs de nouveautés des murs (accueil, Échanges) ne disparaissent pas pour le super administrateur, qui n'a pas de fiche. Vérifier la cause, puis ne plus lui afficher ces compteurs. Rien ne change pour les agents.
3. **Boutons des publications** : « Gérer » et « Répondre en privé » deviennent de petits boutons, du style de « Commenter », sur la même ligne. « Lire la suite » reste un lien dans le texte.

## Contraintes

- Aucune requête de plus sur les pages existantes ; la page d'impression lit ce que la vue Année lit déjà ; temps de calcul mesuré (offre gratuite Cloudflare) ; budget.test.ts vert.
- Charte .claude/skills/charte-gyro/SKILL.md (sobre, consigne du porteur : jamais un style « fait par une IA »), RGAA, téléphone d'abord ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji.
- Doc : voir-mon-planning.md (imprimer), publier-sur-un-mur.md (boutons), docs/fonctionnel/planning-de-l-annee.md.
