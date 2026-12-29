# OùQuandQui · Vérifier le trajet en cours de guidage · V187

## 🧭 Garder le cap sur un trajet détaillé

À l’ouverture du guidage, l’application garde une copie du parcours préparé pendant la session. Elle compare directement les données à cette référence à chaque contrôle. Les coordonnées intermédiaires restent vérifiées, même loin de la position actuelle.

## 📍 Reconnaître une modification

Un changement de destination, d’option de route, de tracé ou d’étape peut rendre les anciennes indications inadaptées. Les coordonnées de la station et la portion à péage choisie font partie des éléments surveillés. Relire le même parcours sans modifier ses données laisse le guidage actif.

## 🛑 Arrêter les anciennes indications

Dès qu’une modification est détectée, le suivi GPS de ce guidage s’arrête. L’application interrompt les annonces et retire la carte, les consignes et l’heure d’arrivée liées au parcours précédent. Une réponse de calcul reçue en retard ne peut pas rétablir les indications.

## ↩️ Revenir au trajet

Le message « Guidage arrêté » donne accès à « Retour au trajet ». À l’arrêt, vérifier le parcours et ses étapes, recalculer si nécessaire puis ouvrir un nouveau guidage. Rétablir l’ancienne valeur d’un réglage après détection ne relance pas le GPS.

## 🔄 Distinguer une sortie de route

Un écart de position sur un parcours inchangé conserve le mécanisme de recalcul du guidage. Une interruption du signal conserve aussi ses propres règles de reprise. Les essais en navigateur utilisent des positions simulées. La réactivité sur téléphone Android et le comportement en circulation restent à vérifier.
