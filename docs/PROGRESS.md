# Avancement

Mis à jour dans chaque PR juste avant son merge. Pour reprendre : lire `AGENTS.md`, `docs/ARCHITECTURE.md`, puis ce fichier.

| Phase | Lot | État | PR |
|---|---|---|---|
| 0 | Fondations | fait | commit initial |
| 1 | Tranche verticale et contrats | fait | `lot/slice` |
| 2 | A. carte et génération du monde | à faire | |
| 2 | B. serveur, zones, persistance | à faire | |
| 2 | C. client, rendu, PWA | à faire | |
| 2 | E. contenu et équilibrage | à faire | |
| 2 | D. radio (après A, B, C, E) | à faire | |
| 2 | F. art (après A, B, C, E) | à faire | |
| 3 | G. survie, artisanat, base | à faire | |
| 3 | H. mobs, combat, PvP | à faire | |
| 3 | I. clans et alliances | à faire | |
| 3 | J. directeur de monde | à faire | |
| 3 | K. interface, prise en main, traduction (après G à J) | à faire | |
| 3 | L. comptes, modération, vie privée, administration (après G à J) | à faire | |
| 4 | M. sound design et musique (après K et L) | à faire | |
| 5 | Intégration, charge, sécurité, release v0.1.0 | à faire | |

## Prochaine action

Phase 2 : lots A, B, C et E en parallèle, puis D et F. Chaque lot remplace le code marqué `provisional` de son dossier.

## Ce qui est provisoire après la phase 1

- Terrain procédural simple, sans données OpenStreetMap (A) ; dessins de remplacement (F) ; aucun son (M).
- Radio : VHF à un seul saut, sans relais ni énergie ; les méthodes du service `radio` autres que l'écoute et l'émission répondent par une erreur (D).
- Comptes invités seulement (L) ; pas de faim, d'artisanat, de construction ni de mort (G, H).
