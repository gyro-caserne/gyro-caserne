# 0055, Remplacement partagé : prendre tout ou une partie

- **Contexte** : une nuit se partage souvent entre plusieurs collègues ; l'appli ne permettait que d'accepter toute la période. Spec : `docs/superpowers/specs/2026-12-03-remplacement-partage-design.md`.
- **Options** : (A) chaque partie prise devient sa propre demande, rattachée à la demande d'origine, qui ne garde que le reste ; (B) une demande avec une liste de parties et de remplaçants.
- **Choix** : A. Migration 0045, ajouts seuls : `origine_id` (le lien d'une partie vers sa demande) et `periodes_demandees` (les périodes d'origine, notées à la première partie prise, pour la barre). La demande d'origine garde le reste dans `periodes`, en morceaux jamais recollés d'une période à l'autre ; entièrement prise, elle passe « conclue » sans remplaçant. Une partie est un créneau conclu ou à valider.
- **Pourquoi** : planning, plaque, agenda, armement, notifications et départ lisent déjà une demande conclue à un remplaçant ; le geste « Tout » reste celui d'avant. Une prise s'écrit en un seul batch : le reste n'est réécrit que s'il n'a pas changé, la partie n'est créée que si aucune autre ne chevauche ses heures. Elle ne coûte pas de requête de plus que « Tout ».
- **Validé par** : le porteur, le 03/12/2026 (spec) ; les choix de construction dans la PR.
