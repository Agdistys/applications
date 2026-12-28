# OùQuandQui · Vérifier le sens d’accès à la station · V166

## 🛣️ Situer la station

Pendant une pause du guidage, la recherche porte sur la suite du trajet calculée depuis une nouvelle position. Une station située en arrière du départ estimé est écartée. Le bilan signale aussi les stations pour lesquelles plusieurs passages proches empêchent de choisir un point de rattachement fiable, y compris sur une même étape.

Par exemple, une station peut se trouver entre deux branches d’une boucle. Si le tracé passe deux fois à proximité, les coordonnées de la station ne suffisent pas à déterminer de quel côté se situe son entrée.

## ↶ Lire les indications d’accès

Une station apparemment proche peut nécessiter de poursuivre jusqu’à un pont ou à un échangeur puis de revenir en arrière. Le calcul routier permet de comparer le trajet avec et sans l’arrêt. La fiche indique la distance à parcourir jusqu’à la station ainsi que le détour ajouté au trajet complet.

« Demi-tour indiqué » reprend une manœuvre fournie par le moteur de calcul. « Retour en arrière sur le tracé d’accès » décrit un changement de direction très marqué dans le tracé. « Accès en sens opposé » indique que la portion commence dans une direction opposée à celle du trajet sans cet arrêt.

## ⛽ Comparer les propositions

Les accès signalés figurent à la fin de la liste initiale. Ils restent consultables, y compris si aucun autre accès n’a été trouvé. Les badges de recommandation sont réservés aux autres propositions. Un tri manuel sur le prix, le coût ou le temps conserve les indications d’accès.

La fiche distingue le sens d’accès, le coût du détour et l’autonomie restante. Les plafonds de détour et les autres critères de recherche s’appliquent également aux accès signalés.

## ✅ Confirmer ou conserver le trajet

L’ajout ou le remplacement d’une station avec un accès signalé demande un accord explicite. Lorsque la réserve est également concernée, les deux choix sont indépendants. Revenir aux résultats retire l’accord. Fermer la fenêtre conserve le trajet en pause et ses étapes.

À la confirmation, une nouvelle position et les deux trajets recalculés permettent de réexaminer l’accès. Si le sens change, même à coût et distance identiques, la nouvelle proposition doit être relue. Si le rattachement devient ambigu, une nouvelle recherche est nécessaire. Le guidage ne reprend pas sur une proposition écartée.

## 📐 Limites de la détection

La proximité de deux passages est évaluée avec une tolérance de 20 m et un écart de progression supérieur à 100 m. La détection d’un retour marqué examine 40 m de tracé de chaque côté d’un sommet et exige au moins 35 m de déplacement dans chaque direction. Le sens de départ est comparé sur les 100 premiers mètres au maximum lorsque les deux départs sont distants de 25 m au plus et que les deux déplacements atteignent 50 m.

Ces repères sont expérimentaux. Une courbe serrée peut déclencher une alerte et un retour progressif peut passer inaperçu. L’absence d’alerte ne garantit ni l’accès physique à la pompe ni le sens d’entrée dans la station. Les essais sur téléphone Android et sur route restent à réaliser.
