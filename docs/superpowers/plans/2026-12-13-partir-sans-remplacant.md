# Partir sans remplaçant, quitter ou rejoindre une manœuvre (plan)

Spec : `docs/superpowers/specs/2026-12-13-partir-sans-remplacant-design.md` (sans le « Lot suivant »).

## Principe

Une « demande au chef » est une ligne de `demande_remplacement`, comme les autres demandes : même cloche, même onglet « À valider », mêmes boutons « Valider » et « Refuser ». Deux colonnes ajoutées (migration additive, pas de reconstruction : la table est visée par des clés en cascade) :

- `au_chef` : `partir` (garde, genre `remplacement`), `quitter` ou `rejoindre` (genre `manoeuvre`) ; vide pour les autres demandes.
- `raison` : « Malade », « Imprévu professionnel », « Imprévu familial », « Autre » ; la précision va dans `mot`.

Créée « à valider », sans destinataire. Un accord la passe « conclue » (sans remplaçant) : le calcul de l'armement, le planning et l'agenda lisent déjà les périodes cédées.

## Tâches

1. Migration 0050 et son test (lignes, rowid, index, `foreign_key_check`, `integrity_check`).
2. Socle, garde : `partirSansRemplacant` (gardes, créneau, quelques heures), `partirApresDemande` (demande restée sans preneur, close) ; qui tranche (chef de garde de l'équipe, chef de centre, adjoint, jamais le demandeur) ; `valider` et `refuserValidation` savent trancher, `annulerDemande` laisse l'agent annuler ; accord en cours de période coupé à maintenant ; expiration à la fin, pas au début.
3. Socle, manœuvres : `demanderManoeuvreAuChef` (quitter avec motif, rejoindre sans), accord qui change la convocation (publication et réponses suivent).
4. Lectures : vue (titre, motif aux seuls agent et chefs, gestes), compte « à traiter » en SQL, liste « À valider », cloche, planning et plaque (« Absent »).
5. Écrans : ligne « Partir sans remplaçant » dans le choix, mode `partir` des trois parcours (motif à l'étape « Vérifier »), « Partir sans remplaçant » sur une demande sans preneur, page manœuvre (quitter, rejoindre), lien depuis la prochaine manœuvre du Planning. Actions dans `ACTIONS`.
6. Tests e2e (CI) des deux parcours principaux.
7. Doc : fonctionnel, utilisation, décision 0058.
