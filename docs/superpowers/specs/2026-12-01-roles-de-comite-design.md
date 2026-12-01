# Rôles de comité : restaurer, prévenir avant d'archiver, dire quand il n'y en a plus

Voie courte, décidée par le porteur le 1er décembre 2026.

## Le problème

À Laillé, les rôles de comité (« Membre de comité », « Rapporteur de comité ») ont été archivés dans Réglages. Archiver termine les mandats et ne se défait pas. Qui fait quoi n'affiche alors plus aucune carte de rôle ni « Ajouter un membre » dans les comités, pour personne, sans explication.

## Ce qui change

1. **Restaurer un rôle archivé.** Sur la page d'un rôle archivé, un bouton « Restaurer le rôle », qui déplie une confirmation (« Le rôle revient sans ses anciens titulaires. Nommez-les de nouveau. ») et « Confirmer la restauration ». Ce n'est pas une action grave : bouton secondaire.
   - Socle : `restaurerResponsabilite`, mêmes droits que l'archivage (gérer les rôles, et le pouvoir pour un rôle qui en donne). Remet `archivee_le` à vide, journal `restaurer_responsabilite`. Les anciens mandats ne reviennent pas.
   - Refus : rôle non archivé, rôle inconnu, et un rôle actif qui porte déjà le même nom (« Un rôle actif porte déjà ce nom. Renommez-le, puis restaurez celui-ci. »).
2. **Archiver le dernier rôle de comité.** Si le rôle est le dernier rôle actif tenu pour chaque comité, la confirmation le dit : plus aucun comité n'aura de carte de rôle ni de bouton pour ajouter des membres, et le nombre de mandats qui prennent fin, ceux à venir compris (l'archivage les supprime). Rien de bloquant côté socle.
3. **Qui fait quoi sans rôle de comité.** Pour qui peut nommer et ouvre Réglages, quand le centre a des comités en cours mais aucun rôle de comité actif, une ligne dans « Comités » : « Aucun rôle de comité », « Créez-en un dans Réglages pour y nommer des membres. », qui mène à Réglages. Pour les autres, rien ne change.

## Contraintes

- Aucune requête de plus au chargement. Le nombre de mandats vient de la lecture des titulaires déjà faite par `listerResponsabilites` ; « aucun rôle de comité » vient des rôles déjà lus par `quiFaitQuoi`.
- Pas de migration.

## Tests

- Socle : restaurer (journal, `archivee_le` vide, mandats pas revenus, droits), refus (non archivé, nom pris, droits), le nombre de mandats de `listerResponsabilites`, `sansRoleDeComite` de `quiFaitQuoi`.
- Écrans : action `restaurer`, bouton sur un rôle archivé seulement, avertissement du dernier rôle de comité, ligne de Qui fait quoi selon qui regarde.
