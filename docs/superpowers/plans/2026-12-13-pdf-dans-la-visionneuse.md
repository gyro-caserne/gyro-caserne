# PDF dans la visionneuse (plan)

Constat du porteur sur iPhone : dans l'appli installée, la carte d'un PDF ouvrait le fichier en plein écran, sans retour. Décision : option A, le PDF s'ouvre dans la visionneuse des photos. TDD, commit et push à chaque étape verte, PR en brouillon dès le premier push.

## Tâches

1. **Serveur** : `/echanges/pdf/[id]?telecharger=1` répond en `Content-Disposition: attachment` (le fichier d'origine) ; sans paramètre, `inline` comme aujourd'hui.
2. **Rendu** (`lib/murs/visionner-pdf.ts`) : pdf.js en import dynamique (chargement partagé avec `lire-pdf.ts`) ; une page dessinée en JPEG à la taille de l'écran, `devicePixelRatio` compris, deux fois plus fine pour le zoom, 4 millions de pixels au plus ; seules la page vue et ses deux voisines restent en mémoire.
3. **Télécharger** : sur iPhone ou iPad, appli installée, le partage du fichier (`navigator.share({ files })`) ; ailleurs, un lien `download` vers `?telecharger=1`.
4. **Visionneuse** : un lien `data-pdf` l'ouvre (même pas d'historique que les photos) ; « Chargement du PDF… », puis les pages (« Page 2 sur 5 »), flèches, touches, glisser, « 2 sur 5 » ; en cas d'échec, le dire et renvoyer à « Télécharger ».
5. **Carte du mur** : `data-pdf`, le lien garde `href` et `target="_blank"` pour qui n'a pas JavaScript ; son nom accessible reste son texte, sans « dans un nouvel onglet ».
6. **Zoom** : le pincement du navigateur reste permis (`touch-action: pinch-zoom`) et le glisser se coupe quand la page est agrandie ; la finesse du rendu le rend lisible.
7. **e2e** : `pdf-sur-les-murs.spec.ts`, la carte ouvre la visionneuse, « Page 1 sur 1 », « Télécharger », « Fermer » ramène au mur ; un PDF de 3 pages pour la navigation.
8. **Doc** : `salons.md`, `publier-sur-un-mur.md`, décision 0010, `interface.md`, `README.md` technique.
9. Review par un sous-agent opus, PR prête, CI complète au vert.
