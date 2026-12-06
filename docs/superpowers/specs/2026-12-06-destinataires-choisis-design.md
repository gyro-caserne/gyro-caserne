# Remplacement : choisir plusieurs collègues (design)

Demande du porteur, le 06/12/2026. Validé.

## Pourquoi

Un chef d'agrès qui se fait remplacer n'a pas besoin de prévenir tout le centre, seulement ceux qui ont les mêmes aptitudes. Aujourd'hui, l'étape « À qui ? » ne propose que « Tout le monde » ou un seul collègue.

## Ce qui change

1. **Étape « À qui ? »** de « Une ou plusieurs gardes », « Un créneau » et « Quelques heures aujourd'hui » :
   - « Tout le monde » reste le premier choix ;
   - ou des **collègues précis, cochés**, autant que voulu, dans la liste des seuls collègues libres sur la période (liste actuelle, ceux qui ont les aptitudes contrôlées du demandeur en tête) ;
   - un raccourci en tête de liste, **« Cocher ceux qui ont mes aptitudes »**, coche d'un geste les collègues libres à qui rien ne manque (règle `manque` avec la chaîne d'aptitudes) ;
   - « Quelques heures aujourd'hui » : « Tout le monde » coché par défaut, comme aujourd'hui.
2. **Ensuite** : seuls les cochés sont prévenus (mêmes notifications, règle de nuit) ; le premier qui accepte remplace ; un coché qui refuse laisse la demande ouverte aux autres cochés ; « Ouvrir à tous » élargit d'un geste, bien visible sur la page de la demande, surtout pour « Quelques heures aujourd'hui » ; le remplacement partagé (prendre une partie) marche pour les cochés comme pour un envoi à tous.
3. **Un seul collègue coché** se comporte exactement comme le choix d'un collègue précis aujourd'hui (non-régression).
4. **Échange** : inchangé, un seul collègue.

## Contraintes

- Migration seulement additive (liste des destinataires choisis).
- Contrôles côté socle : un envoi fabriqué ne peut viser que des collègues libres sur la période ; nombre borné.
- Non-régression des façons de se faire remplacer, du partage, de l'armement et des expirations.
- Offre gratuite Cloudflare : aucune requête de plus au chargement ; budget.test.ts vert sans relever de plafond.
- Charte .claude/skills/charte-gyro/SKILL.md (sobre, jamais un style « fait par une IA ») ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji ; RGAA (cases à cocher accessibles, annonce du nombre coché) ; téléphone d'abord.
- Doc : me-faire-remplacer.md, me-faire-remplacer-quelques-heures.md, me-faire-remplacer-sur-un-creneau.md, docs/fonctionnel/remplacements-et-echanges.md, une décision.
