# OùQuandQui · Trouver un service de proximité en pause · V159

## 🔎 Choisir le service

À l’arrêt, « Plus » puis « Destination » ouvre les raccourcis Supermarché, Eau, Toilettes et Distributeur. Le guidage en cours se met en pause. Choisir une catégorie affiche les zones disponibles. Aucune recherche ne part à cette étape.

La commande « Station » reste accessible depuis le guidage. Elle utilise le comparateur de carburants et sa source dédiée.

## 📍 Définir la zone

La recherche peut porter sur la prochaine étape prévue, l’arrivée ou le départ du tracé. Le centre de la carte de guidage est proposé lorsque la carte est disponible. La recherche ne relance pas le GPS.

Le rayon initial est de 1 km. Il peut être porté à 3 km. Seule la commande « Chercher dans cette zone » lance la recherche, pour la catégorie et le centre affichés.

## 🗺️ Lire la liste

Les lieux sont classés par distance à vol d’oiseau depuis le centre arrondi. Le détour routier reste à calculer. Les résultats peuvent être incomplets, notamment lorsque la limite de cent éléments reçus est atteinte.

La fiche indique le point retenu. « Horaires et accès » rassemble les déclarations disponibles sur les horaires, l’accès, le caractère payant et l’accessibilité en fauteuil roulant. Une donnée absente reste inconnue. La catégorie « Eau » repose sur les points déclarés comme eau potable dans OpenStreetMap. Les mentions contradictoires sont écartées. L’ouverture, l’accès et l’état sur place restent à vérifier.

## 🛣️ Revenir ou changer d’arrivée

« Retour aux résultats » retrouve la liste. « Retour à la recherche » retrouve la saisie et les propositions d’adresses. « Garder ce trajet » ferme la recherche en conservant l’étape en cours et la portion à péage éventuelle. La reprise reste volontaire.

La confirmation prépare le lieu comme nouvelle arrivée et le conserve dans les récents si le stockage local est disponible. Le changement termine le guidage. Un départ GPS temporaire doit être actualisé. Les étapes et la portion payante sont à rechoisir avant un nouveau calcul.

## 🔒 Données, délais et limites

[Overpass Private.coffee](https://overpass.private.coffee/) reçoit la catégorie, le rayon et un centre arrondi à trois décimales. Le service peut voir l’adresse IP. La demande ne contient ni le texte de recherche, ni le carnet, ni le tracé. Données [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

L’accueil et le guidage partagent une mémoire temporaire de dix recherches au maximum pendant cinq minutes et le même délai entre les demandes. Un changement de zone ou une annulation écarte les réponses tardives. Un service occupé, une réponse partielle et une absence de résultat sont signalés séparément. Aucune nouvelle demande ne part automatiquement.

Les vérifications en navigateur utilisent des positions et des réponses simulées. Les essais sur téléphone Android, le fonctionnement en arrière-plan et l’écran verrouillé restent distincts.
