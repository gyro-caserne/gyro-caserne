# PDF sur les murs (design)

Demande du porteur, le 13/12/2026. Validé.

## Pourquoi

Les agents veulent partager des documents (notes de service, comptes rendus) sur les murs, sans offre payante : le stockage R2 demande un moyen de paiement (décision 0010).

## Approches

- A. Convertir chaque page en photo : tout passe par l'existant, mais un PDF de 6 pages prend environ 1 Mo, le zoom est flou, rien à télécharger ni à chercher.
- B. **Choisi** : garder le PDF tel quel dans la base des photos, avec une photo de la page 1 en aperçu. Fidèle, souvent plus léger (100 à 300 Ko pour 6 pages de texte), gratuit. Ouverture dans la visionneuse du téléphone (hors de l'appli sur certains Android).

## Ce qui change

1. Dans « Publier » (murs et murs de comité), le bouton photo accepte aussi un PDF. Un seul PDF par publication, avec ou sans photos. Pas en commentaire ni en messagerie.
2. 2 Mo au plus (limite d'une ligne D1). Au-delà : « Ce PDF dépasse 2 Mo. ». Une mesure du temps de calcul à l'envoi confirme ce plafond (offre gratuite, 10 ms) ; sinon on descend à 1 Mo et on le dit dans la PR.
3. Le PDF va tel quel dans la base des photos (`PHOTOS`), même parcours que les photos (écrire les octets, puis la publication, effacer si la seconde écriture échoue). La jauge de Réglages le compte ; supprimer la publication l'efface.
4. Aperçu : le téléphone rend la page 1 en photo avant l'envoi avec pdf.js, chargé seulement à ce moment (import dynamique), réduit comme une photo (`reduire-photo.ts`, 200 Ko). Si le rendu échoue (PDF protégé…), carte sans aperçu. Le nombre de pages est lu au même moment.
5. Sur le mur : une carte avec l'aperçu, le nom du fichier, le nombre de pages et le poids (« Note de service, 3 pages, 240 Ko »). Un appui ouvre le PDF (servi avec `Content-Type: application/pdf`, `Content-Disposition: inline` et le nom du fichier), accessible aux seuls agents qui voient ce mur.
6. Un fichier Word est refusé : « Enregistrez-le d'abord en PDF. ».
7. Droits : quiconque peut publier sur le mur peut y joindre un PDF.

## Contraintes

- Contrôles côté socle : type réel vérifié par la signature `%PDF-`, taille, un seul PDF, mur autorisé, envoi fabriqué refusé.
- Migration seulement additive. Aucune requête de plus au chargement des murs ; `budget.test.ts` vert.
- pdf.js : version fixée, justifiée dans la PR et `docs/technique/`, jamais dans le paquet chargé par défaut.
- Charte `.claude/skills/charte-gyro/SKILL.md` : carte plate, icône à l'encre sans tuile. Aucun « · », tiret cadratin, deux-points entre deux idées, emoji. RGAA (nom accessible de la carte, clavier).
- Sans JavaScript : le PDF s'envoie quand même, sans aperçu.
- Doc : `publier-sur-un-mur.md`, docs/fonctionnel concerné, décision 0010 complétée ou nouvelle décision.
