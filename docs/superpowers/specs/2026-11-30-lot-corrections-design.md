# Lot de corrections du 30/11 (design court)

Voie courte décidée par le porteur : pas de brainstorming. Une ligne par point, avec la règle.

1. **Correspondances d'aptitudes dans les remplacements.** Une aptitude contrôlée du titulaire ne manque pas si le remplaçant a une aptitude valable reliée à un niveau qui la couvre. Chaîne : CA2 couvre CA1, CE et équipier ; CA1 couvre CE et équipier ; CE couvre équipier ; COD2 couvre COD1. Les niveaux sont ceux de Réglages, Armement, avec une ligne de plus, « Équipier » (aucune aptitude par défaut). Une aptitude reliée à aucun niveau garde la comparaison exacte. Le calcul de l'armement ne change pas : tout agent reste équipier. Le réglage est lu dans le batch du contexte des remplacements (aucune requête de plus), sans migration : le JSON existant sans « équipier » se lit « aucune ». Vaut partout où `manque` sert (disponibles et leur tri, candidats, acceptation, validation par le chef, court, créneau, échange). Décision 0051.
2. **Carte d'ancienneté dans Moi.** Date d'engagement vide et agent non extérieur : la carte s'affiche quand même, mène à Mon profil (/profil) et dit « Date d’engagement à renseigner dans Mon profil ».
3. **« Sur mesure :Des droits ».** Le niveau figé (rôle ou profil en lecture seule) ne s'écrit plus collé à sa phrase par un deux-points : le nom du niveau sur sa ligne, en gras, la phrase dessous.
4. **e2e du remplacement court, le soir.** Le test choisit un début qui laisse le temps au parcours et lit la plage dans le récapitulatif une fois la page prête ; il vérifie la même chose (demande, acceptation, planning, refus possible), à toute heure.

Hors périmètre : horaires de garde, agenda, `.github/workflows`.
