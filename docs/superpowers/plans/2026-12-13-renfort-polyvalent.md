# Renfort polyvalent (plan)

Spec : [2026-12-13-renfort-polyvalent-design.md](../specs/2026-12-13-renfort-polyvalent-design.md). TDD, commit et push à chaque étape verte.

## Données

- Droit `RENFORT_POLYVALENT` dans la liste fermée : `profil_droit` et `responsabilite_droit` reconstruites à l'identique (comme 0048).
- Table `equipe_suivie` (personne, équipe) : les équipes dont les murs font sonner le titulaire. Additive.
- Un renfort rejoint est une ligne `renfort_garde` confirmée d'emblée, tranchée par l'agent lui-même : aucune colonne de plus.
- Migration 0051 (0050 est prise par #158).

## Tâches

1. **Socle, droit** : liste, migration et test de migration ; refusé sur un profil, un rôle système, un rôle tenu pour un comité ou une équipe.
2. **Socle, murs** : lu avec les rôles tenus (aucune requête de plus). Le titulaire voit, publie et commente sur tous les murs d'équipe ; il n'est membre naturel (cloche, suivi, à ne pas manquer) que des équipes qu'il suit ; jamais convoqué par la seule polyvalence. Jamais d'astreinte, ni compté, ni moins libre.
3. **Socle, équipes suivies** : `choisirEquipesSuivies`, réservé au titulaire.
4. **Socle, alertes** : « Garde non armée » sonne chez les titulaires, toutes équipes.
5. **Socle, rejoindre** : `rejoindreGarde` (garde entière, créneau, quelques heures), sans accord, mêmes conditions qu'un renfort ; chef de garde prévenu ; recalcul des seules gardes touchées. Retrait par `retirerRenfort`.
6. **Réglages** : domaine « Renfort » sur un rôle créé par le centre, tenu pour tout le centre.
7. **Remplacements** : page « Rejoindre une garde » (gardes des 7 jours, toutes équipes, puis durée) ; lien depuis la carte « Gardes à armer ». Actions dans `ACTIONS`.
8. **Moi, Notifications** : choix des équipes qui sonnent.
9. **e2e** : rejoindre une garde, la voir confirmée, ne plus venir.
10. **Doc** : droit, composition des gardes, salons, notifications, page d'utilisation, décision 0059.
11. Review par un sous-agent opus, retours en une vague, PR (brouillon) à jour.
