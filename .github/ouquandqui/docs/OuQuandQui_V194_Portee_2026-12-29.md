# OùQuandQui · Vérifier la portée après un recalcul · V194

## ⛽ Quand la station s’éloigne

Dans le cas simulé, la station était à environ 300 m. Après une sortie de route, le nouvel itinéraire demande 3,5 km pour y arriver. La distance parcourue hors du tracé est inconnue. La marge calculée avant la sortie ne permet plus de dire si le carburant restant suffit.

## 🛣️ Pendant le guidage

« Portée à revérifier après recalcul » apparaît lorsque la prochaine étape est une station et qu’une limite de portée avait été imposée pour cet arrêt ou qu’une autonomie avait été déclarée dans le guidage. Si un rendez-vous précède la station, la vérification attend la portion concernée. Le rappel ne déclenche ni pause, ni annonce, ni recherche. Les manœuvres restent prioritaires. Une incompatibilité avec le filtre horaire strict conserve sa propre procédure de révision.

## 🅿️ À l’arrêt

Le bouton « Actualiser l’autonomie » apparaît en pause ou lorsque des positions concordantes sur le trajet indiquent un arrêt pendant au moins deux secondes. Pendant le suivi, une reprise du mouvement ou une position trop ancienne retire le raccourci. La saisie se fait véhicule arrêté. Le champ reste vide pour permettre de renseigner la valeur actuelle en kilomètres ou en litres.

## 📍 Confirmer une valeur actuelle

Une confirmation demande un nouveau relevé GPS sur le trajet, daté au plus tôt de la demande et vieux de deux secondes au maximum. Sa précision annoncée doit être de 20 m ou mieux, avec un écart au tracé de 15 m au plus. Une vitesse fournie supérieure à 2 m/s empêche la reprise. En cas d’échec ou d’annulation, le guidage reste en pause. Un retour tardif ne relance aucun suivi.

## 🔄 Conserver, changer ou retirer la station

Après confirmation et reprise sur le tracé, les distances routières restantes permettent de comparer la nouvelle autonomie à la réserve et à la distance jusqu’à la station. En pause, « Changer » permet de comparer d’autres stations et « Sans cet arrêt… » prépare un trajet qui conserve les étapes suivantes. Aucune valeur antérieure au recalcul n’est proposée à la reprise de cette recherche tant que la portée reste à revérifier.

Les essais utilisent des positions et des stations simulées. L’application ne lit pas la jauge et ne garantit ni l’accès ni l’ouverture. La précision réelle et le fonctionnement sur téléphone Android restent à vérifier.
