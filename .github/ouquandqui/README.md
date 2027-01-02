# OùQuandQui

Les fichiers publics se trouvent dans `ouquandqui/`. La version de départ correspond au dossier DragonRoute du dépôt Agdistys/Atlas-Conscience, commit `430a068410b982fc6a9e091eb25b99ff7370e93a`. Les contrôles ciblés sont autonomes dans le présent dossier. Les anciennes preuves d’inspection restent attachées à leur version d’origine.

Depuis `.github/ouquandqui`, avec Node 22 et Python 3, exécuter

```sh
npm ci --ignore-scripts --no-audit --no-fund
npx playwright install chromium
npm test
npm run test:browser
```

Après modification du code public, régénérer les empreintes des fichiers avec `node tests/pwa-shell.mjs --write`. Pour ouvrir la version d’essai, exécuter `python3 tests/serve.py` puis visiter [l’application locale](http://127.0.0.1:4173/applications/ouquandqui/). Le serveur expose uniquement le dossier de l’application.

La procédure de contrôle GitHub utilise des réponses simulées. Elle vérifie la branche proposée puis fournit une archive des fichiers testés. Elle ne modifie aucun site et ne contacte aucun service de recherche ou de routage avec des données personnelles.

Pour limiter le temps de calcul sur GitHub, les tests automatiques conservent la trace et la capture d’écran en cas d’échec. La vidéo reste activée en local hors CI. Avec la variable CI, `OQQ_VIDEO=1` réactive aussi la vidéo pour reproduire une anomalie.
