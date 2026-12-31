# OùQuandQui · Repérer les voies au prochain carrefour · V239

## ↗️ Lire les flèches

À l’approche d’un carrefour, une rangée de cases représente les voies de gauche à droite, dans le sens de la marche. Les flèches sur fond vert clair indiquent les voies proposées pour la manœuvre. Un tiret marque les autres voies. Par exemple, « 2 voies de droite » accompagne deux flèches à droite sur une chaussée à trois voies. Le guidage ne détecte pas la voie occupée par le véhicule.

## 🛣️ Situer la prochaine manœuvre

Le repère apparaît dans les 200 derniers mètres, une fois passée la dernière intersection intermédiaire identifiée sur le tracé. Il reste associé à la consigne principale, même si la ligne « Puis » annonce déjà le virage suivant. Dans « Plus », la « Suite du trajet » indique aussi les voies de la manœuvre en cours. Les annonces vocales et la réécoute restent brèves.

## 🧭 Distinguer deux carrefours proches

Sur un trajet archivé à Grenoble, le premier carrefour indique deux voies à droite. Vingt mètres plus loin, le marquage change. Le guidage utilise uniquement les voies rattachées au point où la manœuvre commence. Si elles manquent, il laisse la place libre. Il ne reprend aucune indication du carrefour suivant.

## 📍 Quand le repère s’efface

Le repère disparaît au passage du carrefour, en pause, pendant un recalcul ou lorsque la position devient incertaine. L’application le retire aussi si le dernier relevé a cinq secondes ou plus, si sa précision dépasse vingt mètres ou si la position s’écarte de plus de vingt mètres du tracé retenu. Une nouvelle position compatible permet de retrouver le repère.

## 🧪 Données et limites

Cette version exploite les [indications de voies du moteur OSRM](https://project-osrm.org/docs/v5.24.0/api/#lane-object) pour la conduite à droite. Elle exige deux à six voies documentées, des directions compatibles avec le tracé et un seul groupe de voies proposé. Quand toutes les voies conviennent, la consigne suffit. Les autres moteurs conservent leurs indications habituelles. Les essais associent des données archivées et des trajets simulés. La signalisation et le marquage sur place priment. La lisibilité et la réception GPS sur téléphone Android restent à éprouver.
