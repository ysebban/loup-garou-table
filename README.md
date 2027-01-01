# Loup-Garou autour de la table

Une tablette raconte la partie. Chaque joueur rejoint le village avec son téléphone, découvre sa carte en touchant un sceau et vote à l’abri des regards. De 3 à 30 personnes jouent dans la même pièce, avec ou sans meneur humain.

## Lancer le jeu

Avec Node.js 24.12 ou plus récent et npm, depuis la racine du dépôt :

```sh
npm ci --ignore-scripts
npm run build
npm start
```

Ouvrez [la tablette](http://localhost:3001/mj), composez le village et choisissez la règle d’égalité. Sur le même réseau local, les joueurs scannent le QR affiché sur la tablette. Si nécessaire, définissez `PUBLIC_URL` avec l’adresse accessible aux téléphones avant de démarrer le serveur.

La table et les votes vivent en mémoire. Un redémarrage du serveur efface les parties. Une reconnexion du navigateur permet de retrouver sa place tant que la table existe.

## Une partie

- Chacun lit sa carte puis confirme. Avec l’Ange, un débat et un vote précèdent la première nuit.
- La nuit, les rôles appelés agissent sur la tablette ou, si le groupe choisit cette option sans meneur humain, sur leur téléphone.
- Le jour, le village débat et chacun peut modifier son bulletin jusqu’à la clôture du scrutin.

Au salon, la tablette permet de modifier le nombre de places sans changer le QR. Chaque joueur retrouve sur son téléphone sa carte, les autres joueurs et l’histoire de la partie. Le résumé du matin préserve les choix secrets des rôles.

## Architecture

| Dossier | Responsabilité |
| --- | --- |
| [src/game](src/game) | Phases de jeu, règles de chaque rôle et conditions de victoire |
| [src/transport](src/transport) | HTTP, connexions WebSocket et diffusion des événements |
| [web/player](web/player) | Carte privée, vote, reconnexion et affichage mobile |
| [web/tablet](web/tablet) | Écran partagé et narration |
| [contracts](contracts) | Protocole AsyncAPI |
| [tests/browser](tests/browser) | Parcours navigateur avec des sessions isolées |

Les annonces enregistrées fonctionnent localement. Le service optionnel de synthèse des prénoms est externe à cette édition. Le jeu utilise les annonces génériques en son absence. Voir les [crédits des voix](narration/LICENCES.md) et les [licences des polices](web/licenses).

## Vérifier une modification

```sh
node scripts/asyncapi.ts --check
npm test
```

Les tests navigateur utilisent Google Chrome. Pour utiliser un autre exécutable Chromium, renseignez `CHROME_PATH`. Pour conserver les captures, définissez `SHOTS` avec un dossier existant. Les tests démarrent leur propre serveur local.
