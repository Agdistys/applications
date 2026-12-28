# OùQuandQui · Cartes du trajet et des stations · V140

## 🗺️ Reconnaître une carte incomplète

« Fond de carte partiel » signale des images manquantes dans la zone visible. « Sans fond de carte » indique qu’aucune des images attendues pour cette vue n’est disponible. Une image en attente pendant huit secondes compte comme manquante. Les images d’un autre niveau de zoom ne suffisent pas à rétablir le diagnostic.

Sur la carte d’accueil, la recherche d’adresse et la préparation du trajet restent accessibles. Le diagnostic « carte ✓ » dans les réglages concerne le fond de la carte d’accueil. Chaque autre vue traitée ici possède son propre indicateur.

## ⛽ Comparer un détour

Les tracés et les étapes déjà calculés restent affichés lorsque les images manquent. Le trait bleu foncé représente la proposition avec la station. Les pointillés bleu clair permettent de comparer le trajet actuel. Leur affichage peut être modifié en gardant le niveau de zoom choisi.

L’écart de distance, la durée et les informations sur le prix restent consultables. Seule la confirmation ajoute l’arrêt au trajet. Lorsque le composant de carte est indisponible dès le départ, un schéma permet encore de comparer les tracés.

## 🅿️ Consulter les stations pendant une pause

Dans le guidage en pause, les stations comparées restent accessibles par la liste et par leurs repères si le composant de carte fonctionne. En l’absence du composant, la liste reste disponible. La recherche d’une nouvelle position et la reprise du guidage gardent leurs propres commandes.

## 🔄 Retrouver les images

Après une panne complète, le déplacement de la carte ne relance pas le téléchargement des images. La flèche ↻ « Réessayer » recharge le fond de la vue concernée. Elle conserve le cadrage et les choix du trajet, sans lancer un nouveau calcul, actualiser les prix ou demander une position GPS.

Les tracés sur fond uni ne renseignent pas sur les rues voisines. Un fond rétabli ne confirme ni la précision du GPS ni l’accès réel à une station.

## 📱 Portée des essais

Les essais de la [version de développement](https://github.com/Agdistys/applications/pull/1) utilisent des images, des réponses routières, des positions et des stations simulées. Ils couvrent les pannes complètes et partielles, les délais, les changements de zoom et la fermeture d’un aperçu pendant une demande.

La carte d’accueil, la comparaison d’un détour et la recherche de stations pendant une pause complètent le guidage traité en V139. La disponibilité des services en déplacement et la lisibilité sur un téléphone Android restent à éprouver.
