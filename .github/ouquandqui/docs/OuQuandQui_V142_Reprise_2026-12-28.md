# OùQuandQui · Reprendre le guidage après le choix d’une station · V142

## 📍 Confirmer un arrêt

Pendant une pause, « Examiner cet arrêt » ouvre la fiche d’une station. La consultation laisse le trajet inchangé. À l’arrêt, « Ajouter cette station puis reprendre le guidage » demande une nouvelle position et recalcule le trajet direct puis le détour.

La position doit avoir au plus quinze secondes et une précision annoncée de 50 m ou mieux. Au-delà de 100 m de la position de comparaison, une nouvelle recherche est nécessaire.

## ⏳ Si le calcul prend du temps

Une position peut être récente au début du calcul et trop ancienne à la fin. L’application contrôle son âge après chaque réponse et avant de changer de trajet. Si la position a expiré, le guidage reste en pause et la station reste consultable.

« Revérifier et reprendre le guidage » demande une nouvelle position et refait les calculs. Une interruption ou un refus du GPS laisse le trajet intact. Une réponse arrivée après l’interruption ne peut pas ajouter l’arrêt.

## 🔄 Quand actualiser la recherche

Une comparaison reste valable au maximum cinq minutes depuis la position de départ de la recherche. Une nouvelle position de confirmation ne prolonge pas ce délai. Un prix déclaré depuis plus de sept jours ne peut plus servir à confirmer l’arrêt.

Si la comparaison a expiré, si la station ne répond plus aux critères ou si elle ne se situe plus sur la portion choisie, « Actualiser ma position et les stations » relance la recherche. Aucun autre arrêt n’est choisi automatiquement.

## 🧭 Relire un détour qui change

Une variation de plus de 100 m de la distance jusqu’à la station ou du détour, de plus d’une minute de conduite supplémentaire ou du coût arrondi au centime entraîne une nouvelle proposition. Le calcul du coût inclut l’achat et le carburant du détour. Les péages et les autres frais restent exclus.

La proposition révisée remplace la comparaison précédente. Elle requiert une nouvelle confirmation. La date du prix reste celle de la source. Une fois l’arrêt ajouté, le guidage conserve les étapes suivantes. La préparation initiale et ses budgets restent distincts.

## 📱 Portée des essais

Les essais de la [version de développement](https://github.com/Agdistys/applications/pull/1) utilisent des positions, des stations et des réponses routières simulées. Ils couvrent notamment une réponse retardée de vingt secondes, un refus de position, une interruption et une nouvelle confirmation.

Les essais sur téléphone Android, la précision sur route, l’accès effectif à la station et la disponibilité du carburant restent à vérifier séparément.
