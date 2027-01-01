# Décisions

Une ligne ou deux par décision : le choix, puis la raison. La plus récente en bas de sa section.

## Fondations
- **Node exécute directement le TypeScript** (types effacés à la volée). Pas d'étape de build côté serveur, donc pas de syntaxe TypeScript non effaçable (`enum`, etc.).
- **`oxlint` plutôt que `eslint`** : `typescript-eslint` ne prend pas encore en charge TypeScript 7.
- **Preact et signals pour l'interface DOM** : environ 10 Ko, et beaucoup moins de code qu'une interface écrite à la main pour autant d'écrans.
- **`ioredis` pour Valkey** : protocole compatible, bibliothèque la plus éprouvée.
- **Chaque processus est à la fois passerelle et hôte de zones** : le joueur garde sa connexion quand il change de zone, sans service supplémentaire à exploiter.
- **La cellule affichée pour un répéteur est celle du zoom 14** (environ 1,5 km en Belgique), la même que pour le décalage du point de départ : une seule unité de confidentialité, plus large que le kilomètre demandé.
- **Un coffre situé de l'autre côté d'une frontière entre processus n'est pas accessible** : il faut faire un pas de plus. Tout échange d'objets reste ainsi dans une seule transaction.
- **Dependabot passe une fois par mois, en PR groupées**, pour économiser les minutes Actions du dépôt privé.

## Tranche verticale et contrats
- **Un jour dure 2 heures réelles, une saison 7 jours** : on voit la nuit et l'aube dans une même partie, et chaque saison dure assez pour s'y préparer.
- **Le relief ne dépend pas de la graine du monde** : le client le calcule seul pour dessiner les courbes et prévoir une liaison, sans rien demander.
- **Une seule suite d'identifiants pour tout le jeu**, prise par blocs : un identifiant désigne une seule chose, dans tous les processus.
- **3072 identifiants de contenu par lot**, ce qui laisse la place à 21 lots : deux lots ajoutent du contenu en parallèle sans conflit.
- **Un processus qui se fait refuser une écriture oublie tout et recharge** : quelques secondes perdues valent mieux que deux versions d'un même coffre. Les connexions restent ouvertes.
- **Un processus voisin reçoit les mêmes octets qu'un client** pour les entités proches de la frontière : un seul format à maintenir.
- **Un objet change de processus uniquement par courrier durable** (`mail`), écrit et effacé dans les transactions des deux côtés : ni perte ni copie. La trésorerie d'un clan utilisera le même chemin.
- **Les créatures ne traversent pas une frontière entre processus** : elles font demi-tour. Leur passage coûterait autant que celui d'un joueur pour un gain invisible.
- **Un véhicule monté fait partie du joueur** : il traverse la frontière avec lui.
- **Une zone ne change pas de processus tant qu'elle est occupée**, sauf à la mort de celui-ci.
- **Sans géolocalisation, on choisit une ville dans une liste courte** : aucune recherche d'adresse n'est envoyée à un service externe.
- **Voix : 20 tuiles**, environ 60 mètres.
- **La radio provisoire fait un seul saut, sans énergie** : elle prouve le trajet du message par le service mondial. Les autres méthodes du service échouent clairement jusqu'au lot D.
- **Un message radio perdu dit à l'expéditeur que personne n'a répondu**, sans dire qui existe ni où.
- **`/metrics` ne sort jamais par le port public** : accès local, ou jeton.
- **PixiJS tourne sans `eval`** : la politique de sécurité de la page l'interdit.
- **Le mot de passe local de PostgreSQL a une valeur par défaut** pour que `docker compose up` suffise : la base n'est pas publiée hors du réseau Docker.
- **Le son devient un lot à part** (`m-audio`), après tous les autres : les lots émettent des signaux nommés, le moteur vient ensuite. L'intégration passe en phase 5.
- **Le sous-sol est un étage de la même carte, et la roche arrête la radio** : descendre, c'est se couper des autres, sauf à poser un câble ou des relais.
- **Les intérieurs sont sur la carte, sans chargement, et le contenu d'une pièce fermée n'est jamais envoyé dehors** : une seule règle de visibilité (`canPerceive`) sert à l'affichage, à la voix et à la portée de la main.
- **Montures et véhicules sont un seul mécanisme** : porteur, passagers et charrette passent une frontière dans une seule transaction. Une seule charrette à la fois.
- **La monture bat le véhicule hors des routes et perd dessus** : chacun garde son usage.
- **Le pigeon voyageur est le seul message lointain sans radio** : lent, à sens unique, et seulement vers un lieu déjà visité.
- **L'état vivant d'un animal est dans son entité**, comme tout ce qui se tient dans une zone ; la table `animals` n'est que le registre des naissances et des lignées.
- **Les récompenses de l'histoire sont notées dans les données du joueur**, enregistrées avec son inventaire : on ne peut pas les toucher deux fois.
- **Un seul lot applique les dégâts, le lot H, pour tout ce qui a des points de vie** ; la faim, le froid, les chutes et les éboulements lui envoient l'effet `damage`. Le lot G gère la mort et le retour du joueur. Sinon chaque coup compterait deux fois, ou pas du tout.
- **Un propriétaire par événement, effet, question et intention**, écrit à côté du contrat : deux lots en parallèle n'ont pas à lire le code de l'autre.
- **Les intentions partagées passent par une liste ordonnée** (`ctx.use`) : chaque lot dit si l'usage est le sien, et le cœur répond « rien ne se passe » quand personne ne le prend.
- **Une personne entendue à la radio se désigne par son indicatif**, que le serveur retrouve parmi ce que le joueur a reçu. Un indicatif n'a qu'un propriétaire. Bloquer une voix ne dit pas qui parle.
- **Les marchandises ne se téléportent jamais** : un clan a un seul bâtiment de trésorerie, le séquestre se dépose et se retire à l'étal du contrat, la taxe attend dans l'étal qu'un membre vienne la chercher. Sans cela, deux membres éloignés s'échangeraient des biens sans convoi. Ce bâtiment ne se démonte que vide ; détruit, son contenu tombe sur place.
- **La radio d'un personnage voyage comme une clé de traduction avec ses paramètres** : chacun l'entend dans sa langue, avec les trous de sa propre réception.
- **Le terrain se façonne avant les changements des joueurs et dans chaque processus** (`terrain.refine`) : une galerie creusée le reste, et deux voisins voient la même roche.
- **Une région fait 16 × 16 zones**, environ 25 km en Belgique : assez grand pour qu'une pénurie se sente, assez petit pour aller chercher ailleurs.
- **Les clés des biomes et des compétences sont fixées avant les lots** : le lot A définit les biomes, le lot E y met les créatures et écrit le butin sous la clé de l'objet.
- **Un identifiant de contenu sert une seule fois, toutes collections confondues**, sauf sols et biomes qui sont des octets répartis par lot : beaucoup de messages disent « objet ou structure ».
- **Pas de bateau pour l'instant** : rien dans le cœur ne sait les déplacer, le champ est retiré plutôt que promis.
- **Un groupe électrogène annonce la fin de son carburant** : un répéteur dont la zone dort s'éteint à l'heure.

