# OùQuandQui · Recalcul en cours de guidage · V135

## 🔄 Retrouver la route avant la réponse

Après une sortie de route confirmée, le guidage demande un nouvel itinéraire. Le GPS continue de suivre la position pendant le calcul. Si le véhicule retrouve le trajet initial, ses indications reprennent aussitôt. Une réponse tardive, même en cas d’erreur du service, ne peut plus les remplacer.

Le départ du calcul automatique demande toujours trois relevés concordants sur au moins cinq secondes. Deux demandes automatiques restent espacées d’au moins trente secondes.

## 🛰️ Tenir compte du déplacement

Pendant le calcul, le véhicule peut avoir avancé. Le guidage vérifie la dernière position sur la première étape du trajet proposé. Quand elle correspond au tracé, la distance au prochain virage, le temps restant et la distance à parcourir tiennent compte de cette avancée.

La réponse expire après quinze secondes. Les contrôles écartent les relevés incohérents, les embranchements ambigus, les sauts excessifs et les propositions trop éloignées du véhicule. La tolérance latérale suit la précision déclarée par le GPS, augmentée de cinq mètres et bornée entre douze et trente-cinq mètres. Ces seuils d’essai restent à éprouver sur téléphone.

## ⏸️ Interrompre et reprendre

La perte du GPS, une précision insuffisante ou une mise en pause annulent le calcul en cours. Les consignes vocales et visuelles attendent une position exploitable. Une réponse arrivée après l’interruption reste sans effet, même si le signal est revenu entre-temps.

En cas d’échec, la commande « Recalculer » permet une nouvelle demande à l’arrêt dès qu’une position exploitable est disponible. Aucune série de tentatives automatiques ne se déclenche. Si le trajet initial est retrouvé, la commande disparaît.

## ⛽ Conserver les étapes et les options

Le recalcul conserve les arrêts à venir, la destination et les exclusions choisies. Il ne réinsère pas les arrêts déjà franchis. Pour une portion payante sélectionnée, les contrôles propres à cette portion restent obligatoires. Un nouveau relevé GPS doit confirmer la progression après le changement de tracé.

La préparation et les budgets restent ceux du départ. Le recalcul ne constitue ni une nouvelle estimation des tarifs ni une confirmation de l’accès aux péages. L’autonomie restante doit être réévaluée si une distance a été parcourue hors suivi.

## 🧪 Vérifications et limites

Les essais en navigateur simulent le GPS, le routage et les interruptions du réseau. Les scénarios couvrent le retour sur le trajet avant une réponse, un déplacement pendant le calcul, une perte du signal et une panne avec une station prévue et les autoroutes exclues.

L’[édition de développement](https://github.com/Agdistys/applications/pull/1) reste en cours de revue. Les essais sur téléphone Android, la précision sur route et le comportement avec écran verrouillé ou application en arrière-plan demandent des vérifications distinctes.
