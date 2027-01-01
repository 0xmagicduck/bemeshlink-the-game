<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/logo.svg">
  <img src="assets/brand/logo-on-light.svg" width="420" alt="BeMeshLink: The Game">
</picture>

*Quelqu'un m'entend ?*

Un MMO de survie 2D vu de haut, dans le navigateur, sur une carte du monde tirée d'OpenStreetMap. Vous apparaissez près de chez vous, vous survivez, vous bâtissez votre station radio, puis vous rejoignez les autres par un réseau maillé.

**La communication à distance se mérite.** Il n'y a pas de chat global : à portée de voix on se parle ; au-delà, il faut une radio, une antenne, de l'énergie et des relais.

## Jouer en local

Avec Docker, sur un clone neuf :

```
docker compose up
```

Le jeu est sur http://localhost:8080. `docker compose down -v` arrête tout et efface la partie.

Aucun réglage n'est nécessaire en local. Pour une instance publique, définissez dans `.env` :

| Variable | Rôle |
|---|---|
| `POSTGRES_PASSWORD` | **obligatoire** : mot de passe de la base, à choisir avant le premier démarrage, avec des lettres et des chiffres seulement. Sans lui, la valeur locale connue de tous est utilisée. |
| `BML_METRICS_TOKEN` | **obligatoire** pour lire `/metrics` depuis un autre conteneur, avec l'en-tête `Authorization: Bearer`. Sans lui, seul le conteneur du serveur y a accès. Le port public ne les expose jamais. |
| `BML_SEED` | **obligatoire** : graine du terrain, un entier tiré au hasard (jusqu'à 15 chiffres), à choisir avant le premier démarrage. La changer ensuite déplacerait le décor sous les constructions. Sans elle, le monde est celui de toutes les instances de test. |
| `BML_MAP_FILE` | carte à utiliser, `data/belgium.pmtiles` par défaut ; sous Docker, un chemin dans `/app/data`. Voir [les cartes](tools/a-world/README.md). À choisir avant le premier démarrage : en changer déplacerait le décor sous les constructions. |
| `BML_WEB_BIND`, `BML_WEB_PORT` | adresse et port d'écoute, `127.0.0.1` et `8080` par défaut. Placez un proxy HTTPS devant : sans HTTPS, le navigateur refuse la géolocalisation hors de localhost. |

Le dépôt contient une petite carte : les villes de départ et quelques lieux. Ailleurs, le terrain est inventé. Pour toute la Belgique, lancez `npm run map:belgium` avant le premier démarrage (885 Mo).

Pour développer, voir les commandes d'[AGENTS.md](AGENTS.md).

## Contribuer et comprendre

- [AGENTS.md](AGENTS.md) : règles du dépôt et commandes
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) : fonctionnement technique
- [docs/PROGRESS.md](docs/PROGRESS.md) : avancement
- [docs/DECISIONS.md](docs/DECISIONS.md) : décisions prises

## Données et droits

Données cartographiques [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), sous licence ODbL.

Le code, les textes, les images et les sons du jeu sont protégés : **Tous droits réservés.** Aucune licence d'utilisation, de copie ou de redistribution n'est accordée.
