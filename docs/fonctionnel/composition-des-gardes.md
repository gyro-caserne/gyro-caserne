# Composition des gardes

Décision [0052](../decisions/0052-armement-des-gardes.md). Spec : `docs/superpowers/specs/2026-11-30-armement-des-gardes-design.md`.

## À quoi ça sert

Savoir à l'avance qu'une garde des 7 prochains jours ne peut pas faire partir l'engin témoin, prévenir le chef de garde, le chef de centre et l'adjoint, et aider à trouver un renfort.

## L'engin témoin

Un seul engin est calculé, le **témoin** : s'il est armé, les autres le sont. Il se règle dans Réglages, « Armement des engins », parmi les engins du réglage. Sans réglage, c'est le FPT s'il existe, sinon le premier engin. À Laillé, le chef choisira le CCRM.

Le témoin sert partout : l'armement des gardes, les renforts du [planning d'été](planning-d-ete.md) et la proposition de l'année suivante.

## Les notions

- **Postes d'un engin** (réglés par le centre) : CA tout engins, CA 1 agrès, CE, conducteur, agent. Au départ, VSAV et VTU : 1 CA 1 agrès, 1 CE (qui conduit), 1 agent ; FPT : 1 CA tout engins, 2 CE, 1 conducteur, 2 agents.
- **Niveaux** : le centre relie ses aptitudes aux niveaux (CA tout engins, CA 1 agrès, CE, équipier, COD2, COD1). Un agent plus qualifié tient un poste en dessous : un CA tout engins tient aussi CA 1 agrès ou CE ; un CA 1 agrès, CE ; un COD2, conducteur. Tout agent tient « agent ».
- **Tranche** : une nuit de semaine, ou 24 h le week-end et les jours fériés.
- **Morceau** : une part de tranche où la liste des présents ne change pas. Un remplacement court, un créneau ou un renfort coupe la tranche en morceaux.
- **Présents** d'un morceau : l'équipe d'astreinte, moins les remplacés, les absents (vacances, départ sans remplaçant accordé par un chef) et ceux qui ne sont pas opérationnels ; plus les remplaçants ; plus les renforts confirmés. Seuls les agents « opérationnel » comptent, avec leurs aptitudes valables ce jour-là.
- **Armé** : les présents tiennent tous les postes du témoin, une personne par poste.

## Calculé à l'écriture, jamais à l'affichage

L'état de chaque morceau des 7 prochains jours est gardé en base. Il est refait quand un fait change les présents : un remplacement conclu, validé, refusé après coup, annulé ou désisté ; un départ sans remplaçant accordé (seulement à l'accord : jusque-là, l'agent reste prévu), ou son retour (« Je reviens finalement ») ; un échange ; des vacances ; une aptitude ; un statut ; une équipe ; des semaines changées ; une fête ; l'été ; la publication d'une année ; un renfort ; le réglage d'armement ou du témoin. Seules les gardes touchées sont refaites. Chaque matin à 8 h, toute la fenêtre est refaite, avec le jour qui y entre. Les pages lisent l'état gardé.

## Les alertes

- Une garde qui devient non armée, ou qui entre dans les 7 jours en l'étant déjà : **une urgence par nuit ou journée de garde**, pas par morceau, au chef de garde de l'équipe, au chef de centre et à l'adjoint (tous, sans en écarter un). Une seule tant qu'elle reste non armée.
- Le texte dit la garde, les heures et ce qui manque : « Nuit du mardi 8 décembre, de 19 h à 7 h. Le CCRM n'est pas armé, il manque un CA 1 agrès. »
- Redevenue armée : une ligne simple dans la cloche (« Garde de nouveau armée »), sans sonnerie, et l'urgence passe en lue.
- **Mise en service** : au premier réveil, un seul récapitulatif des gardes non armées de la semaine dans la cloche des chefs, sans sonnerie. Les urgences commencent ensuite.

## La carte « Gardes à armer »

Sur l'accueil et dans Remplacements, pour chaque garde non armée où la personne peut agir :

- **Une demande en attente la couvre** : la carte mène à la demande (« Voir la demande de remplacement »), et le circuit habituel s'applique.
- **Je peux venir** : jusqu'au début du morceau (ensuite, nul ne pourrait confirmer), pour un agent opérationnel ni d'astreinte, ni absent, ni déjà engagé sur ce morceau (demande, renfort), et dont les aptitudes comblent au moins un poste manquant. La carte ne sonne sur le téléphone de personne.
- **Les chefs** (chef de garde de l'équipe, chef de centre, adjoint) voient chaque garde non armée et les renforts proposés : « Confirmer » ou « Décliner ». Le second qui agit lit « Déjà traité par X ».
- Un renfort vaut pour tout le morceau non armé, d'un seul bouton, sans saisie d'heures. Confirmé, l'agent compte dans les présents, apparaît au planning (« Renfort »), sur la plaque d'astreinte et dans son agenda. Il peut se retirer avant le début (« Ne plus venir ») : le chef de garde est prévenu et le calcul repart.
- L'été publié reste l'équipe de base : les renforts « Je peux venir » sont rangés à part, avec leur mention au planning.
- Un renfort n'entre pas dans le décompte des remplacements ; il reste à l'historique de l'agent (journal).

## Le renfort polyvalent

Un agent qui tient le rôle « Renfort polyvalent » (décision [0059](../decisions/0059-renfort-polyvalent.md)) vient en renfort de n'importe quelle équipe.

- **Jamais d'astreinte par son rôle** : il ne compte que sur les gardes qu'il rejoint, et celles de son équipe d'origine s'il en a une. Il reste libre pour les remplacements et en reçoit les demandes comme tout agent.
- **Rejoindre une garde**, dans Remplacements, « Rejoindre une garde » : les gardes des 7 prochains jours de toutes les équipes, puis toute la garde, quelques heures (les durées du remplacement court) ou un créneau à la minute, dans la garde. **Sans accord** : il compte aussitôt dans les présents, l'armement des gardes touchées est refait, le chef de garde de l'équipe est prévenu (« Renfort annoncé »). Il apparaît au planning (« Renfort »), sur la plaque et dans son agenda, et peut se retirer avant le début (« Ne plus venir »).
- Mêmes conditions qu'un renfort : opérationnel, ni d'astreinte, ni en vacances, ni engagé (demande, renfort) sur ces heures. Au moins 1 h, à venir.
- Sur la carte « Gardes à armer », il lit « Rejoindre cette garde » au lieu de « Je peux venir ».
- Les urgences « Garde non armée » de toutes les équipes sonnent chez lui.

## Ce que la fonction ne fait pas

- Elle ne calcule pas plusieurs engins ensemble et ne répartit pas les agents par engin au départ : c'est le rôle du CTA-CODIS et du chef d'agrès.
- Elle ne compte que les renforts confirmés, pas les disponibilités déclarées sans confirmation.
- Elle ne regarde pas au-delà de 7 jours : l'été et l'année suivante gardent leur propre calcul.

## Exemple

Lundi matin, la nuit de vendredi de l'équipe 2 n'a qu'un CE pour deux postes. Au réveil de 8 h, le chef de centre et l'adjoint reçoivent « Garde non armée, nuit du vendredi 13 novembre, de 18 h à 6 h. Le FPT n'est pas armé, il manque un CE. » Chloé, de l'équipe 3, voit la carte sur son accueil et appuie sur « Je peux venir ». L'adjoint confirme : la garde est armée, les chefs lisent « Garde de nouveau armée », et Chloé voit « En renfort » sur sa plaque et dans son agenda.
