# Murs (salons)

## À quoi ça sert

Diffuser l'information du centre et organiser les événements, avec **peu de murs** et l'important qui vient à chacun sur son **accueil**, sans faire le tour des salons. Remplace la vingtaine de canaux Slack (voir la [spec](../superpowers/specs/2026-10-28-murs-design.md) pour ce que devient chaque canal).

## Quatre sortes de murs

| Mur | Qui lit | Qui publie | Qui modère et épingle |
|---|---|---|---|
| **Le centre** | tous les agents | chef de centre, adjoint | chef de centre, adjoint |
| **Vie du centre** | tous les agents | tous les agents | chef de centre, adjoint |
| **Équipe N** (un par équipe, créé tout seul) | les membres de l'équipe | les membres et le chef de garde | le chef de garde |
| **Comité** (un par comité) | les membres du comité | les membres | le rapporteur |

- Le chef de centre, l'adjoint et le super administrateur lisent et modèrent **tous** les murs.
- Les droits se déduisent de l'appartenance du jour (équipe, comité, rôle) : rien à régler mur par mur. Ouvrir un mur à d'autres agents (un référent qui publie dans « Le centre », par exemple) viendra dans un prochain lot. Les extérieurs, voir plus bas.
- Les agents **partis** ou **suspendus** n'ont accès à aucun mur.
- Les **extérieurs** (réserve citoyenne, retraités) n'ont que les murs que leur profil leur ouvre (Réglages, Profils, partie « Murs ouverts ») : Le centre, Vie du centre et des comités en cours, jamais une équipe. En **lecture**, ils voient les publications, en sont prévenus et confirment une annonce. En **écriture**, ils commentent, aiment, votent, répondent aux événements convoqués à tout le mur (ils comptent alors parmi les convoqués) et publient, sauf sur Le centre où un agent ne publie pas non plus. Ils ne modèrent jamais. Ils comptent parmi les membres du mur pour « qui a lu », et leur « À ne pas manquer » reprend ces murs. Voir [0042](../decisions/0042-murs-ouverts-a-un-profil.md).
- Le mur d'une **équipe désactivée** passe en **lecture seule**.
- Le mur d'un **comité dissous** devient une **archive en lecture seule**, visible du chef de centre, de l'adjoint et du super administrateur seulement : les anciens membres n'y ont plus accès.
- Pas de sous-salon : chaque publication a son fil de commentaires.

## La page Échanges

En haut, deux onglets : **« Murs »** et **« Messages »** (la [messagerie](messagerie.md), avec le nombre de messages non lus). Les murs sont rangés en sections, dans un ordre fixe (voir la [spec du lot 2](../superpowers/specs/2026-10-29-echanges-chaleureux-design.md)) :

1. **En-tête** : Gyro et le nombre de nouveautés depuis la dernière visite ; le bouton **« Écrire »** ouvre le formulaire de publication.
2. **« Aujourd'hui au centre »** : les anniversaires du jour, chacun avec **« Souhaiter »** (voir Anniversaires plus bas) et le prochain événement où la personne est convoquée sans avoir répondu.
3. **« Le centre »** : une grande carte rouge « Officiel », avec les annonces à confirmer et la dernière publication.
4. **« Mes groupes »** : mon équipe, Vie du centre, puis mes comités. Plus de deux comités sans nouveauté : ils sont repliés sous « Autres comités ».
5. **« Supervision »**, repliée : les équipes et comités que le chef, l'adjoint ou le super administrateur voient sans en être membres.

Chaque mur a sa **couleur** et son **icône** : rouge et maison pour Le centre, turquoise et ballon pour Vie du centre, la couleur et le numéro de l'équipe, l'icône du comité (choisie dans Réglages › Comités, sinon tirée de son thème). Son nom est toujours écrit : la couleur ne porte jamais seule l'information. Chaque ligne montre la dernière publication, son heure et le nombre de nouveautés.

