# Remplacement partagé, plan

Spec : `docs/superpowers/specs/2026-12-03-remplacement-partage-design.md` (approche A). Exécuté en TDD par Claude, un commit par tâche verte.

## Modèle

- Migration 0045, ajouts seuls sur `demande_remplacement` : `origine_id` (la demande d'origine d'une partie prise) et `periodes_demandees` (les périodes d'origine, notées à la première partie prise), index sur `origine_id`.
- La demande d'origine garde dans `periodes` le seul **reste**, en morceaux jamais recollés d'une période d'origine à l'autre ; `debut` suit le premier morceau. Planning, plaque, agenda, armement et départ la lisent donc sans changement.
- Une **partie prise** est une demande à part : même genre, `creneau = 1` (dite par ses heures), un remplaçant, `origine_id`, conclue ou à valider.
- Dès qu'une demande a une partie prise, « Tout » prend tout le reste, aussi comme partie. Reste vide : l'origine passe « conclue » sans remplaçant, `periodes = []`.
- Sans partie prise, « Tout » est le geste d'aujourd'hui, à une garde près : l'écriture exige des périodes inchangées depuis la lecture.

## Tâches

1. **Base et calculs purs.** Migration 0045 et son test ; `recoller(reste, partie, demandees)` dans `tranches.ts` ; `libresSur(ctx, id, periodes, sauf)` dans `contexte.ts` (les heures où un agent est libre : ni d'astreinte, ni en vacances le jour du morceau, ni engagé). Tests : `remplacements-partage.test.ts`, `migration-0045.test.ts`.
2. **Prendre une partie** (`partage.ts`, `prendrePartie(base, acteur, id, { debut, fin }, maintenant, reglage)`). Refus en clair (à la minute, à venir, dans un seul morceau du reste, libre dessus, demande ouverte à soi, ni court ni échange) ; partie égale à toute une demande pas encore partagée : le geste « Tout ». Un seul batch : reste réécrit sous condition des périodes lues, partie insérée seulement si le reste est bien celui calculé et qu'aucune partie en cours ne chevauche, ciblée ouverte à tous, avis (demandeur, chefs, reste aux libres), armement. Tests : conclue, à valider, deux prises simultanées (même partie, parties qui se chevauchent, parties différentes), « Tout » après une partie, ciblée, nombre de requêtes égal à « Tout ».
3. **Destinataires partiels** : à l'envoi, à l'ouverture à tous et à la relance d'une demande, aussi ceux libres sur une partie, avec la partie qu'ils peuvent prendre ; règle de nuit inchangée (`avis`).
4. **Se libérer et annuler** : désistement et refus du chef d'une partie (elle passe annulée, ses heures se recollent au reste, l'origine repart en attente) ; départ du remplaçant (la partie est annulée) ; annulation de l'origine par le demandeur ou un chef (le reste seul) ; lecture de l'origine dans la même requête que la partie.
5. **Expiration morceau par morceau** (`moment.ts`) : un morceau commencé sort du reste, le demandeur en est prévenu ; plus de morceau, expirée comme aujourd'hui.
6. **Lectures** : `VueDemande.partage` (périodes demandées, parties prises avec prénom, reste, mes heures libres) et le geste `prendrePartie`, sans requête de plus (les parties en cours sont dans le contexte).
7. **Écrans** : action `prendrePartie` (liste fermée ACTIONS), barre de la période (`BarrePeriode.svelte`) et choix d'une partie (`PrendrePartie.svelte`, poignées en pointer events, sliders ARIA, raccourcis, champs à la minute, bouton qui résume) sur le détail ; lien « Une partie » sur la carte. Charte : seulement ce que les poignées et la barre exigent.
8. **Banc et budget** : banc apparié avant (main) et après sur l'acceptation (tout, partie), la liste des disponibles, l'expiration au réveil ; `budget.test.ts` avec la prise d'une partie.
9. **Doc et e2e** : quatre pages et une décision ; e2e `remplacement-partage.spec.ts` (CI).

## Points d'attention

- Deux prises à la même minute : la garde est dans l'écriture (chevauchement vérifié en SQL), pas dans la lecture.
- Tests existants : ne changent que ceux de l'expiration d'une demande sur plusieurs nuits et des destinataires partiels (listés dans la PR).
- Textes : sans « · », tiret cadratin, deux-points entre deux idées, emoji.
