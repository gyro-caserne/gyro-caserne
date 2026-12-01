# Suivi des activités du planning et relance (plan)

Spec : [2026-11-30-suivi-et-relance-design.md](../specs/2026-11-30-suivi-et-relance-design.md). TDD, commit et push à chaque étape verte.

## Choix de construction

- Droit `SUIVRE_PLANNING` (« Suivre les activités du planning »), après `GERER_PLANNING`. Tenu sur le centre : toutes les manœuvres ; sur une équipe (rôle créé par le centre, tenu pour une équipe) : les manœuvres qui convoquent cette équipe.
- Fiche du rôle : un domaine de plus, « Activités du planning » (Rien de plus, Suivre), dont la phrase dit que les réponses deviennent visibles nom par nom.
- Trace : table `relance_evenement` (publication, jour, par, le, jeton), clé (publication, jour) : une relance par événement et par jour, deux clics simultanés n'en écrivent qu'une, et les notifications ne partent que si la ligne écrite est la sienne (jeton).
- Cloche : colonne `notification.relance_par` (ajoutée, vide sinon) : la ligne dit « Marc Petit vous demande de répondre à la manœuvre du dimanche 13 décembre. ».
- Migration : nouvelle table et nouvelle colonne ; `profil_droit` et `responsabilite_droit` reconstruites à l'identique pour la liste des droits (comme 0022, décision 0025).
- Droits sur une publication : `droits.suivre` (auteur, modérateurs, ou droit de suivi pour une publication « Planning »). Sur un mur, le droit est lu par `droitsDe`, déjà lu par l'en-tête de la page : aucune requête de plus.

## Tâches

1. Socle, droit : liste, migration, `suivre` dans les droits d'une publication (mur et page), suivi ouvert au titulaire, résultats du sondage. Tests.
2. Socle, relance : `relancer`, trace dans `suiviPublication`, ligne de cloche. Tests (droits, annulé, commencé, personne à relancer, une par jour, jeton, Incertain exclu, message).
3. Web : geste `relancer`, bloc Suivi (bouton, « Relancé aujourd'hui par X », « Tout le monde a répondu »), ligne de présence, cloche, fiche du rôle. Tests de page, budget.
4. E2E (CI) : relance depuis le suivi d'une manœuvre.
5. Doc : utilisation, fonctionnel, décision. PR en brouillon dès le premier push de code.