## Design
- **L'interface se mérite aussi** : montre, thermomètre, boussole et récepteur ajoutent chacun leur lecture à l'écran. Les signes vitaux, les réglages et la sécurité restent toujours accessibles.
- **B612 et Alegreya** : une police dessinée pour les cockpits pour les instruments, une police de labeur avec une vraie italique pour les noms de lieux, comme sur une carte imprimée.
- **Des cartes de contact plutôt que des récompenses quotidiennes** : la collection du jeu, ce sont les personnes entendues, à l'image des cartes QSL des radioamateurs. Elles ne révèlent aucune position.
- **Une phase « sound design et musique »** (lot M) s'ajoute après l'interface, et l'objectif final est la v1.0.0.
- **Une économie entre joueurs sans hôtel des ventes mondial** (lot N) : les étals sont des lieux, les offres passent par la radio, les marchandises par la route.
- **La monnaie est un objet, la pile chargée** : elle se fabrique, s'use, se vole et se perd comme le reste. L'intégrité des objets suffit donc à garantir celle de l'argent.
- **Ordre de la phase 3** : G, H, I, J, puis N et L, puis K, pour que l'interface intègre aussi le commerce.
- **L'histoire est commune à tous et avance avec le réseau** (lot O, `docs/STORY.md`) : relier des villes ouvre les chapitres. Les quêtes viennent d'une voix, d'un lieu ou d'une personne, sans marqueur ni quête quotidienne.
- **Ordre de la phase 3, mis à jour** : G, H, I, J, puis N, L et O, puis K.
- **Logo** : deux sommets en courbes de niveau, reliés par une liaison radio, forment un B (`docs/BRAND.md`). L'icône d'origine `assets/icon.svg` est conservée, mais le jeu utilise `assets/brand/`.
