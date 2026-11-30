# Armement des gardes (design)

Cadré avec le porteur du 25/11 au 30/11/2026.

## Pourquoi

Le chef de garde et le chef de centre découvrent trop tard qu'une astreinte ne peut pas faire partir l'engin de référence (absences, remplacements, aptitudes). L'appli connaît l'équipe, les absences, les remplacements et les aptitudes : elle peut prévenir à l'avance, et aider à trouver le renfort.

## Objectifs

1. **Engin témoin réglable** dans Réglages, Armement des engins : un engin choisi parmi ceux du réglage. Par défaut, le FPT s'il existe, sinon le premier engin du réglage. À Laillé, le chef choisira le CCRM. Le témoin sert **partout** (décision du porteur, 30/11) : armement des gardes, renforts du planning d'été, proposition de l'année suivante. `ENGIN_CALCULE` codé en dur disparaît.
2. **Calcul par créneau sur les 7 prochains jours.** Un créneau est un morceau d'astreinte où la liste des présents ne change pas : la tranche (nuit de semaine, 24 h du week-end ou d'un jour férié), coupée par les remplacements courts, les créneaux et les renforts.
3. **Présents** (règle validée par le porteur) : l'équipe d'astreinte du créneau, moins les remplacés, les absents (vacances) et les inaptes ; plus les remplaçants ; plus les renforts confirmés. Seuls les agents opérationnels comptent, avec leurs aptitudes valables à cette date. Les correspondances d'aptitudes sont celles de l'armement (CA2, CA1, CE, équipier ; COD2 couvre COD1).
4. **Armé** : les présents tiennent tous les postes du témoin, une personne par poste (calcul existant `armement`).
5. **Alerte** : un créneau des 7 prochains jours qui devient non armé envoie une **urgence** au chef de garde de l'équipe, au chef de centre et à l'adjoint (tous les deux, jamais dédoublonnés ; le second qui agit lit « Déjà traité par X »). Le texte dit le créneau et ce qui manque : « Nuit du mardi 8 décembre, de 19 h à 7 h : le CCRM n'est pas armé, il manque un CA1. » Quand le créneau redevient armé, une ligne simple les prévient et l'urgence se range.
6. **Carte de besoin** sur l'accueil et dans Remplacements, pour un créneau non armé :
   - **A** : si une demande de remplacement en attente couvre ce créneau, la carte la montre et mène à son acceptation (circuit actuel).
   - **B** : sinon, « Je peux venir » pour les agents qui ne sont ni d'astreinte, ni absents, ni déjà engagés sur ce créneau et dont les aptitudes comblent au moins un poste manquant. Le chef de garde confirme ou décline. Confirmé, l'agent est **renfort** : il compte dans les présents, apparaît au planning, sur la plaque d'astreinte et dans son agenda. Il peut se retirer avant le début (le chef de garde est prévenu, le calcul repart).
7. **Calcul à l'écriture, jamais à l'affichage** (crainte du porteur sur le temps de calcul) : l'état de chaque créneau est stocké. Il est recalculé quand un fait qui change les présents est écrit (remplacement conclu ou annulé, échange, court, créneau, vacances, aptitude, inaptitude, statut, équipe, semaine changée, fête, été, publication d'une année, renfort confirmé ou retiré, réglage d'armement ou du témoin), sur les seuls créneaux touchés, et au réveil quotidien pour le jour qui entre dans la fenêtre des 7 jours. Les pages lisent l'état stocké.

## Précisions (relecture du 30/11)

- **Alertes** (porteur) : une garde qui entre dans les 7 jours en étant déjà non armée est signalée. **Une urgence par nuit ou par journée de garde**, pas par morceau de créneau. **À la mise en service**, un seul récapitulatif des gardes non armées de la semaine dans la cloche des chefs, sans sonnerie.
- **Qui confirme un renfort** (choix de Claude, d'après la règle du porteur sur l'adjoint) : chef de garde, chef de centre et adjoint ; le second qui agit lit « Déjà traité par X ». Couvre l'équipe sans chef de garde et le chef de garde absent.
- **Durée d'un renfort** (choix de Claude) : tout le créneau non armé, d'un seul bouton, sans saisie d'heures.
- **Été publié** (choix de Claude) : les plages d'été sont l'équipe de base ; les renforts « Je peux venir » sont rangés à part, avec leur mention au planning.
- **Décompte** (choix de Claude) : un renfort n'entre pas dans le décompte des remplacements ; il reste dans l'historique de l'agent.

## Non-objectifs

- Pas de calcul de plusieurs engins ensemble, ni de répartition des agents par engin au départ.
- Pas de disponibilités déclarées sans confirmation : seuls les renforts confirmés comptent.
- Pas d'armement au-delà de 7 jours (l'été et l'année suivante gardent leur propre calcul).

## Anti-objectifs

- Un calcul qui ralentit les pages : chaque page lit l'état stocké en une requête au plus, dans un `base.batch` existant.
- Réveiller tout le centre : seuls les chefs reçoivent l'urgence ; la carte de besoin ne fait pas de notification sur le téléphone des agents.
- Une alerte qui clignote : une seule urgence par créneau tant qu'il reste non armé.

## Approches

- **Choisie** : état stocké par créneau (table additive), recalculé à l'écriture sur les créneaux touchés et au réveil quotidien. Les pages lisent seulement.
- **Écartée** : calcul à l'affichage (simple mais coûteux à chaque page, refusé par le porteur).
- **Écartée** : calcul seulement au réveil quotidien (léger mais en retard : un remplacement conclu à 17 h ne préviendrait que le lendemain).

## Contraintes

- Offre gratuite Cloudflare (10 ms de calcul par requête) : banc avant et après apparié sur l'accueil, l'acceptation d'un remplacement et le réveil ; `budget.test.ts` vert sans relever de plafond. Le recalcul à l'écriture doit tenir dans la requête qui écrit (créneaux touchés seulement).
- Migration qui ne fait qu'ajouter (état des créneaux, renforts, témoin dans le JSON du réglage).
- Non-régression du planning d'été et de la proposition de l'année suivante : avec le témoin réglé sur le FPT, résultats identiques à aujourd'hui.
- Charte, RGAA, téléphone d'abord ; textes sans « · », tiret cadratin ni deux-points entre deux idées ; urgences sans humour ni animation.
- Doc : `docs/fonctionnel/composition-des-gardes.md` réécrite (le témoin remplace « seul le FPT »), pages d'utilisation (« Comment venir en renfort ? », « Que faire quand une garde n'est pas armée ? », réglage du témoin), décision.

## Laissé au constructeur

- Le découpage exact des créneaux et la forme du stockage.
- Le tracé du renfort au planning et sur la plaque, dans l'esprit des remplaçants.
- Les phrases des notifications et de la carte, dans l'esprit de celles ci-dessus.
