# Droit « Mentionner tout le mur » (design)

Demande du porteur, le 06/12/2026. Validé.

## Ce qui change

1. **Un droit « Mentionner tout le mur »**, que le centre coche sur les rôles de son choix dans la fiche du rôle (partie Droits), comme « Suivre les activités du planning » : seulement sur un rôle créé par le centre, jamais sur un rôle système ni sur un profil (même règle que SUIVRE_PLANNING). Exemple : référent pharmacie, référent technique. L'aide du droit dit que « @tous » prévient tous ceux qui voient le mur, sur leur téléphone.
2. **Qui a ce droit** peut écrire « @tous » dans une publication ou un commentaire, sur les murs où il publie (portée du rôle : centre = tous les murs où il publie ; équipe = le mur de son équipe).
3. **Limite** : un seul « @tous » par jour et par personne (jour de Paris), pour les titulaires de ce droit. Au-delà, refus clair (« Vous avez déjà prévenu tout le mur aujourd'hui. ») ; « @tous » n'est alors plus proposé dans les suggestions ce jour-là. Le chef de centre, l'adjoint et le rapporteur (sur le mur de son comité) gardent leur usage actuel, sans limite.
4. Le super administrateur reste sans « @tous » (décision du porteur).

## Contraintes

- Contrôles côté socle (droit, portée, limite, envoi fabriqué) ; la mention déjà présente lors d'une modification reste gardée sans compter dans la limite.
- Migration seulement additive (rebâtir les tables de droits à l'identique si la liste fermée l'exige, comme 0044) ; aucune requête de plus au chargement ; budget.test.ts vert.
- Charte .claude/skills/charte-gyro/SKILL.md ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji ; RGAA.
- Doc : publier-sur-un-mur.md, creer-un-comite-ou-une-responsabilite.md (le droit), docs/fonctionnel concernés, décision 0056 complétée ou nouvelle décision.
