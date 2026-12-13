# Partir sans remplaçant, quitter ou rejoindre une manœuvre (design)

Demande du porteur, le 13/12/2026. Validé.

## Pourquoi

Un agent qui ne trouve pas de remplaçant n'a aujourd'hui aucun moyen, dans l'appli, de se retirer d'une garde ou d'une manœuvre ; et un agent ne peut pas demander à rejoindre une manœuvre où il n'est pas convoqué. Tout passe par l'accord d'un chef, pour que l'armement ne se dégrade jamais sans décision.

## Approches

- Une « demande au chef » commune (garde ou manœuvre ; partir ou rejoindre), qui reprend le parcours des remplacements (options de durée) et l'écran de réponse des chefs. **Choisi**.
- Écarté : un simple avis au chef sans accord (l'armement pourrait tomber sans décision) ; un parcours séparé par cas (doublons d'écrans et de règles).

## Ce qui change

### Partir sans remplaçant (garde)

1. Ouvert aux agents prévus avec leur équipe sur la période (planning publié). Un remplaçant ou un renfort garde ses moyens actuels (« Se désister », « Ne plus venir »), pas ce nouveau bouton.
2. Deux entrées : « Partir sans remplaçant » directement, dans le choix de « Me faire remplacer », à côté des autres façons ; et dans une demande de remplacement restée sans preneur (elle devient la demande au chef, la demande de remplacement est close).
3. Mêmes options de durée que le remplacement : une ou plusieurs gardes, créneau ouvert (date et heure à la minute), quelques heures. À l'avance, aussi loin que l'année est publiée.
4. Motif toujours demandé : liste courte « Malade », « Imprévu professionnel », « Imprévu familial », « Autre », précision facultative. Visible par l'agent et les chefs seulement.
5. Accord d'un chef : chef de garde de l'équipe sur la période (s'il n'est pas le demandeur), chef de centre ou adjoint. Le premier qui répond tranche ; les autres lisent « Déjà traité par X ».
6. Jusqu'à l'accord, l'agent reste prévu : planning, composition et armement inchangés. Si la période commence sans réponse, la demande reste ouverte jusqu'à sa fin ; un accord en cours de période vaut à partir de ce moment.
7. Accord : l'agent sort de la composition (planning et plaque l'indiquent sans le motif, par ex. « Absent »), l'armement est recalculé et l'alerte « Garde non armée » part si besoin. Refus : l'agent reste prévu et en est prévenu. L'agent peut annuler sa demande tant qu'elle n'est pas tranchée.

### Manœuvres

8. Quitter une manœuvre où l'on est convoqué : motif et accord d'un chef (chef de garde de l'équipe convoquée, chef de centre ou adjoint ; pour une manœuvre de tout le centre, chef de centre ou adjoint). Accord : l'agent n'est plus convoqué (publication de la manœuvre et agenda suivent).
9. Rejoindre une manœuvre où l'on n'est pas convoqué : demande sans motif, accord d'un chef (mêmes chefs). Accord : l'agent apparaît parmi les convoqués et dans son agenda. Pas d'objet pour une manœuvre de tout le centre.
10. Point d'entrée : sur la manœuvre (Planning, prochaine manœuvre), à côté de « Échanger ma place ».

## Contraintes

- Contrôles côté socle (qui peut demander, qui peut trancher, double réponse, envoi fabriqué). Le chef qui tranche est noté.
- Notifications comme les remplacements à valider (cloche, compteur « à traiter »).
- Migration seulement additive. Aucune requête de plus au chargement ; `budget.test.ts` vert ; recalcul de l'armement limité aux gardes touchées (décision 0052).
- Toute nouvelle action de formulaire dans `ACTIONS` (`page-au-journal.ts`).
- Charte `.claude/skills/charte-gyro/SKILL.md` ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji ; RGAA.
- Doc : `remplacements-et-echanges.md` et `disponibilites-et-absences.md` (fonctionnel, la cible « absence » devient réelle), `composition-des-gardes.md`, pages d'utilisation (« Comment partir sans remplaçant ? », « Comment rejoindre une manœuvre ? »), une décision.

## Lot suivant (pour mémoire, non inclus)

Rôle « Renfort polyvalent » (joker) : droit sur un rôle créé par le centre ; membre de tous les murs d'équipe sans être d'astreinte d'office ; choisit les équipes qui le font sonner (par défaut les gardes non armées) ; rejoint une garde directement, sans accord, mêmes options de durée, chef de garde prévenu ; reste libre pour les remplacements. Lancé après la fusion du lot des PDF.
