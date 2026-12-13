# Rôle « Renfort polyvalent » (design)

Demande du porteur, le 13/12/2026. Validé.

## Pourquoi

Dans un centre, certains agents viennent en renfort de n'importe quelle équipe, selon les besoins : un « joker ». Ils doivent voir où on a besoin d'eux, et venir sans attendre d'accord.

## Approches

- A. **Choisi** : membre de toutes les équipes, tout le temps (murs, gardes), en choisissant les équipes qui le font sonner.
- B. Écarté : membre d'une équipe seulement le temps de son renfort ; il ne verrait pas le mur avant de venir.
- Rejoindre une garde : **directement, sans accord** (choix du porteur, « il a le rôle de joker ») ; le chef de garde est prévenu. Écarté : l'accord d'un chef comme pour « Je peux venir ».

## Ce qui change

1. Un droit « Renfort polyvalent », que le centre coche sur un rôle qu'il a créé, comme « Suivre les activités du planning » et « Mentionner tout le mur » : jamais sur un rôle système, de comité ni sur un profil. Exemple de rôle : « Renfort polyvalent ».
2. Son titulaire est membre de tous les murs d'équipe (lire, publier, commenter comme un membre) et voit les gardes de toutes les équipes avec leur composition. Être membre ne le rend **pas** d'astreinte : il ne compte dans une composition que sur les gardes qu'il rejoint, plus celles de son équipe d'origine s'il en a une. Il reste « libre » pour les remplacements et en reçoit les demandes comme tout agent.
3. Notifications : il choisit les équipes dont les murs le font sonner (Moi, Notifications). Par défaut, aucune ; seules les alertes « Garde non armée » de toutes les équipes sonnent.
4. Rejoindre une garde : un bouton « Rejoindre cette garde » sur une garde de n'importe quelle équipe, avec les mêmes options de durée que le remplacement (garde entière, créneau ouvert à la minute, quelques heures). Sans accord : il compte aussitôt dans les présents (renfort confirmé), l'armement des gardes touchées est recalculé, le chef de garde de l'équipe est prévenu. Il apparaît au planning (« Renfort »), sur la plaque et dans son agenda. Il peut se retirer avant le début (« Ne plus venir », comme un renfort aujourd'hui).
5. Mêmes conditions qu'un renfort : opérationnel, ni d'astreinte, ni absent, ni déjà engagé sur ce morceau.

## Contraintes

- Contrôles côté socle (droit, portée, envoi fabriqué). Réutiliser les renforts existants (`renfort_garde`, décision 0052) plutôt qu'une nouvelle mécanique.
- Migration seulement additive ; si la liste fermée des droits l'exige, rebâtir les tables à l'identique (comme 0044 et 0048), avec test de migration. Le lot « Partir sans remplaçant » (#158) prend la migration 0050 : prendre le numéro libre suivant au moment de la PR.
- Aucune requête de plus au chargement ; `budget.test.ts` vert ; recalcul limité aux gardes touchées.
- Toute nouvelle action de formulaire dans `ACTIONS` (`page-au-journal.ts`).
- Charte `.claude/skills/charte-gyro/SKILL.md` ; aucun « · », tiret cadratin, deux-points entre deux idées, emoji ; RGAA.
- Doc : `comites-et-referents.md` ou `acces-et-attributions.md` (le droit), `composition-des-gardes.md`, `salons.md`, `notifications.md`, une page d'utilisation (« Comment rejoindre une garde en renfort ? »), une décision.
