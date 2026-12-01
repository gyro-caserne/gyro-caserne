# 0054, Restaurer un rôle archivé

- **Contexte** : à Laillé, les rôles de comité ont été archivés ; Qui fait quoi n'avait plus de carte de rôle ni « Ajouter un membre », et l'archivage ne se défaisait pas. Spec : `docs/superpowers/specs/2026-12-01-roles-de-comite-design.md`.
- **Choix** : un rôle archivé se restaure, sans ses anciens titulaires ; avant d'archiver le dernier rôle de comité, la confirmation dit ce que perdent les comités ; Qui fait quoi le dit à qui peut y remédier. Un comité dissous ne se restaure toujours pas.
- **Pourquoi** : rattraper une erreur sans migration ni requête de plus ; rendre les anciens mandats ferait revenir des droits sans que personne ne les ait redonnés.
- **Validé par** : le porteur, le 01/12/2026 (voie courte) ; le reste dans la PR #144.
