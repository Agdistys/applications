# OùQuandQui · Vérifier une station après une attente · V147

## 🕒 Consulter les horaires pendant la préparation

En départ immédiat, la liste, la carte et la fiche estiment l’arrivée à chaque station en partant à l’heure de consultation. La vérification est périodique tant que la page reste active et reprend au retour sur la page. Elle réutilise les durées et les horaires déjà reçus. Elle ne demande aucune position et ne relance aucune recherche.

À 11 h 30, une station située à vingt minutes peut convenir pour une fermeture à midi. À 11 h 40, l’arrivée prévue coïncide avec la fermeture. Le filtre « Déclarations compatibles uniquement » écarte cette proposition de la liste et de la carte. Une fiche ouverte reste lisible et signale le changement.

## 📅 Garder un horaire choisi

Un départ saisi ou repris depuis une préparation conserve sa date et son heure. Une heure passée est signalée. « Partir maintenant » permet de remplacer cet horaire dans la préparation en cours, y compris depuis les résultats ou la fiche. Dans l’aperçu d’un arrêt, cette action retourne à la liste sans confirmer la station.

L’estimation pour un départ immédiat peut évoluer avant l’actualisation du départ du trajet. L’heure de départ de référence, les péages et les préparations enregistrées restent inchangés pendant la consultation.

## ⛽ Retrouver l’arrêt retenu

Une station déjà choisie reste dans le trajet et sur la carte, même lorsqu’elle sort des résultats filtrés. Le point, la fiche et le rappel de l’arrêt utilisent la durée d’accès du trajet confirmé. Une durée manquante laisse l’arrivée inconnue. « Retirer l’arrêt » permet de revenir au trajet sans cette station.

## 🧭 Vérifier avant le premier démarrage

Le guidage d’un trajet simple avec station compare les horaires déclarés à une arrivée estimée en partant maintenant, même si la préparation est prévue pour un autre jour. Le contrôle se répète après réception des instructions, avant la première demande de suivi GPS. Une durée d’accès différente ou le temps de réponse peut modifier le résultat.

Avec le filtre strict, une arrivée hors horaires ou inconnue bloque le démarrage. « Revoir l’arrêt » ramène à la préparation et laisse la décision de conserver ou de retirer la station. Sans ce filtre, un changement défavorable détecté pendant le calcul demande un nouveau geste de démarrage.

## 📱 Portée de la vérification

Les horaires sont déclaratifs. Ils ne garantissent ni l’ouverture réelle, ni le carburant en stock. L’estimation utilise les durées de conduite, hors pauses et trafic en direct. Les contrôles propres à l’ajout d’une station pendant le guidage et aux parcours à étapes restent distincts.

La [version de développement](https://github.com/Agdistys/applications/pull/1) utilise des essais simulés sur plusieurs tailles d’écran. Le guidage sur téléphone Android, la précision sur le terrain, l’écran verrouillé et le fonctionnement en arrière-plan demandent des vérifications séparées.