**À l'ordinateur**, sur un mur : la liste à gauche, le mur au milieu, et à droite « Aujourd'hui au centre » et **« À venir »** (les 3 prochains événements où la personne est convoquée ; celui qui a commencé y reste, « En cours, depuis 19 h », jusqu'à sa fin). Sur un écran moins large (1024 à 1279 px), cette colonne passe sous le mur, pour qu'on la lise et l'atteigne au clavier dans le même ordre.

## Qui voit

En tête de chaque mur, une bande à sa couleur dit à quoi il sert (sur le mur d'une équipe, « Votre équipe d'astreinte » pour ses membres et son chef de garde ; « Une équipe d'astreinte du centre » pour le chef de centre ou l'adjoint qui lit le mur d'une autre équipe) et **qui le voit** : « Visible par tous les agents du centre (38) », « Visible par les 9 membres de l'équipe 1, le chef et l'adjoint ». Le nombre compte les membres du mur, sans les superviseurs. Le formulaire de publication répète cette phrase sous le choix du mur.

## Une publication

Elle se prépare sur sa propre page (« Écrire », ou « Publier dans … » depuis un mur) : on y choisit le mur, puis le genre. Un texte, jusqu'à 4 photos, un PDF, et un **type** :

- **Message** (par défaut) ;
- **Annonce** : peut demander une **prise de connaissance**, réservée aux modérateurs du mur ;
- **Événement** : date et heure, lieu, **convoqués** (tout le mur ou des équipes ; sur un mur d'équipe, l'équipe), réponse **Présent / Absent / Incertain** jusqu'au début de l'événement. Un événement n'a pas d'heure de fin : il dure **3 h** (une manœuvre du planning a la sienne). Pendant ce temps, il est marqué « En cours » (écrit, pas seulement en couleur) et les boutons de réponse disparaissent ;
- **Bravo** : une réussite (examen, compétition).

Chaque publication montre le **visage** de son auteur (ses initiales sur la couleur de son équipe, gris s'il n'en a pas ou s'il est parti) et son rôle (« Chef de centre », « Adjoint », « Chef de garde »). Chaque type a sa carte : l'annonce à confirmer, avec son bandeau « Annonce à lire et confirmer » et « 12 sur 38 ont confirmé » (le nombre est visible de tous, les noms restent réservés à l'auteur et aux modérateurs) ; l'événement, avec une tuile calendrier et, à côté, l'heure, le lieu et les convoqués, son texte dessous sur toute la largeur, puis les présents et trois boutons qui portent chacun un signe et un mot ; le bravo,, avec des confettis et Gyro en tenue de victoire (« J'aime » y devient « Applaudir »).

Le texte d'une publication est en poids normal, le gras restant au nom de l'auteur. Sur un mur, un texte de plus de six lignes environ est replié, avec un bouton « Lire la suite » qui le déplie sur place (« Réduire le texte » le replie). Sans JavaScript, le texte reste entier ; la page de la publication le montre toujours en entier, et les commentaires ne sont jamais repliés.

En option, un **sondage** : une question, 2 à 10 réponses, une seule par personne, ou **plusieurs** si l'auteur coche « Plusieurs réponses possibles » (cases à cocher, puis « Voter » ; les résultats donnent le pourcentage des votants et leur nombre, « 3 votants »). Les votes sont **anonymes** par défaut ; l'auteur peut cocher « Noms visibles par l'auteur et les modérateurs » : le sondage le dit alors à chacun avant le vote (« L'auteur et les modérateurs voient qui a choisi quoi. »), et le **suivi** de la publication montre chaque réponse avec ses noms, les sans-réponse (membres du mur, ou convoqués d'un événement) et, hors événement, « Relancer » (une fois par jour : « Julie Martin vous demande de répondre au sondage « Quel soir ? ». »). Un sondage anonyme ne dit jamais qui a voté quoi, ni qui n'a pas voté. Ces deux choix ne se changent pas après la publication ; les sondages publiés avant ce réglage restent anonymes. Le sondage a une date d'**ouverture** (maintenant, par défaut) et de **clôture** (préremplie dans 7 jours ; pour un événement, à son début, sans dépasser un an après l'ouverture). La clôture tombe après l'ouverture, moins d'un an après, et pour un événement au plus tard à son début. Avant l'ouverture, il s'affiche « Ouvre le … » et refuse les votes. Pendant qu'il est ouvert, les résultats s'affichent **une fois qu'on a voté**, pour ne pas orienter le vote ; l'auteur et les modérateurs les voient toujours, et ils ne sont même pas envoyés au téléphone de qui n'a pas voté. On peut changer son vote. Le sondage d'un événement (le petit-déjeuner d'une manœuvre, par exemple) est **réservé à ses convoqués** : les autres voient « Sondage réservé aux convoqués. », et il ne leur est pas rappelé. Fermé, il refuse les votes et montre les résultats **à tous**. Les dates ne se changent pas après la publication. Un sondage publié avant les dates reste ouvert. Voir [Comment créer un sondage ?](../utilisation/comment-creer-un-sondage.md).

### Au nom d'un comité

Le **rapporteur** d'un comité peut publier **au nom du comité**, et seulement dans **Vie du centre**. Sur l'écran de publication, quand il choisit Vie du centre, un choix « Publier en tant que » propose « Moi » (par défaut) ou le nom de chacun des comités qu'il anime. Sans JavaScript, ce choix est toujours affiché, avec la mention « Dans Vie du centre seulement. ». Un simple membre, un ancien rapporteur, le chef de centre qui n'est pas rapporteur, ou le rapporteur d'un comité dissous ne voient pas ce choix, et le serveur refuse s'il est forcé.

La publication porte alors l'**icône et le nom du comité**, avec « par Prénom Nom » dessous. Dans la cloche et sur le téléphone, la notification dit « Amicale a publié dans Vie du centre ». Dans la liste Échanges, l'aperçu de Vie du centre la montre sous le nom du comité (« Amicale : Repas… »). La personne reste l'auteur. Elle seule modifie la publication (les modérateurs suppriment, comme pour toute autre), « Répondre en privé » lui écrit, et le journal garde son nom avec celui du comité. Le choix ne se change pas après la publication, et la signature reste même si l'auteur n'est plus rapporteur ou si le comité est dissous. Les événements, les sondages et les autres murs ne changent pas.

Exemple : le rapporteur de l'Amicale annonce le repas de Sainte-Barbe dans Vie du centre au nom de l'Amicale. Chacun voit « Amicale, par Julie Martin ».

Autour de chaque publication : « J'aime », commentaires (l'auteur ou un modérateur peut les fermer), épingle (modérateurs, dix publications épinglées au plus par mur). L'auteur modifie ou supprime ; un modérateur supprime. La suppression est inscrite au journal, sans le contenu.

**Renfort polyvalent.** Un agent qui tient ce rôle (décision [0059](../decisions/0059-renfort-polyvalent.md)) lit, publie et commente sur le mur de chaque équipe active, sans le modérer. Il n'est membre, pour la cloche, le « lu par » et « À ne pas manquer », que de son équipe et des équipes qu'il suit (Moi, Notifications) ; les autres sont repliées sous « Autres équipes ». On peut le mentionner sur tous ces murs. Il n'est jamais convoqué à un événement par ce seul rôle.

**Mentions (@).** Dans une publication ou un commentaire, taper @ propose les personnes qui voient le mur (recherche par prénom et nom, sans accent ni majuscule ; au clavier, flèches puis Entrée ou Tab, Échap pour fermer). La mention est enregistrée par identifiant et s'affiche « @Chloé Durand », en gras. **@tous** est réservé au chef de centre, à l'adjoint, et au rapporteur sur le mur de son comité, sans limite. Un rôle créé par le centre peut aussi recevoir le droit « Mentionner tout le mur » (référent pharmacie, référent technique) : ses titulaires écrivent @tous une fois par jour (heure de Paris), sur les murs où ils publient, ou, pour un rôle tenu pour une équipe, sur le mur de cette équipe s'ils en sont membres. Supprimer le texte ne rend pas le @tous du jour. Au-delà, l'envoi est refusé (« Vous avez déjà prévenu tout le mur aujourd’hui. ») et @tous n'est plus proposé ce jour-là. Un @tous déjà là quand on modifie ne compte pas. Le super administrateur n'écrit jamais @tous. Une personne d'un profil extérieur peut être mentionnée, mais @ ne lui propose personne. La longueur se compte sur le texte tel qu'on le voit. En modifiant, seules les mentions ajoutées sont contrôlées. Au départ d'un agent, quand ses données sont effacées, ses mentions deviennent « @Ancien agent ». Le serveur vérifie tout : on ne mentionne que des personnes qui voient le mur, et le nom affiché est toujours le vrai (un envoi fabriqué n'y gagne rien). Le texte reste du texte : une mention ne fait jamais passer de HTML. La personne mentionnée est prévenue (voir [Notifications](notifications.md)). Décision [0056](../decisions/0056-mentions.md).

**Photos d'un commentaire.** 2 au plus, réduites dans le navigateur comme celles des publications (même circuit, même base de photos), pas de fichier. Elles s'affichent en petit sous le commentaire ; la visionneuse les enchaîne, à part de celles de la publication. Supprimer le commentaire les supprime, octets compris.

Sur le mur, une publication n'a pas de menu « Plus ». « Répondre en privé » y est un lien discret à côté de « Commenter ». Épingler, fermer ou rouvrir les commentaires, modifier et supprimer se font en bas de la page de la publication, dans « Gérer la publication », pour qui en a le droit ; un lien « Gérer » y mène toujours depuis la carte du mur, même commentaires fermés ou mur en lecture seule. La suppression, grave, se déplie, dit ce qui sera perdu et demande « Je confirme », puis ramène au mur, qui affiche « Publication supprimée ». Le suivi reste à portée par la ligne de présence ou de confirmation.

### Selon la présence de Gyro

Couleurs, visages et cartes restent à tous les niveaux. Gyro (en-tête, bravo) n'apparaît pas en Sobre, reste immobile en Équilibré et s'anime une fois à l'arrivée en Vivant ; « Réduire les animations » l'arrête. La phrase d'en-tête prend une pointe d'humour en Vivant.

## La prise de connaissance

Sur une annonce, l'auteur (modérateur) coche « Demander une prise de connaissance ». Chaque agent du mur voit le bouton **« Pris connaissance »**, sur le mur et dans « À ne pas manquer ». L'auteur et les modérateurs voient, dans le **suivi** de la publication, qui l'a fait et qui pas encore. Pour un événement, le suivi liste présents, absents, incertains et sans réponse. Une liste de plus de 5 noms est repliée (« Voir les 28 noms »), son nombre et « Relancer » restant en vue ; une liste courte reste ouverte. Ils l'ouvrent d'un geste en appuyant sur la ligne de confirmation (« 12 sur 38 ont confirmé ») ou de présence (« 4 présents, 1 absent, 0 incertain »), marquée d'un chevron ; pour les autres, la ligne reste du texte. Quand personne n'est attendu, ils gardent la ligne « Aucune confirmation attendue » vers le suivi. Pour une manœuvre du planning (signée « Planning »), le suivi s'ouvre aussi à qui a le droit « Suivre les activités du planning » (voir [Accès et attributions](acces-et-attributions.md)), avec les résultats du petit-déjeuner.

**Relancer** : dans le suivi d'un événement, à côté de « Sans réponse (n) », le bouton « Relancer » prévient les convoqués qui n'ont pas répondu (pas ceux qui ont répondu « Incertain », ni celui qui relance) : « Marc Petit vous demande de répondre à la manœuvre du dimanche 13 décembre. » (« à l'événement » hors planning), au téléphone et dans la cloche, vers la publication. Relancent l'auteur, les modérateurs du mur et, pour le planning, les titulaires du droit. Une relance par événement et par jour (heure de Paris), toutes personnes confondues : ensuite, tous lisent « Relancé aujourd'hui par X ». Rien pour un événement annulé ou commencé ; quand personne n'est à relancer, « Tout le monde a répondu ». Le serveur vérifie tout : un envoi fabriqué ne passe pas, deux appuis au même moment ne relancent qu'une fois.

## « À ne pas manquer » sur l'accueil

Sur l'accueil, quelle que soit la casquette :

1. les **demandes de remplacement** reçues qui attendent une réponse (« Accepter ou refuser ») ;
2. les **événements à venir ou en cours** où la personne est convoquée, avec les boutons de réponse ; la veille, l'événement est marqué « Demain ». Commencé, il reste jusqu'à sa fin (3 h après le début, ou l'heure de fin d'une manœuvre), marqué « En cours », sans boutons : il n'attend plus rien de la personne ;
3. les **annonces à prendre en compte** (90 derniers jours), avec le bouton « Pris connaissance » ;
4. les **sondages ouverts** auxquels elle n'a pas répondu (pas avant leur ouverture, plus après leur clôture) ;
5. les **publications épinglées** récentes (30 jours) de ses murs ;
6. une ligne par mur avec des nouveautés depuis sa dernière visite (« Amicale », « 3 nouveautés »). Le super administrateur, qui n'a pas de fiche où retenir ses visites, n'a pas ces compteurs, ni ici ni dans Échanges.

Sous « Bonjour », une phrase compte ce qui attend un geste (« 2 publications vous attendent ») : annonces, événements sans réponse, sondages. La cloche ne les reprend pas ; elle signale les nouvelles publications et les commentaires (voir [Notifications](notifications.md)).

## Anniversaires

« Vie du centre » souhaite chaque jour l'anniversaire des agents dont la date de naissance est inscrite, **sans l'âge**. Chacun peut le couper dans « Mon profil » (« Afficher mon anniversaire », activé par défaut), où il peut aussi inscrire sa date de naissance.

**« Souhaiter »** (décision [0033](../decisions/0033-souhaiter-un-anniversaire.md)) : à côté de chaque anniversaire du jour (« Aujourd'hui au centre », et sous le bandeau de Vie du centre au téléphone). Un appui, rien à écrire : l'agent fêté reçoit dans sa cloche, et sur son téléphone si les notifications sont activées, « Paul Martin vous souhaite un joyeux anniversaire 🎂 ». Le bouton devient « Souhaité ». Une fois par collègue et par anniversaire ; rien pour son propre anniversaire, ni pour le super administrateur, qui n'a pas de fiche. Rien n'est publié sur le mur.

L'agent fêté voit sur son accueil, toute la journée, qui le lui a souhaité : « Paul Martin et Marc Petit vous l'ont souhaité. » (trois noms, puis « et 4 autres collègues »). Les souhaits sont effacés la nuit suivante, quand l'agent masque son anniversaire ou change sa date dans « Mon profil », et au départ de l'un ou l'autre.

Les **paliers d'ancienneté** du jour s'y ajoutent, avec « Féliciter » (voir [Ancienneté de service](anciennete.md)).

Exemple : Zoé a 30 ans. Paul ouvre Échanges, voit « Zoé Bernard fête son anniversaire » et appuie sur « Souhaiter ». Le téléphone de Zoé vibre ; sur son accueil, « Paul Martin vous l'a souhaité. »

## Photos

- Réduites dans le navigateur avant l'envoi (côté long 1 600 px, moins pour une photo très détaillée), en JPEG ou WebP, **200 Ko au plus** chacune.
- Rangées dans **une base à part**, réservée aux photos, sans coût : elle tient 500 Mo, environ 1 800 photos. La page Réglages montre la place prise (« Photos : 120 Mo sur 500 Mo ») au chef de centre, à l'adjoint et au super administrateur, avec une alerte à partir de 80 %. Voir [0010](../decisions/0010-photos-dans-leur-base.md).
- **Privées** : servies seulement à qui peut lire le mur, jamais par une adresse publique.
- Sur le mur, les photos d'une publication s'affichent en **mosaïque**, avec les mêmes marges et les mêmes coins : une seule est montrée entière, sans recadrage, hauteur limitée ; deux côte à côte ; trois avec une grande à gauche et deux petites empilées ; quatre deux par deux.
- Un appui sur une photo l'ouvre en grand, sans quitter la page. Les photos d'une même publication s'enchaînent : glisser du doigt à gauche ou à droite, flèches à l'écran sur ordinateur, touches gauche et droite ; « 2 sur 4 » dit où l'on en est, et le changement est annoncé aux lecteurs d'écran. Glisser vers le bas, « Fermer », Échap ou le retour du téléphone ferment, et toute la visite ne compte que pour un pas d'historique (l'appli installée sur iPhone n'a pas de bouton retour). Avec « Réduire les animations », on passe d'une photo à l'autre sans mouvement. Le contour de focus ne se montre qu'au clavier. Sans JavaScript, le lien mène à la photo. Les photos des messages, de la prise de garde et des anomalies s'ouvrent de même, une par une.
- Supprimer une publication supprime ses photos.

## PDF

- Un PDF par publication au plus (note de service, compte rendu), avec ou sans photos, sur tous les murs où l'on publie. Pas dans un commentaire ni dans la messagerie. **1 Mo au plus** : au-delà, « Ce PDF dépasse 1 Mo. ». Un fichier Word est refusé : « Enregistrez-le d'abord en PDF. ». Un seul PDF : « Un seul PDF par publication. ».
- Le PDF est gardé tel quel, dans la base des photos ; la jauge de Réglages le compte. Avant l'envoi, le téléphone fait une photo de sa page 1 (l'aperçu) et compte ses pages. Un PDF protégé, ou un envoi sans JavaScript, part sans aperçu.
- Sur le mur, une carte sous le texte : l'aperçu, le nom du fichier, le nombre de pages et le poids (« Note de service, 3 pages, 240 Ko »). Un appui l'ouvre dans la visionneuse des photos, sans quitter l'appli. « Chargement du PDF… » s'affiche, puis les pages, dessinées au fil de la lecture, une à une (« 2 sur 5 »), avec les mêmes gestes que les photos. Le pincement agrandit la page. « Télécharger » donne le fichier d'origine (sur iPhone, appli installée, par le menu de partage, par exemple « Enregistrer dans Fichiers »). Un PDF qui ne s'affiche pas (protégé, ou un téléphone trop ancien) le dit et renvoie à « Télécharger ». Sans JavaScript, le PDF s'ouvre dans un nouvel onglet.
- **Privé**, comme les photos : seuls ceux qui voient le mur l'ouvrent. Supprimer la publication l'efface ; la conservation de 24 mois aussi.
- Pourquoi 1 Mo et pas 2 : voir [0010](../decisions/0010-photos-dans-leur-base.md).

Exemple : le chef de centre publie sur « Le centre » une annonce avec la note de service du mois en PDF (3 pages, 240 Ko). Chacun voit la première page sur le mur, ouvre le PDF d'un appui, le lit page à page et revient au mur par « Fermer ».

## Conservation

- Les publications sont **effacées après 24 mois** (réglage du centre, `conservationPublicationsMois`), chaque nuit : avec leurs photos, commentaires, « J'aime », réponses aux événements, votes, prises de connaissance et les lignes de la cloche qui y mènent. Les **épinglées** restent ; un événement reste 24 mois après sa date.
- Une publication **épinglée** est gardée tant qu'elle l'est ; désépinglée, elle part la nuit suivante si elle a passé l'âge. Un événement daté après la limite est gardé jusqu'à ce que sa date la passe.
- Une manœuvre du planning reste au planning ; seule son annonce sur « Le centre » part.
- Ce que l'appli publie (les manœuvres annoncées) est signé **« Planning »**, avec l'icône du calendrier, jamais des initiales ; pareil dans la cloche. Quand une personne modifie ou annule la manœuvre, la publication dit « Modifiée par Claire Martin, le 18/11 à 19 h 02 », et la notification « Manœuvre modifiée par Claire Martin : Feux de forêt » (« annulée par » pour une annulation). Le journal des gestes (qui a publié, supprimé…) reste.
- Pourquoi : voir [0023](../decisions/0023-conservation-des-publications.md).

Exemple : le 7 novembre 2026, la nuit efface ce qui a été publié avant le 7 novembre 2024, sauf les consignes épinglées sur « Le centre ».

## Ce que la fonction ne fait pas (pour l'instant)

- Messages privés : voir [Messagerie](messagerie.md).
- Recherche, fichiers autres que des photos et un PDF (Word, tableurs).
- Ouvrir un mur à d'autres agents (un référent qui publie dans « Le centre »), fermer un mur aux agents, ouvrir un mur d'équipe.

## Exemple

Le chef de centre publie dans « Le centre » l'annonce « Nouvelles consignes ARI » et demande une prise de connaissance. Chaque agent la trouve en tête de son accueil et appuie sur « Pris connaissance ». Une semaine plus tard, le suivi de l'annonce indique : « 31 ont pris connaissance, 4 pas encore », avec leurs noms.
