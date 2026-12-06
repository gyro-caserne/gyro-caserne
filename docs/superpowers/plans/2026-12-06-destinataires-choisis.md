# Remplacement : choisir plusieurs collègues, plan

Spec : `docs/superpowers/specs/2026-12-06-destinataires-choisis-design.md`. Exécuté en TDD par Claude, un commit par tâche verte.

## Modèle

- Migration 0047, un ajout seul sur `demande_remplacement` : `choisis` (texte JSON, la liste des collègues cochés), vide sinon.
- **Un seul coché** : `cible_id`, comme aujourd'hui, `choisis` vide. Rien ne change pour cette demande.
- **Plusieurs cochés** : `cible_id` vide, `choisis` rempli, et les seuls cochés en destinataires. Le reste suit la règle d'une demande ouverte (« Pour moi », compteur, acceptation, partie prise, désistement, expiration, relance, armement), qui lit déjà les destinataires.
- Ce que `choisis` change : rien d'autre que les cochés n'est prévenu (pas de libres en partie à l'envoi) ; « Ouvrir à tous » reste offert au demandeur (efface `choisis`, prévient les autres disponibles) ; quand le dernier coché refuse, ou que plus aucun ne reste après un désistement ou un refus du chef, la demande passe « refusée » et le demandeur est prévenu, comme un collègue précis aujourd'hui.
- Contrôles du socle : entiers distincts, ni soi ni inconnu, opérationnels, libres sur toute la période (`disponible`), au plus 50.

## Tâches

1. **Base.** Migration 0047 et son test ; colonne dans `schema.ts`.
2. **Envoi.** `demanderRemplacement`, `demanderCreneau`, `demanderRemplacementCourt` prennent `choisis` ; un seul : le chemin `cibleId`. Tests : seuls les cochés reçoivent (avis, envois, nuit), refus d'un envoi fabriqué (pris, d'astreinte, soi, doublon, trop), un seul coché identique à un collègue précis.
3. **Ensuite.** Refus d'un coché, du dernier ; acceptation, partie prise, désistement et refus du chef qui ne laisse personne ; « Ouvrir à tous » (gardes, créneau, court) ; expiration et relance ; « Pour moi » et compteur de l'en-tête.
4. **Lectures.** `VueDemande.choisis` (les cochés, avec qui a refusé), `gestes.ouvrir` aussi pour une demande à des cochés, `ouverte` faux pour elle.
5. **Écrans.** `ListeCollegues` en cases à cocher pour un remplacement (radio pour l'échange), raccourci « Cocher ceux qui ont mes aptitudes », nombre coché annoncé ; `pour` répété dans l'adresse (demander, créneau) ; étape « À qui ? » de « Quelques heures » (« Tout le monde » coché d'office) ; page de la demande : les cochés et « Ouvrir à tous » en vue. Aucune action nommée nouvelle.
6. **Calcul.** `budget.test.ts` avec un envoi à des cochés ; banc apparié avant (main) et après sur l'envoi et « Pour moi ».
7. **Doc et e2e.** Trois pages d'utilisation, la page fonctionnelle, décision 0057 ; e2e `remplacement-destinataires.spec.ts` (CI).

## Points d'attention

- Tests existants : aucune attente ne devrait changer ; toute exception est listée dans la PR.
- Textes : sans « · », tiret cadratin, deux-points entre deux idées, emoji.
