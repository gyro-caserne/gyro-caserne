# Fichiers en texte base64 (correctif)

**Cause** : la liaison D1 de workerd change tout paramètre `Uint8Array` ou `ArrayBuffer` en liste de nombres (`Array.from`), puis en JSON. Un BLOB relu revient aussi en liste de nombres. Pour un PDF de 800 Ko, environ 200 ms de calcul : la requête est coupée (10 ms sur l'offre gratuite).

**Choix** (validé par le porteur) : les nouveaux fichiers s'écrivent en texte base64 ; les anciens restent en BLOB, lus tels quels.

1. **Migration** `migrations-photos/0002` : `donnees_base64` (texte, facultatif) dans `photo` et `pdf`, par `ALTER TABLE … ADD`. Aucune table rebâtie : `donnees` reste obligatoire et reçoit un BLOB vide (`x''`, écrit dans la requête, sans paramètre).
2. **Socle** : `enTexte` (écriture) et `octetsDe` (lecture des deux formats) dans `schema-photos.ts`, avec `Buffer`. Écriture : `avecPhotos`, `avecPdf`. Lecture : `lireOctets`, `pdfDePublication`, par `fichierLu` (texte base64, ou `hex(donnees)` pour un ancien BLOB). Effacement et ménage : par identifiant, inchangés.
3. **Jauge** : `taille` vaut la place prise (longueur du texte base64 pour un nouveau fichier). Calcul de la jauge inchangé.
4. **Garde** : la base de test refuse tout `Uint8Array` ou `ArrayBuffer` passé en paramètre, aux deux bases : chaque test de chaque chemin la traverse.
5. **Tests** : migration (anciennes lignes intactes), écriture en texte, lecture des deux formats (photo et PDF), jauge, effacement.
6. **Banc** : avant et après, 200 Ko et 1 Mo, sous Node et sous workerd.
7. **Doc** : décision 0010, `fonctionnel/salons.md`, décision 0023, `technique/socle.md` (environ 1 800 photos).
