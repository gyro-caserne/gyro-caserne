# Armement des gardes, plan

> Exécuté dans la session, en TDD, tâche par tâche (commit et push à chaque étape verte).

**But** : savoir à l'avance qu'une garde des 7 prochains jours n'arme pas l'engin témoin, prévenir les chefs, et aider à trouver un renfort.

**Architecture** : un calcul pur (`packages/socle/src/gardes/calcul.ts`) donne, pour les tranches de la fenêtre, les morceaux où les présents ne changent pas, armés ou non, avec ce qui manque et qui peut venir. L'état est stocké (`garde_armement`) et réécrit à l'écriture, dans le batch du geste : les gestes de remplacement le calculent sur leur contexte déjà lu, l'état « après » appliqué en mémoire ; les autres faits relisent le contexte (`recalculerGardes`). Le réveil de 8 h refait toute la fenêtre. Les pages lisent l'état stocké, une requête dans un batch existant.

**Spec** : `docs/superpowers/specs/2026-11-30-armement-des-gardes-design.md`.

## Contraintes globales

- Migration 0043 qui ne fait qu'ajouter : `garde_armement`, `alerte_garde`, `renfort_garde`, `avis_armement`. Le témoin vit dans le JSON de `reglage_armement` (`temoin`).
- Avec le témoin sur le FPT : été et année suivante identiques (tests existants, `horaires-non-regression`).
- Les quatre (cinq) façons de se faire remplacer inchangées (tests existants verts sans y toucher).
- `budget.test.ts` vert sans plafond relevé ; banc apparié (accueil, acceptation, confirmation d'un renfort, réveil).
- Textes : ni « · », ni tiret cadratin, ni deux-points entre deux idées, ni emoji ; urgences sans humour ni animation.

## Points d'attention

1. Une tranche coupée en morceaux (court, créneau, renfort) : une seule urgence pour la tranche.
2. Deux chefs confirment le même renfort : le second lit « Déjà traité par X ».
3. Avant la mise en service (aucun réveil passé) : pas d'urgence ; le premier réveil fait un seul récapitulatif, sans sonnerie.
4. Un geste dont la condition échoue (deux acceptations à la même minute) n'écrit pas d'état faux : écritures sous la même condition `si`.
5. Un geste hors de la fenêtre des 7 jours ne coûte rien (aucune lecture, aucune écriture de plus).

## Tâches

### 1. Témoin réglable
- `armement.ts` : `ReglageArmement.temoin` ; `reglageArmementDe` le garde s'il est un engin du réglage, sinon FPT, sinon le premier ; `enginTemoin(r): Engin` ; `enregistrerArmement` le valide. `ENGIN_CALCULE` disparaît (`repartition.ts`, `suivante.ts`, index).
- Réglages, Armement : un `Choix` « Engin témoin » ; la phrase et la mention « (témoin) ».
- Tests : défaut FPT, sinon premier, témoin VSAV pris par la proposition d'été ; page qui l'enregistre.

### 2. État des gardes stocké et recalcul
- `gardes/calcul.ts` : `etatDesGardes(ctx, renforts, maintenant, touche?)` → tranches `{ debut, fin, equipeId, morceaux: { debut, fin, arme, manque, candidats }[] }`.
- `gardes/ecritures.ts` : `ecrituresGardes(base, tranches, chefs, temoin, maintenant, si?)` (lignes, alertes) ; `recalculerGardes(base, maintenant, reglage, touche)`.
- Branché : gestes de remplacement (contexte en mémoire) ; vacances, aptitude, statut, équipe, semaine changée, fête, été, publication, réglage d'armement (relecture).
- Réveil 8 h : `gardesDuMatin` (toute la fenêtre, ménage des passées).

### 3. Alertes et récapitulatif
- Urgence par tranche (lieu « urgences ») au chef de garde de l'équipe, au chef de centre et à l'adjoint, une fois tant qu'elle reste non armée ; redevenue armée, une ligne dans la cloche et l'urgence lue. Premier réveil, récapitulatif sans envoi. Cloche : genre `armement`.

### 4. Renforts
- `gardes/renforts.ts` : `proposerRenfort`, `confirmerRenfort`, `declinerRenfort`, `retirerRenfort` ; présents comptés, au planning, sur la plaque, dans l'agenda.

### 5. Carte de besoin et doc
- Accueil et Remplacements : la carte (A demande en attente, B « Je peux venir », gestes du chef).
- Doc fonctionnelle, utilisation, décision 0052 ; e2e rejouable ; banc ; PR.
