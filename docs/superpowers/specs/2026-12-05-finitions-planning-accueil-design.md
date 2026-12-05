# Finitions : boutons des remplacements dans Planning, choix A4 ou A3, onglets de l'accueil (design)

Retours du porteur après essais en préprod, le 05/12/2026. Validé.

1. **Planning** : en haut de toutes les vues (Semaine, Mois, Année, Équipes), une ligne de deux vrais boutons côte à côte : « Me faire remplacer » et « Remplacements » avec son compteur (« 2 à traiter »). Icône d'échange (les deux flèches), pas la bulle de message. La carte d'astreinte garde son « Me faire remplacer » ; dans la ligne, « Me faire remplacer » n'apparaît que si cette carte n'est pas affichée, sinon la ligne ne montre que « Remplacements » (choix du porteur, le 05/12). Aucune requête de plus (le compteur est déjà lu dans l'en-tête).
2. **Impression** (/planning/imprimer) : une seule ligne, « Format » avec le choix A4 ou A3 à gauche, le bouton (« Imprimer ou enregistrer en PDF », ou « Partager la page » sur iPhone installé) à droite ; la phrase sur Safari dessous, alignée à gauche ; sur un téléphone étroit, retour à la ligne propre.
3. **Onglets de l'accueil** (sélecteur « Mon astreinte, Amicale, … ») : d'abord, lire dans le code ce que montre chaque onglet (comité, rôle). Retirer les onglets de comité (la liste des membres est dans Qui fait quoi, les nouveautés dans « À ne pas manquer »), sauf celui d'un comité qui gère une ressource : il ne montre plus que ses demandes de réservation à valider, sans la liste des membres (choix du porteur, le 05/12). Ne garder que les onglets qui servent à agir : « Mon astreinte », et pour qui les a, ceux de rôle qui montrent quelque chose à faire (par exemple l'équipe d'un chef de garde, les demandes d'un référent). Un rôle de référent reste s'il reçoit des demandes, gère une ressource ou traite les anomalies ; sinon il est retiré (choix du porteur, le 05/12). Au-delà de trois onglets, défilement horizontal sur une ligne plutôt qu'un écrasement. Lister dans la PR chaque onglet gardé ou retiré, et pourquoi.

## Contraintes

- Charte .claude/skills/charte-gyro/SKILL.md (sobre, consigne du porteur : jamais un style « fait par une IA ») ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji ; RGAA (onglets au clavier, rôle tablist si c'en est un) ; téléphone d'abord.
- Aucune requête de plus ; si retirer des onglets permet d'en économiser, tant mieux ; budget.test.ts vert.
- e2e existants adaptés ; classes CSS spécifiques.
- Doc : voir-mon-planning.md, me-faire-remplacer.md, docs/fonctionnel concernés.
