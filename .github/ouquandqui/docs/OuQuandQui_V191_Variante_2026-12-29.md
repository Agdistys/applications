# OùQuandQui · Vérifier les stations sur une variante · V191

## 🛣️ Conserver le trajet choisi

Après la sélection de T2 ou T3, la recherche avant le départ vérifie un trajet complet avec une station à la fois. « Comparer 1 autre station » poursuit la liste reçue. Aucune demande supplémentaire ne part au seul affichage des résultats. Revenir à T1 rétablit la méthode du premier trajet. Le trajet standard sans option utilise alors la matrice des accès.

## 📐 Vérifier le détour

Les deux étapes du trajet proposé doivent correspondre à la station. Leur longueur et leur durée doivent être connues et cohérentes avec le total. La position estimée de l’arrêt sur le tracé doit se situer à 100 mètres au plus du point déclaré. Le calcul standard vérifie aussi les trois points renvoyés par le moteur.

La comparaison suit les deux tracés dans le sens de circulation depuis le départ et en sens inverse depuis l’arrivée. Elle vérifie les sommets des deux lignes à distance parcourue égale. La zone d’accès est centrée sur la projection de la station et limitée de chaque côté à 10 % du tracé, avec un maximum de 2 km. En dehors de cette zone, un écart de plus de 40 mètres écarte la proposition du classement. Cette méthode géométrique peut confondre des chaussées proches et ne certifie ni l’accès ni les conditions sur place.

## ⚖️ Lire les différences

Une proposition plus courte ou plus rapide que la référence reste hors classement, même lorsque son prix au litre est inférieur. Seuls les écarts de calcul inférieurs à un millionième de mètre ou de seconde sont ramenés à zéro. Un accès absent ou incohérent ne reçoit ni coût ni badge. La comparaison porte sur les stations examinées dans la plage demandée.

## 🗺️ Examiner un autre tracé

« Hors classement » regroupe les autres propositions qui satisfont les filtres. Une limite de détour les exclut car le changement de trajet empêche de vérifier ce critère. Les contraintes de véhicule et de circulation restent en vigueur. L’aperçu conserve le trajet actuel en pointillé et présente la proposition en trait plein. Les écarts indiqués se rapportent à la variante choisie, même lors du remplacement d’un arrêt.

## ✅ Confirmer ou revenir

L’adoption exige de cocher l’accord sur le trajet hors classement puis de confirmer l’arrêt. Fermer l’aperçu laisse le trajet en place. « Retirer l’arrêt » restaure le tracé choisi. Les éventuels péages du nouveau trajet restent à vérifier. Le guidage contrôle à nouveau le tracé avant de démarrer. Les essais simulés ne remplacent pas la validation sur téléphone Android.
