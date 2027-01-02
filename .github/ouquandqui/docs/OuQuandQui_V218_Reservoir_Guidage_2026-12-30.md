# OùQuandQui · Vérifier les litres restants avec le réservoir du véhicule · V218

## 🚘 Choisir un réservoir pour le guidage

Dans « Autonomie actuelle », le choix « Litres restants » fait apparaître la capacité du réservoir. Sur un trajet simple, « Reprendre » propose la capacité de la voiture associée au trajet si elle est renseignée et si le carburant correspond. Le bouton indique le nom de la voiture et la capacité en litres. Seule une action volontaire applique cette valeur.

Une autre capacité peut être saisie pour la session. Le profil reste intact. Si la capacité reste inconnue, aucune comparaison avec la taille du réservoir n’est possible.

## ⛽ Distinguer capacité et niveau actuel

Pour un réservoir de 42,25 L et une comparaison de prix sur 40 L, le niveau restant est encore à renseigner. Un niveau de 43 L déclenche une alerte et bloque la confirmation avant toute nouvelle demande de position. Un niveau de 42,25 L est accepté. Zéro reste une déclaration explicite.

À la station, la marge vers la prochaine étape est masquée tant que le niveau dépasse la capacité retenue. La correction rétablit l’estimation si les informations nécessaires sont disponibles.

## 🧭 Conserver ses réglages dans la session

Après confirmation, la capacité reste disponible dans ce guidage pour le même carburant. Un changement d’unité efface le niveau saisi. En kilomètres, la capacité est masquée et une modification en attente du champ en litres reste sans effet. Une déclaration en kilomètres conserve la capacité déjà validée.

La fermeture abandonne les changements en cours. Effacer l’estimation supprime aussi la capacité ponctuelle qui lui est associée. En cas de refus du GPS, la saisie reste modifiable et le guidage demeure en pause.

## 🛣️ Respecter les étapes du trajet

Dans un parcours à plusieurs arrêts, la capacité indiquée lors de la préparation reste prioritaire. Si elle manque, une capacité ponctuelle peut être saisie. À une station en retrait du tracé, la note conserve la capacité et le niveau jusqu’au retour sur la route. Le calcul de portée attend alors la confirmation de la position et du niveau à l’arrêt.

## 🧪 Vérifications et limites

Les essais simulent les positions, les trajets et les stations. Ils couvrent les décimales, les valeurs manquantes, le changement de carburant, les corrections et la reprise du suivi. Le calcul utilise les indications déclarées. Il ne lit aucune jauge. La précision du GPS et la reprise sur téléphone Android restent à éprouver sur le terrain.
