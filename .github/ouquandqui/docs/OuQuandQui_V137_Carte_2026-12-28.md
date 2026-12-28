# OùQuandQui · Position GPS pendant un recalcul · V137

## 🔵 Reconnaître la position suivie

Le disque bleu situe le véhicule lorsque la position reçue correspond au trajet suivi. Les indications de direction, la distance à la prochaine manœuvre et les estimations de temps dépendent de cette correspondance.

Le point représente le dernier relevé GPS retenu. Sa précision dépend du téléphone et des conditions de réception.

## 🔶 Distinguer une position sans guidage

Un écart au tracé peut interrompre les indications alors que le GPS continue de recevoir des positions. Un losange ambre et le libellé « GPS seul » permettent alors de situer le véhicule. Le tracé bleu reste celui du parcours connu. Aucune ligne directe ne relie le véhicule à la route.

Pendant le recalcul, le losange suit les nouveaux relevés exploitables. Les annonces, la flèche et l’heure d’arrivée restent suspendues. Le disque bleu revient dès que le trajet initial est retrouvé ou que le nouveau trajet correspond à la position.

## 🖐️ Explorer et recentrer

Le suivi automatique centre la carte sur la position. Lors d’un écart, l’échelle s’adapte pour montrer aussi la portion de route proche lorsque la distance le permet.

Un déplacement ou un changement de zoom manuel suspend le recentrage automatique. Le cadrage choisi reste en place pendant la suite du calcul. « Recentrer » rétablit le suivi sur le dernier point exploitable. Le schéma de secours cadre ensemble le trajet, les étapes et la position disponible.

## 📡 Perte de signal et coupure réseau

Si le calcul échoue et que la réception GPS reste exploitable, le losange demeure visible. Une nouvelle tentative de calcul reste volontaire.

Le repère du véhicule disparaît en cas de perte du signal, de précision insuffisante, de position trop ancienne, de doute entre deux branches ou de mise en pause. Les repères des étapes restent disponibles. La carte ne prolonge pas le mouvement du véhicule par extrapolation.

## 🧪 Vérifications et limites

Les essais en navigateur simulent une sortie de route, un retour au trajet, un calcul retardé, un changement de zoom, une panne et une coupure GPS. Le schéma de secours est également vérifié avec une position située en dehors du cadrage initial.

La [version de développement](https://github.com/Agdistys/applications/pull/1) reste en cours de revue. Les essais de réception, de lisibilité et d’audibilité sur téléphone Android restent nécessaires. Le fonctionnement sur écran verrouillé et en arrière-plan demande des vérifications séparées.
