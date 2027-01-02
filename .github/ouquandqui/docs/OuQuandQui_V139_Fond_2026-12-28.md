# OùQuandQui · Guidage sans fond de carte · V139

## 🗺️ Reconnaître un fond incomplet

Pendant le guidage, « Fond de carte partiel » indique qu’une partie des images visibles manque. Les images déjà reçues et le tracé restent affichés. Le bilan tient compte de la zone et du niveau de zoom actuels.

Une image encore attendue au bout de huit secondes est considérée comme indisponible. « Sans fond de carte » indique qu’aucune image utilisable ne couvre la vue. Le tracé se détache alors sur un fond uni. Les demandes d’images du guidage s’arrêtent jusqu’à un nouvel essai volontaire.

## 📡 Distinguer les routes et le GPS

Une panne d’affichage de la carte peut laisser le GPS opérationnel. La manœuvre, sa distance, la voix choisie et les estimations restent disponibles tant que le suivi de la route le permet.

Le losange ambre « GPS seul » indique une position sans consigne de direction. Si la position devient trop ancienne, imprécise ou ambiguë, le repère du véhicule disparaît. Le retour des images ne rétablit aucune position à lui seul.

## 🧭 Lire le schéma

« Schéma » donne une vue d’ensemble du tracé déjà calculé avec les étapes restantes, la destination et la position disponible. Une station prévue garde son repère. Ce dessin simplifié ne renseigne ni sur les rues voisines ni sur les conditions de circulation.

Lorsque le composant cartographique manque dès le départ, le schéma seul est proposé. La commande de retour à la carte nécessite ce composant.

## 🔄 Retrouver la carte

« Réessayer » demande de nouveau les images de la vue. Depuis le schéma, « Revoir la carte » revient au cadrage choisi ou suit la dernière position exploitable si le recentrage automatique était actif. « Recentrer » permet de revenir au suivi après une exploration manuelle.

Le changement de vue conserve l’itinéraire et la pause éventuelle. Il ne commande ni nouveau calcul routier ni nouvelle recherche de station. Une autre panne complète laisse le tracé disponible sur fond uni.

## 📱 Portée des essais

Les essais de la [version de développement](https://github.com/Agdistys/applications/pull/1) simulent des images manquantes ou retardées, le rétablissement du fond, une perte GPS et la fermeture du guidage. Ils couvrent également un arrêt carburant et le cadrage manuel.

Ce fonctionnement concerne un trajet déjà calculé pendant le guidage au premier plan. Un nouveau calcul, un changement de trajet ou une recherche de prix peuvent encore nécessiter le réseau. La lisibilité et la réception sur un téléphone Android restent à éprouver.
