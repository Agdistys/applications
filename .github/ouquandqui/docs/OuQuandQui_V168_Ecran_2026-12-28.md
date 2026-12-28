# OùQuandQui · Écran et reprise du guidage · V168

## ☀️ Garder l’écran allumé

Dans « Plus », puis « Voix et écran », la case « Garder l’écran allumé » est cochée à l’ouverture. La demande intervient au démarrage effectif du suivi GPS. L’aperçu du trajet et le test de la voix ne déclenchent aucune demande de maintien.

La mention « Écran maintenu » confirme que le navigateur a accepté la demande pour le guidage au premier plan. La case exprime une préférence pour la session en cours. Elle ne confirme jamais à elle seule que l’écran restera allumé.

## 🌙 Comprendre « Veille possible »

Le repère apparaît près de la destination si le maintien est interrompu, refusé, indisponible ou non confirmé. Le toucher à l’arrêt ouvre directement les réglages de l’écran. La cause connue y est indiquée. Un refus ne précise pas à lui seul l’origine du problème.

Le navigateur ou le téléphone peut mettre fin au maintien, notamment en mode économie d’énergie. Le comportement dépend de la [demande de maintien](https://developer.mozilla.org/en-US/docs/Web/API/WakeLock/request) et de la [libération par l’appareil](https://developer.mozilla.org/en-US/docs/Web/API/WakeLockSentinel/release_event).

## 🔄 Redemander le maintien

« Réessayer à l’arrêt » relance uniquement la demande pour l’écran. L’itinéraire, le suivi GPS et la dernière annonce restent inchangés. Une action suffit. Le bouton disparaît pendant la demande et lorsque le navigateur ne propose pas cette fonction.

Décocher la case libère le maintien sans arrêter le trajet. Le choix reste valable après une pause dans la même session. Après fermeture du guidage, une nouvelle session reprend le réglage initial.

## ⏸️ Retrouver la carte après une interruption

Lorsque la page devient masquée, le guidage actif passe en pause. Le suivi GPS, la voix et le maintien de l’écran sont interrompus. Au retour, « Reprendre » permet de relancer le suivi à l’arrêt. Une nouvelle position exploitable est nécessaire avant la prochaine indication. Un calcul en cours ou une ancienne position ne peuvent pas redémarrer le guidage.

Un arrêt déjà atteint conserve la commande « Repartir ». La destination, les étapes restantes et la portion payante choisie sont conservées tant que la session reste ouverte. Si la préparation initiale a été interrompue, la commande reste « Démarrer ».

## 🧪 Vérifier sur téléphone

Les essais en navigateur simulent la demande de maintien, son refus, sa libération et des réponses tardives. Les vérifications portent également sur les commandes en paysage, la lisibilité du texte agrandi et les interruptions du suivi.

La recette Android reste à réaliser à l’arrêt puis sur le terrain. Elle doit distinguer le maintien réel de l’écran, l’audibilité des annonces, la précision GPS et le retour après changement d’application. Le guidage écran verrouillé, le suivi continu en arrière-plan et la reprise après fermeture de la page ne sont pas couverts.
