# Mentions @, photos en commentaire, impression A4 ou A3, entrée « Remplacements » (design)

Cadré avec le porteur le 05/12/2026. Validé.

1. **Photos dans un commentaire** (murs, partout où l'on commente) : 2 photos au plus, réduites avant l'envoi comme dans les publications et la messagerie (même circuit, même base de photos). Pas de fichier (décision du porteur). Affichage en petit sous le commentaire, ouverture dans la visionneuse (galerie du commentaire). Suppression du commentaire = suppression de ses photos.
2. **Impression du planning, A4 ou A3** (/planning/imprimer) : un choix « A4 » / « A3 », toujours paysage, au-dessus du bouton d'impression. Il règle `@page size` et la mise en page (en A3, texte plus grand, moins de réduction). A4 par défaut ; le choix est gardé dans l'adresse (?format=a3). Sur iPhone installé, le partage garde le format.
3. **Mentions @** dans une publication ou un commentaire :
   - taper @ propose les agents qui voient ce mur (recherche par prénom et nom) ; la mention est enregistrée par identifiant et affichée « @Prénom Nom » (mise en valeur sobre) ;
   - la personne mentionnée reçoit une notification (cloche et téléphone), sujet « Mentions » coupable dans Moi, Notifications ; règle de la nuit (22 h-7 h, cloche sans sonnerie) ;
   - **@tous** réservé au chef de centre, à l'adjoint et au rapporteur pour le mur de son comité ; prévient tous ceux qui voient le mur, avec la même règle de nuit ;
   - on ne se notifie pas soi-même ; une mention modifiée après coup ne renvoie pas de notification à ceux déjà prévenus.
4. **Une seule entrée « Remplacements »** :
   - dans Moi, « Me faire remplacer » et « Mes remplacements » deviennent une seule entrée « Remplacements », dont la ligne grise dit ce qui attend l'agent (« 3 demandes à vous répondre », « 1 à valider » pour un chef, sinon « Demander, répondre, suivre ») ;
   - « Me faire remplacer » reste en un geste sur la carte d'astreinte de l'accueil, en haut de la page Remplacements et dans Planning ;
   - en haut de Planning, un bouton « Remplacements » avec le même compteur ;
   - le compteur ne coûte aucune requête de plus (déjà lu pour la cloche ou l'en-tête, sinon dans un batch existant).
5. **Test instable** : `apps/web/e2e/remplacement-partage.spec.ts:75` échoue parfois au premier essai (téléphone) ; trouver la cause et le rendre fiable sans l'affaiblir.

## Contraintes

- Offre gratuite Cloudflare : aucune requête de plus sur les pages existantes ; la recherche des personnes à mentionner lit des données déjà là ou une requête légère à la frappe, bornée ; budget.test.ts vert sans relever de plafond.
- Migration seulement additive (mentions, photos des commentaires).
- Charte .claude/skills/charte-gyro/SKILL.md (sobre, jamais un style « fait par une IA ») ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji ; RGAA (liste de suggestions au clavier, combobox ARIA) ; téléphone d'abord.
- Jamais « dédoublonner » chef de centre et adjoint.
- Doc : publier-sur-un-mur.md, couper-les-notifications.md, voir-mon-planning.md, me-faire-remplacer.md, docs/fonctionnel concernés, une décision pour les mentions.
