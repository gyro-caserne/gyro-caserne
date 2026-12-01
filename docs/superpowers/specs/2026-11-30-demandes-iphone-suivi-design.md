# Demandes, écran iPhone après le clavier, suivi en un geste (design court)

Voie courte décidée par le porteur : pas de brainstorming. Une section par point, avec ses règles.

## 1. Demandes aux référents

- **Précision du référent.** Qui suit la demande (`prisePar`, titulaire, chef de centre ou adjoint, mêmes droits qu'aujourd'hui) a un nouveau geste `preciser`, permis à toute étape non finie (ni faite, ni refusée, ni annulée), question posée ou non. Avant toute prise en compte, il prend d'abord la demande (« Je la prends en compte ») ; un collègue qui ne la suit pas la reprend d'abord. Ce geste écrit une ligne `precision` au fil (pas de migration : le type existe), sans changer l'étape ni la question en attente. L'agent est prévenu (cloche et téléphone, lieu « demandes »), titre « Précision de Paul Martin », le texte en détail. Pas au journal, comme les précisions de l'agent.
- À l'écran, sous le fil : « Ajouter une précision » pour qui suit la demande, comme pour l'agent (« Votre réponse » pour l'agent tant qu'une question attend).
- **Limite.** `LIMITE_DEMANDE` passe à 1 000 caractères (demande et messages du fil). La colonne est un texte libre : aucune migration. Les phrases d'erreur disent « 1 000 caractères au plus ».
- **Compteur.** Un petit composant commun, `Compteur`, sous toute zone de texte qui a une limite : rien sous 80 % de la limite, puis « 480 sur 500 » (« caractères » lu par les lecteurs d'écran). Le compteur est relié à la zone par `aria-describedby`. Une zone `aria-live="polite"` n'annonce que les paliers (80 %, 90 %, limite atteinte), jamais chaque frappe. `Champ` le pose seul pour ses zones de texte ; les zones écrites à la main (publication, modification d'une publication, commentaire, messagerie, motifs et notes des remplacements, réservations et engins) le posent aussi.

## 2. iPhone, écran décalé après le clavier

- Défaut connu de WebKit (appli installée) : à la fermeture du clavier, la page reste décalée. Un seul écouteur, posé dans le layout racine, seulement sur iOS (iPhone, iPad) : à la perte du focus d'un champ (`focusout`) et au redimensionnement de `visualViewport`, si plus aucun champ n'a le focus, la page est remise en place (`scrollTo` à la position courante, dans un `requestAnimationFrame`). Rien sur Android ni sur ordinateur.
- Aggravants repérés : la barre du bas (`position: fixed`) et les barres « Enregistrer » collantes (`BarreActions`, `position: sticky`). Inchangées : la remise en place suffit à les replacer.
- Preuve finale : l'essai du porteur sur iPhone, en préprod.

## 3. Suivi d'une publication en un geste

- Pour qui voit le suivi (auteur et modérateurs, `droits.supprimer`), la ligne de présence d'un événement (« 4 présents, 1 absent, 0 incertain ») et la ligne de confirmation d'une annonce (« 12 sur 38 ont confirmé ») sont des liens, avec un chevron, vers le suivi (sur le mur : la page de la publication, à `#suivi` ; sur cette page : `#suivi`). Pour les autres, la ligne reste du texte.
- « Voir le suivi » quitte « Plus ». Aucune requête de plus.

Hors périmètre : `.github/workflows`, la base.
