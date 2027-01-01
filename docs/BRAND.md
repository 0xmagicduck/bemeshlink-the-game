# Marque

## L'idée

Vue de dessus, une colline dessinée en courbes de niveau ressemble à une onde radio. Le symbole montre deux sommets, un relais sur chacun et la liaison rouge qui les joint. L'ensemble forme un B.

Slogan : **Quelqu'un m'entend ?** En anglais : **Can anyone hear me?** C'est la première phrase de chaque joueur, et la raison du jeu.

## Fichiers (`assets/brand/`)

| Fichier | Usage |
|---|---|
| `logo.svg` | logo complet, sur fond sombre |
| `logo-on-light.svg` | logo complet, sur fond clair |
| `logo-mono.svg`, `mark-mono.svg` | une seule couleur (`currentColor`) : gravure, tampon, impression |
| `wordmark.svg`, `wordmark-on-light.svg` | nom seul, en-têtes étroits |
| `mark.svg` | symbole détaillé, à partir de 64 px de haut |
| `mark-small.svg` | symbole simplifié, en dessous de 64 px |
| `icon.svg`, `icon-192.png`, `icon-512.png` | application et onglet |
| `icon-maskable.svg`, `icon-maskable-512.png`, `apple-touch-icon.png` | icônes recadrées par le système |
| `social.png` | image de partage, 1280×640, version française |

`assets/icon.svg` est l'icône d'origine du projet ; le jeu ne l'utilise pas.

## Règles

- **Espace libre** autour du logo : la largeur du losange rouge, multipliée par deux.
- **Taille minimale** : 120 px de large pour le logo, 16 px pour l'icône.
- **Le rouge `#e11d48` est la liaison**, rien d'autre. Ni fond rouge, ni lettre rouge.
- Nom : **BeMeshLink**, en un mot, avec ces trois capitales. Nom complet : **BeMeshLink: The Game**.
- Ne pas incliner, ombrer, entourer, animer en boucle ni poser sur une image chargée sans voile sombre.
- Une seule animation permise, à l'ouverture du jeu : le lien part du sommet bas, atteint le sommet haut, le losange du i s'allume. 600 ms, jamais avec les mouvements réduits.

Couleurs, typographie et ton : [DESIGN.md](DESIGN.md). Les lettres du logo sont dérivées d'Alegreya (Juan Pablo del Peral, Huerta Tipográfica, licence SIL Open Font License 1.1).
