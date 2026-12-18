# Notifications

## À quoi ça sert

Savoir, sans ouvrir l'appli, qu'il se passe quelque chose qui vous concerne ; et retrouver dans la cloche ce qui est arrivé.

## Ce qui envoie une notification

Tout ce qui concerne l'agent, et seulement cela, jamais à l'auteur lui-même :

- **une publication** sur un mur qu'il lit. Le périmètre du mur fait foi : une publication du mur de l'équipe 2 ne va qu'à l'équipe 2. Le chef de centre et son adjoint, qui lisent tous les murs, reçoivent tout. Une manœuvre du planning annoncée sur « Le centre » ne va qu'à ses convoqués ;
- **un commentaire** sous une de ses publications ;
- pour le **renfort polyvalent** (décision [0059](../decisions/0059-renfort-polyvalent.md)) : les murs des équipes qu'il choisit dans Moi, Notifications, « Équipes en renfort » (aucune par défaut) ; ailleurs, seulement une mention nommée ou un commentaire sous sa publication. Les urgences « Garde non armée » de toutes les équipes sonnent toujours ;
- **une mention** (@) dans une publication ou un commentaire d'un mur qu'il voit, « Marc Petit vous a mentionné (Le centre) », ou **@tous** (chef de centre, adjoint, rapporteur sur le mur de son comité, ou un rôle qui a le droit « Mentionner tout le mur », une fois par jour), « Marc Petit prévient tout le mur (Le centre) ». La personne mentionnée l'apprend par sa mention, pas une deuxième fois par la publication ou le commentaire. Une mention ajoutée en modifiant une publication ne prévient que qui ne l'a pas encore été (voir [décision 0056](../decisions/0056-mentions.md)) ;
- **un message** dans une de ses conversations (au téléphone seulement : les messages ont déjà leur pastille sur Échanges) ;
- **une réservation** : une demande à trancher chez qui gère la ressource, l'accord, le refus ou l'annulation chez le demandeur (voir [Réservations](reservations.md)) ;
- **un avis** de remplacement, de l'été ou d'anomalie (voir [Remplacements](remplacements-et-echanges.md), [Planning d'été](planning-d-ete.md), [Anomalies](anomalies.md)) ;
- **un souhait d'anniversaire** d'un collègue, le jour de son anniversaire (voir [Murs](salons.md#anniversaires)), « … vous souhaite un joyeux anniversaire 🎂 » ;
- **une félicitation** d'un collègue, le jour d'un palier d'ancienneté, « … vous félicite pour vos 10 ans de service 🎖️ ». Le chef de centre et l'adjoint lisent aussi dans la cloche les paliers dans 30 jours, sans envoi au téléphone, avec un e-mail (voir [Ancienneté](anciennete.md)) ;
- **la vigilance rouge**, à tous les agents, quand le département y passe (voir [Météo et vigilance](meteo-et-vigilance.md)) ;
- **une nomination** faite à la main (fiche de l'agent, Qui fait quoi, fiche d'un rôle ou d'un comité) : « Vous êtes nommé Chef de garde », le périmètre et qui a nommé, le même texte dans la cloche et au téléphone. Pas pour l'import du fichier de l'effectif, ni pour un retrait (voir [Accès et attributions](acces-et-attributions.md)) ;
- **une urgence du centre**, pour le chef de centre et l'adjoint (plus bas).

Seul qui peut lire la publication ou la conversation **au moment de l'envoi** est prévenu.

## Urgences du centre (chef de centre, adjoint)

Le chef de centre et l'adjoint en fonction ne sont dérangés que pour l'urgent, à toute heure, jamais pour leur propre geste :

| Urgence | Quand | Lien |
|---|---|---|
| « VTU indisponible » | un engin rendu indisponible (anomalie bloquante) | la page de l'engin |
| Remplacement sans remplaçant | la relance de la veille, à 8 h, d'une demande sans remplaçant | la demande |
| « Équipe 2 sans chef de garde demain » | la veille de la relève, à 8 h, quand l'équipe d'astreinte n'a pas de chef de garde nommé (d'après le roulement et le planning publié, sans tenir compte des groupes d'été) | Qui fait quoi |

- Chaque urgence a aussi sa ligne dans la cloche (anomalie, remplacement, ou suivi du centre pour l'équipe sans chef).
- Moi → Notifications, en premier : « Urgences du centre », avec son interrupteur. « Tout couper » les coupe aussi ; l'écran prévient alors : « Vous ne recevrez plus les urgences du centre (engin indisponible…) ».
- La liste est fixée par l'appli, sans réglage. Une équipe sans chef n'est signalée qu'une fois par relève.

## Suivi du centre (chef de centre, adjoint)

- Caserne → **Suivi du centre** : ce qui s'est passé au centre, du plus récent au plus ancien, une ligne par action, avec le lien (« Claire Martin a modifié la manœuvre Feux de forêt », « Rémi Leroy a pris en compte la demande d'habillement d'Alice Martin »). Les **trois derniers mois** seulement : le journal, lui, garde tout. Le super administrateur y a accès aussi.
- En haut, des filtres : **Tout**, **Planning**, **Nominations**, **Demandes**, **Agents** et **Réglages** (Demandes : habillement, anomalies, réservations, remplacements validés ou refusés ; une fiche d'engin modifiée tombe dans Agents, même action que la fiche d'un agent). Le filtre est dans l'adresse : on peut garder le lien. Seule l'arrivée dans le suivi compte pour une visite : passer d'un filtre à l'autre garde le repère au même endroit.
- Un trait **« Avant votre dernière visite »** sépare les nouveautés du reste.
- 25 lignes à la fois ; « Voir les plus anciennes » ajoute les 25 suivantes sous la liste (sans JavaScript, la page suivante remplace la liste).
- Ce qui est suivi : le planning et les manœuvres, les nominations et retraits, les réglages (rôles, comités, profils, engins, ressources, armement, écusson, aptitudes), les fiches des agents, les décisions sur les demandes (habillement, anomalies, réservations à valider), les remplacements validés ou refusés par le chef de garde. Rien de privé : ni les conversations, ni « mon profil », ni les publications, commentaires ou réservations d'un agent.
- Dans la cloche, **une seule ligne** : « Suivi du centre : 3 nouveautés depuis votre dernière visite », sans envoi au téléphone ; ses propres actions ne comptent pas. Elle compte pour 1 dans le chiffre de la cloche et sur la pastille de l'icône ; ouvrir le suivi la remet à zéro. Au-delà de 99, le compte s'arrête ; seules les 1 000 dernières actions du journal, et celles des trois derniers mois, comptent.
- Un agent effacé y reste « Ancien agent ».

## Chef de centre et adjoint

L'adjoint est un chef de centre : il reçoit exactement les mêmes notifications et peut faire les mêmes gestes. Si l'un agit avant l'autre (valider ou refuser un remplacement, annuler une demande, prendre en charge ou clore une anomalie, rouvrir une prise, prendre en compte une demande à un référent sans titulaire, trancher une réservation), le second reçoit un message clair, « Déjà traité par Claire Martin », et rien n'est écrit deux fois. Si aucun des deux n'agit, la ligne reste dans la cloche : à eux de s'organiser.

## Chefs et demandes adressées aux référents

- Dès qu'un référent est nommé (référent engins pour les anomalies, référent habillement, gestionnaire d'une ressource), le chef de centre et l'adjoint ne reçoivent plus la demande au téléphone ni par e-mail : elle passe dans leur suivi. Le chef de garde de l'équipe d'astreinte reste prévenu des anomalies.
- Sans référent nommé, le chef et l'adjoint restent prévenus : ce sont eux qui traitent.
- Les urgences leur arrivent toujours.

## E-mail aux référents

- Une **nouvelle** demande adressée à un référent part aussi par e-mail à chacun de ceux qui la reçoivent en notification : nouvelle demande d'habillement, anomalie signalée (et nouvelles anomalies d'une prise de garde), réservation à valider. Pour une anomalie, seulement à qui ne la reçoit pas au téléphone (aucun appareil abonné, ou « Tout couper » ou le sujet Engins coupé) : sinon, il l'a déjà. Un rôle créé par le chef avec ce droit reçoit donc les e-mails.
- Texte simple : le titre, ses deux lignes et le lien vers la demande. La suite de la demande (questions, prise en compte) reste dans l'appli.
- Moi → Notifications → « Recevoir les demandes par e-mail », activé par défaut, pour qui tient un rôle. « Tout couper » ne coupe pas les e-mails.
- L'e-mail part après la réponse : un échec (adresse refusée, Brevo en panne) n'empêche jamais la demande. Brevo, offre gratuite : 300 e-mails par jour.

## Au téléphone

- Moi → Notifications → « Activer sur ce téléphone ». Dix appareils au plus par agent : au-delà, le plus ancien laisse sa place.
- L'activation ne reste jamais bloquée. Chaque étape a un délai maximal (60 s pour répondre à la demande d'autorisation, 15 s pour le service de notifications du téléphone, 10 s pour notre serveur). Un échec affiche ce qui manque et quoi faire (la petite cloche de la barre d'adresse, les réglages du téléphone, la connexion, l'économie de données, la batterie), avec « Réessayer ».
- Une autorisation déjà donnée n'est pas redemandée. Si la demande reste sans réponse 5 s, elle n'est sans doute pas affichée : la marche à suivre s'affiche pendant que l'appli attend encore. Sur Samsung Internet, dans l'appli installée, la demande reste parfois cachée : l'écran propose de passer par le navigateur (même adresse, Moi, Notifications, « Activer sur ce téléphone »), qui partage l'autorisation avec l'appli.
- Chaque échec, et chaque demande qui tarde, laisse une ligne au journal du serveur (« Activation des notifications, étape autorisation-lente, samsung, appli installée ») : l'étape, la famille du navigateur et si l'appli est installée, rien sur la personne. On voit venir un modèle de téléphone qui n'y arrive pas.
- Sur iPhone, il faut d'abord ajouter l'appli à l'écran d'accueil (exigence d'Apple) : l'écran l'explique, étapes à l'appui (voir « Installer l'appli » plus bas).
- La notification dit le lieu et l'auteur (« Publication d’Élodie Martin (Équipe 2) », « Message de Romain », « Message de Manon dans Départ de Thomas ») et le début du texte. Pas de photo.
- La toucher ouvre sa page et marque lue sa ligne de la cloche, quelle qu'elle soit. Publications, commentaires, réservations et remplacements : leur page les marque déjà lues. Avis de l'été (dont le rappel des vacances) et anomalies, que leur page ne marque pas : la notification passe par la même adresse que la cloche (`/notifications/ouvrir`). Sans ligne de cloche (un message, une demande de réservation à trancher, une vigilance rouge) : sa page, directement.
- Plusieurs messages d'une même conversation se remplacent : une seule notification par conversation à l'écran. De même, une demande de remplacement a sa notification, qui porte son numéro : deux demandes ne se remplacent pas.
- **De 22 h à 7 h**, un avis de remplacement ne sonne pas au téléphone : la ligne de la cloche suffit. Une demande courte, une demande expirée (le titulaire reste d'astreinte) et les urgences sonnent toujours.
- Plusieurs semaines changées d'équipe d'un coup : **un seul avis** par personne, qui les dit toutes, avec ses remplacements touchés.
- Délai : tout de suite (quelques secondes) jusqu'à 20 téléphones ; au-delà, le reste dans les dix minutes, puis dix minutes de plus par tranche de 40 (« Le centre » avec 100 appareils : 20 tout de suite, le reste en 20 minutes au plus). Une notification refusée par le téléphone n'est pas renvoyée. Un envoi interrompu de notre côté (coupure de Cloudflare) n'est pas perdu : il repart 5 à 15 minutes plus tard (plus tôt si quelqu'un publie entre-temps). Il remplace la notification encore affichée au lieu de s'ajouter, et ne recouvre jamais une notification plus récente de la même conversation ou publication.

## La pastille sur l'icône

- L'icône de l'appli installée porte le **chiffre de la cloche plus les messages non lus** : la cloche (non lues, remplacements à valider, messages signalés pour qui modère, réservations à trancher) et la pastille d'Échanges (conversations perso et de groupe, coupées comprises, comme sur Échanges). La cloche, elle, ne compte toujours pas les messages.
- Appli fermée, chaque notification reçue apporte le nombre du moment, et la pastille se met à jour. Appli ouverte, elle suit la cloche, relue après chaque lecture, et la pastille d'Échanges, relue toutes les 30 s et pendant la lecture d'une conversation. Déconnecté, elle s'efface.
- iPhone (16.4 ou plus récent, appli sur l'écran d'accueil) et ordinateur (Chrome ou Edge, appli installée) : le nombre. Android : souvent un simple point, selon le téléphone. Ailleurs : rien.
- Une notification coupée (mur, conversation, « Tout couper ») n'arrive pas, et une lecture faite sur un autre appareil ne se voit pas tout de suite : la pastille se met à jour à la prochaine notification reçue, ou à l'ouverture de l'appli.

## Installer l'appli

- **Accueil** : tant que l'appli n'est pas installée, un encart discret. Sur iPhone, les deux gestes (Partager, puis « Sur l'écran d'accueil »), avec l'argument : sans installation, ni notification ni pastille. Avec Chrome ou Edge (Android, ordinateur), le bouton « Installer Gyro Caserne », qui ouvre la fenêtre d'installation du navigateur. Ailleurs (Firefox, par exemple), rien sur l'Accueil.
- « Plus tard » cache l'encart **5 jours** sur ce navigateur.
- **Moi → Installer l'appli** : toujours là, sauf dans l'appli installée ; donne aussi le chemin du menu du navigateur quand il n'y a pas de bouton.
- Rien sur la page de connexion. Déjà installée : rien nulle part.
- Pas à pas : [Comment installer l'appli sur mon téléphone ?](../utilisation/installer-l-appli.md).

## Couper

- **Par sujet** : Moi, puis Notifications, puis « Par sujet », un interrupteur par sujet. **Remplacements** ; **Mentions** (quand on le mentionne avec @) ; **Engins** (anomalies et prises de garde) ; **Demandes aux référents** ; **Planning** (l'été, les semaines changées, les manœuvres) ; **Anniversaires et nominations** (anniversaires, félicitations, nominations). Coupé, le sujet ne sonne plus au téléphone et reste dans la cloche (cloche seule, sans téléphone). Les urgences du centre ne se coupent pas avec ces sujets : elles ont leur interrupteur.
- **Un mur ou une conversation** : le haut-parleur dans son en-tête (barré quand c'est coupé). Une seule cloche à l'écran : celle de l'appli. Une coupure vaut pour tout ce qui vient de ce lieu, commentaires sous ses propres publications compris.
- **Tout** : l'interrupteur « Tout couper au téléphone » de Moi → Notifications, qui liste aussi ce qui est coupé, avec « Réactiver ». Il coupe aussi les urgences du centre.
- **Les urgences du centre** (chef, adjoint) et **les e-mails des demandes** (qui tient un rôle) : leurs interrupteurs dans Moi → Notifications.
- Couper ne retire que le son du téléphone : la cloche de l'appli montre toujours tout. Aucune notification n'est impossible à couper.

## La cloche

- Un fil : une ligne par publication, commentaire, mention, réponse à une réservation, avis de remplacement, de l'été, d'anomalie ou de nomination, du plus récent au plus ancien, « Aujourd'hui » puis « Plus tôt » (50 lignes au plus).
- Le chiffre compte les **non lues**. Toucher une ligne de la cloche la marque lue, quelle qu'elle soit, puis ouvre sa page. Ouvrir un mur marque lues ses publications ; ouvrir une publication la marque lue avec ses commentaires. Ouvrir une demande de remplacement marque lus ses avis ; ouvrir l'été (chef) marque lus les avis qui y mènent (« vacances changées »), pas le rappel de donner ses vacances, qui mène à « Mes vacances ». Le chiffre baisse dès la page ouverte. Une ligne non lue se reconnaît à son titre en gras et à son point ; les lecteurs d'écran disent « Non lu ». « Tout marquer comme lu » en haut du fil.
- En tête, pour le chef et l'adjoint, la ligne du **suivi du centre** quand il y a du nouveau.
- Puis **« À trancher »** : les remplacements à valider (une aptitude contrôlée manque au remplaçant) pour qui valide, et les demandes de réservation pour qui gère la ressource. Ils comptent tant que personne n'a tranché (une demande de réservation sonne une fois au téléphone).
- Pour qui modère, les messages signalés restent en tête et comptent tant qu'ils ne sont pas traités (sans notification au téléphone). Le super administrateur ne voit qu'eux.
- « À ne pas manquer » (répondre à un sondage, à un événement) reste sur l'Accueil.

## Les règles

- Les notifications de plus de 30 jours sont effacées chaque nuit.
- Au départ d'un agent, ses appareils, ses notifications et ses coupures sont effacés. Se déconnecter désabonne l'appareil : un téléphone partagé ne reçoit plus les notifications du compte qui l'a quitté.
- Pas d'heures calmes réglables : de 22 h à 7 h, les avis de remplacement et les mentions (@tous compris) ne sonnent pas au téléphone (la ligne de la cloche reste, rien ne part au matin), sauf une demande courte, une demande expirée et les urgences ; pour le reste, le mode « Ne pas déranger » du téléphone s'en charge. Pas d'alerte opérationnelle : c'est le rôle du CTA-CODIS.

## Ce que la fonction ne fait pas (encore)

Rappels programmés, e-mail pour la suite d'une demande, récapitulatif quotidien, réglage de ce qui est urgent, urgence « garde sous l'armement minimum » (lot à part), réactions qui notifient.

## Exemple

Élodie publie « Manœuvre samedi 9 h » sur le mur de l'équipe 2. Romain (équipe 2) reçoit sur son téléphone « Publication d’Élodie Martin (Équipe 2) », avec « Manœuvre samedi 9 h » ; la cloche de son appli et l'icône sur son écran d'accueil passent à 1. Il touche la notification : la publication s'ouvre, le chiffre retombe, sur l'icône aussi. Manon, qui a coupé le mur de l'équipe 2, ne reçoit rien au téléphone, mais la publication est dans sa cloche.

Plus tard, Thomas écrit à Romain dans la messagerie. Sa cloche reste à 0, mais l'icône passe à 1 avec la notification : c'est le message non lu. Il l'ouvre : l'icône s'efface.
