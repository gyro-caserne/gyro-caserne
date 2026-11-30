# 0051, Chaîne des aptitudes dans les remplacements

- **Contexte** : un remplacement comparait les aptitudes contrôlées une à une. Un CA1 qui remplace un CE, ou un CE qui remplace un équipier, passait à tort par la validation du chef de garde. Spec : `docs/superpowers/specs/2026-11-30-lot-corrections-design.md`, point 1.
- **Choix** :
  - la règle du porteur, transitive : CA2 couvre CA1, CE et équipier ; CA1 couvre CE et équipier ; CE couvre équipier ; COD2 couvre COD1 ;
  - les niveaux sont ceux de l'armement (Réglages, Armement, « Correspondance des aptitudes »), avec une ligne de plus, « Équipier », reliée par le chef à l'aptitude d'équipier du centre. Aucune par défaut ;
  - une aptitude contrôlée du titulaire ne manque pas si le remplaçant a une aptitude valable dont le niveau la couvre. Une aptitude reliée à aucun niveau se compare telle quelle, comme avant ;
  - l'armement ne change pas : tout agent reste équipier, le niveau « Équipier » ne lui donne aucun poste de plus ;
  - pas de migration : le réglage reste un JSON ; enregistré avant ce lot, il se lit sans équipier.
- **Lectures** : aucune de plus. Le réglage est lu dans le batch du contexte des remplacements ; le calcul se fait une fois par agent comparé.
- **Pourquoi** : une seule correspondance pour l'armement et les remplacements, réglée au même endroit par le chef ; rien de propre à un centre dans le code.
- **Validé par** : le porteur, le 30/11/2026 (règle) ; le reste dans la PR.
