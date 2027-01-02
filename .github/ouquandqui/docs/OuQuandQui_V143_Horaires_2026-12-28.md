# OùQuandQui · Heure d’arrivée à la station · V143

## 🕒 Distinguer le temps d’accès du détour

Une station peut rester sur l’itinéraire alors que le temps nécessaire pour l’atteindre augmente. Par exemple, si les deux trajets prennent deux minutes de plus, le détour reste identique. Un accès initialement annoncé à une minute passe pourtant à trois minutes.

Dans la fiche, « Jusqu’à la station » indique le temps de conduite estimé pour la rejoindre. « Détour ajouté » mesure la différence entre le trajet avec arrêt et le trajet direct. Les durées de pause sont exclues.

## 📅 Consulter l’heure d’arrivée estimée

« Détails, horaires et services » présente le jour et l’heure d’arrivée estimés à partir de la position de comparaison lorsque la durée et le fuseau sont connus. La date tient compte d’un éventuel passage à minuit. Les horaires sont exprimés en heure de Paris pour les stations de métropole dont la localisation est qualifiée.

Une pause de durée inconnue avant la station empêche d’annoncer une heure d’arrivée et de conclure à la compatibilité des horaires.

## 🔄 Relire ce qui change

Une variation de plus d’une minute du temps de conduite jusqu’à la station demande une nouvelle confirmation, même à détour et coût identiques. La fiche signale l’ancienne et la nouvelle durée estimée. Si les horaires deviennent incompatibles ou incertains, la proposition l’indique avant toute reprise.

Les contrôles de position, de prix, de distance, de détour et de portée restent actifs. Un nouveau calcul peut encore modifier la proposition.

## 🏪 Vérifier les horaires avant la reprise

Avec « Déclarations compatibles uniquement », une arrivée hors des horaires déclarés ou devenue incertaine empêche de confirmer l’arrêt. Si le calcul lui-même franchit une limite horaire, le guidage reste en pause et une nouvelle vérification est proposée.

Sans filtre strict, la consultation reste possible. Une confirmation distincte est nécessaire si la compatibilité a changé. Un automate déclaré accessible en continu ne renseigne pas sur la présence d’un guichet ouvert ni sur la disponibilité réelle du carburant.

## 📱 Portée des essais

Les essais de la [version de développement](https://github.com/Agdistys/applications/pull/1) simulent un délai commun aux deux trajets, une fermeture pendant la consultation et une fermeture pendant le calcul. Les horaires habituels ne permettent pas de vérifier une fermeture exceptionnelle, une file d’attente ou les conditions de circulation.

Les vérifications sur téléphone Android et l’accès réel à la station restent à effectuer.
