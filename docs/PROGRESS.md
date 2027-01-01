# Avancement

Mis à jour dans chaque PR juste avant son merge. Pour reprendre : lire `AGENTS.md`, `docs/ARCHITECTURE.md`, puis ce fichier.

| Phase | Lot | État | PR |
|---|---|---|---|
| 0 | Fondations | fait | commit initial |
| 1 | Tranche verticale et contrats | fait | #30 |
| 1 | Contrats partagés pour les lots en parallèle | fait | #31 |
| 1 | Durcissement : état des joueurs, sauvegarde, sécurité | fait | #33, #32 |
| 2 | A. carte et génération du monde | fait | #36 |
| 2 | B. serveur, zones, persistance | fait | #37 |
| 2 | C. client, rendu, PWA | fait | #35 |
| 2 | E. contenu et équilibrage | fait | #34 |
| 2 | D. radio | fait | #39 |
| 2 | F. art | fait | #38 |
| 2 | Livraison des messages pendant un changement de processus | fait | #42 |
| 3 | G. survie, artisanat, base | à faire | |
| 3 | H. mobs, combat, PvP | à faire | |
| 3 | I. clans et alliances | à faire | |
| 3 | J. directeur de monde | à faire | |
| 3 | N. économie et commerce | à faire | |
| 3 | L. comptes, modération, vie privée, administration | à faire | |
| 3 | O. histoire et quêtes | à faire | |
| 3 | P. mines et sous-sol | à faire | |
| 3 | Q. maisons et intérieurs | à faire | |
| 3 | R. animaux et montures | à faire | |
| 3 | K. interface, prise en main, traduction | à faire | |
| 4 | M. sound design et musique | à faire | |
| 5 | Intégration, charge, sécurité, release v0.1.0 | à faire | |
| 6 | Parties de test, équilibrage, endurance, audit, appareils (v1.0.0) | à faire | |
| 7 | Release v1.0.0 | à faire | |

Phase 3 : les onze lots G à R et M sont écrits en parallèle depuis la même base, puis fusionnés un par un dans cet ordre : G, H, I, J, L, N, O, P, Q, R, M ; puis K. Objectif final : v1.0.0.

## Prochaine action

Phase 3 : relire, finir et fusionner les lots, G d'abord. Chaque lot remplace le code marqué `provisional` de son dossier.

## Ce qui est provisoire après la phase 2

- Aucun son (M).
- Radio : les stations se posent par une commande d'essai et fonctionnent sans énergie (G).
- Comptes invités seulement (L) ; pas de faim, d'artisanat, de construction ni de mort (G, H).
- Étages, pièces et montures : le mécanisme est fait et testé ; le contenu se limite à une galerie, une maison, une rampe, un cheval et une charrette par zone ou par essai (P, Q, R).
- Mise en page et identité de `docs/DESIGN.md` posées, écrans encore peu nombreux (C, K).

## Limites connues

- Carte (A) : l'extrait du dépôt ne détaille que les villes de départ et les lieux de test ; la Belgique se télécharge à part (885 Mo), la planète (141 Go) n'a jamais été essayée. Changer de carte après le début d'un monde déplace murs et routes : le serveur le signale sans l'empêcher.
- Serveur (B) : 500 bots dont 100 au même endroit pendant 5 min, tick p95 de 27,0 et 14,9 ms selon le processus, maximum 60,2 ms (objectif : p95 sous 50 ms). La première vue d'une base toute en verre coûte encore environ 60 ms. Un essai de chaos (graine 33) a été une fois anormalement lent, sans explication ; quatre reprises normales depuis.
- Client (C) : jamais essayé sur un vrai téléphone ni avec un vrai lecteur d'écran. Le sac (G) garde sa propre grille : passer à `createSlots` du kit. 200 personnes, nuit et pluie, 1440×900 : 5,0 ms par image en médiane, 7,5 ms au 95e centile sur un M1 Pro.
- Radio (D) : aucun test ne fait parler deux joueurs en ondes courtes. Un vrai indicatif collé à un prénom (« F4ABCPaul ») passe le filtre.
- Art (F) : les captures montrent des structures et des tenues injectées dans le client ; à revoir en jeu après G.
- Après un redémarrage de PostgreSQL puis de Valkey sous charge, un client peut afficher une quantité périmée ; la base, elle, est juste (#41).
- Contenu (E) : durées calculées, pas encore jouées (G, H). Heures d'une personne seule qui sait tout, moyenne des 34 villes de départ : récepteur à galène 0,4, portatif 3,6, compagnon 6,6, relais 9,2, ondes courtes 20,2 à quatre. `tools/e-content/cities.json` se régénère à la main (environ 5 min) quand la carte ou le générateur change.
