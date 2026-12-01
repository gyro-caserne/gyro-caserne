# 0053, Suivi des activités du planning et relance

- **Contexte** : le suivi d'une manœuvre n'était visible que du chef de centre et de l'adjoint, et la seule relance était celle, automatique, du mercredi d'avant. Spec : `docs/superpowers/specs/2026-11-30-suivi-et-relance-design.md`.
- **Choix** :
  - un droit `SUIVRE_PLANNING`, dans un domaine « Activités du planning » de la fiche d'un rôle, attaché seulement à un rôle créé par le centre, tenu pour le centre ou une équipe ; refusé dans le socle à un rôle système, à un rôle tenu pour un comité et à un profil. Tenu pour le centre : toutes les manœuvres ; pour une équipe : celles qui la convoquent ;
  - `droits.suivre` sur une publication : auteur, modérateurs, ou ce droit pour une publication du planning. Sur un mur, les droits sont déjà lus par l'en-tête de la page : aucune requête de plus ;
  - la trace dans une table `relance_evenement`, clé (publication, jour) : une relance par événement et par jour ; un jeton conditionne l'écriture des notifications, pour que deux appuis simultanés n'en envoient qu'une série ;
  - la cloche réutilise `notification`, avec une colonne `relance_par` : la ligne montre le visage de qui relance et sa phrase ;
  - la migration ajoute la table et la colonne, et reconstruit à l'identique les deux tables des droits pour la nouvelle valeur (comme 0022, décision 0025) ;
  - celui qui relance n'est pas relancé lui-même ; s'il est le seul sans réponse, « Personne d'autre à relancer » ;
  - le super administrateur, sans fiche, ne relance pas (il voit la trace).
- **Pourquoi** : une table à clé unique règle la fréquence et les doubles appuis sans lecture de plus ; une colonne dans `notification` évite un genre de cloche de plus (marquée lue avec la publication).
- **Validé par** : le porteur, le 30/11/2026 (design) et le 01/12/2026 (droit réservé aux rôles créés par le centre) ; le reste dans la PR #143.
