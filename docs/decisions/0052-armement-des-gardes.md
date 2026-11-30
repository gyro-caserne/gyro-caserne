# 0052, Armement des gardes

- **Contexte** : le chef de garde et le chef de centre découvraient trop tard qu'une astreinte ne pouvait pas faire partir l'engin de référence. Spec : `docs/superpowers/specs/2026-11-30-armement-des-gardes-design.md`.
- **Choix** :
  - un **engin témoin** réglable, dans le JSON du réglage d'armement (FPT par défaut, sinon le premier engin) ; il remplace `ENGIN_CALCULE` partout (gardes, été, année suivante) ;
  - l'état de chaque **morceau** de garde des 7 jours **stocké** (`garde_armement`), recalculé à l'écriture sur les seules tranches touchées et au réveil de 8 h ; les pages le lisent en une requête dans un batch existant ;
  - les gestes de remplacement calculent l'état d'après sur le contexte qu'ils ont déjà lu, la demande changée en mémoire, et l'écrivent dans leur batch sous la même condition : pas de lecture de plus ; un geste hors de la fenêtre n'écrit rien ;
  - les autres faits (vacances, aptitude, statut, équipe, semaines, fête, été, publication, réglage) relisent le contexte après la réponse (`recalculerGardes`, en arrière-plan) ;
  - une urgence par tranche tant qu'elle reste non armée (`alerte_garde`), au chef de garde de l'équipe, au chef de centre et à l'adjoint, tous ; redevenue armée, une ligne simple et l'urgence lue ; au premier réveil, un récapitulatif sans sonnerie (ligne `armement_en_service` du journal) ;
  - les renforts « Je peux venir » à part (`renfort_garde`), confirmés par le chef de garde, le chef de centre ou l'adjoint (« Déjà traité par X »), pour tout le morceau ; hors du décompte des remplacements ;
  - un genre de cloche à part (`avis_armement`) : `avis_ete` a une contrainte sur ses genres, que changer demandait de refaire la table.
- **Pourquoi** : la crainte du porteur sur le temps de calcul (offre gratuite, 10 ms) écarte le calcul à l'affichage ; le seul réveil quotidien préviendrait trop tard.
- **Validé par** : le porteur, le 30/11/2026 (design) ; le reste dans la PR #141.
