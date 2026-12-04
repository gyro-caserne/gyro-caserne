# L'activation des notifications ne reste plus bloquée (design)

Correctif, voie courte décidée par le porteur le 04/12/2026.

## Constat

En production (Laillé), un agent sur Android appuie sur « Activer sur ce téléphone » : le bouton reste sur « Activation en cours », sans message, et aucune notification n'arrive. Trois étapes de l'activation peuvent attendre sans fin :

- l'autorisation du navigateur (Chrome Android la demande parfois discrètement, par une petite cloche dans la barre d'adresse) ;
- l'inscription au service de notifications du téléphone (Google ou Samsung), injoignable sans services Google, sans réseau, ou avec l'économie de données ou une batterie restreinte ;
- la déclaration du téléphone au serveur de l'appli.

## Correctif

1. **Un délai maximal par étape** : autorisation 60 s (le temps de répondre), service de notifications 15 s, serveur 10 s. Le bouton ne reste jamais bloqué.
2. **Un message par cas, qui dit quoi faire**, annoncé aux lecteurs d'écran, et un bouton « Réessayer » qui reprend le focus :
   - autorisation sans réponse (ou demande fermée sans choix) : « Le téléphone n’a pas affiché la demande, ou elle attend encore votre réponse. Regardez la petite cloche dans la barre d’adresse, ou autorisez les notifications du navigateur dans les réglages du téléphone, puis réessayez. » ;
   - refus : « Les notifications sont refusées sur ce téléphone. », au-dessus du message existant (notifications bloquées), avec « Réessayer » ;
   - service de notifications : « Le service de notifications du téléphone ne répond pas. Vérifiez la connexion, l’économie de données et les restrictions de batterie du navigateur, puis réessayez. » ;
   - service worker de l'appli qui ne répond pas en 4 s : traité comme le service de notifications (réessayable), au lieu de « Ce navigateur ne reçoit pas les notifications » ;
   - serveur : « L’appli n’a pas pu enregistrer ce téléphone. Réessayez dans un instant. » ;
   - désactivation qui échoue : « La désactivation n’a pas abouti. Réessayez dans un instant. »
3. **Une ligne au journal du serveur** à chaque échec, avec l'étape seulement, sans aucune donnée personnelle. Un POST léger vers `/moi/notifications/echec` part au moment de l'échec, jamais au chargement. Étapes d'une liste fermée : `autorisation`, `service-worker`, `service`, `serveur`. Un refus n'est pas journalisé (c'est un choix de l'agent).
4. **Doc** : `docs/utilisation/activer-les-notifications.md` (« Ça reste bloqué ? ») et `docs/fonctionnel/notifications.md`.

## Contraintes

Aucune requête de plus au chargement ; budget.test.ts vert ; charte (aucun « · », tiret cadratin, deux-points entre deux idées, emoji) ; RGAA ; tests d'abord, avec des promesses qui ne répondent jamais et des minuteurs factices.
