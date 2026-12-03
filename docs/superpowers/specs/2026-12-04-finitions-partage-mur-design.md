# Finitions : « Une partie » à portée, « Mes remplacements », publications longues (design)

Retours du porteur après essais en préprod, le 03/12/2026. Validé.

1. **« Une partie » sur la page d'une demande** (apps/web/src/routes/remplacements/[id]/) : le bouton rejoint « Accepter » et « Refuser », sur la même ligne, comme dans la liste « Pour moi ». Un appui déplie le choix de la partie (barre, poignées, raccourcis, heures) juste sous les boutons, sans descendre ; la carte « Qui prend quoi » reste dessous pour la lecture. Le lien « Une partie » de la liste mène au même endroit, déplié.
2. **Libellé dans Moi** : « Remplacements » devient **« Mes remplacements »**, ligne grise « Ce que je demande et ce qu'on me propose » ; pour qui valide (chefs), « Ce que je demande, ce qu'on me propose, à valider ». Même libellé partout où cette entrée apparaît (Moi, Accueil, Planning, titre de la page si pertinent), doc à jour.
3. **Publications longues**, pour toutes les publications qui ont du texte (message, événement, annonce, bravo, manœuvre du planning), sur tous les murs, à l'accueil comme dans Échanges :
   - événement : date, heure, lieu et « Convoqués » groupés en en-tête à côté de la vignette de date ; le texte dessous, sur toute la largeur ;
   - texte en poids normal, le gras réservé au titre ;
   - au-delà d'environ 6 lignes, texte replié avec « Lire la suite » qui déplie sur place (sans JavaScript, le texte reste entier ou le lien mène à la page) ;
   - exceptions : la page d'une publication montre le texte entier ; les commentaires ne changent pas.

## Contraintes

- Style sobre selon la charte .claude/skills/charte-gyro/SKILL.md (consigne du porteur : moderne dans le comportement, jamais un style « fait par une IA » : pas de dégradé, ombre, badge décoratif, animation gratuite) ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji.
- RGAA : « Lire la suite » est un vrai bouton, avec `aria-expanded` ; réduire les animations respecté ; téléphone d'abord.
- Aucune requête de plus ; budget.test.ts vert.
- e2e existants adaptés (libellés, emplacements), classes CSS spécifiques.
