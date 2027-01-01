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
- **Une valeur que PostgreSQL refuse fait oublier son état au processus**, comme une écriture périmée : on perd quelques secondes, alors qu'une file bloquée perdrait tout jusqu'au redémarrage. Une panne de connexion ou un conflit passager se réessaie, sans rien perdre.
- **Un module est prévenu quand l'état est abandonné** (`ctx.onReset`) : ni `onUnload` ni `player.left` ne sont appelés, car il n'y a plus rien à sauver.
- **La passerelle surveille ses joueurs chaque seconde** plutôt que de compter sur un message d'adieu : un processus tué n'en envoie pas. Un joueur dont l'hôte meurt revient sans recharger la page.
- **L'inventaire refuse une valeur que le protocole ne peut pas transporter**, dans le code qui la donne. Une quantité nulle ou à virgule est une erreur, plus un succès silencieux.
- **Au sol, une pile va jusqu'à 65 535 objets** ; au-delà, elle est partagée. Un courrier énorme ne crée donc pas des milliers d'entités.
- **Plusieurs structures par tuile** : un tapis, un rideau ou un rail ne remplace plus le mur. `structureAt` rend d'abord celle qui bloque.
- **On ne voit dans une pièce que par ses ouvertures** : elles sont calculées une fois, ce qui évite presque tous les lancers de rayon vers le contenu d'une base.
- **Ce qui est accroché à un mur ou à une fenêtre est vu de toute la pièce**, même de biais : un rideau qu'on ferme ne disparaît pas sous la main. Dehors, on le voit aussi, comme le mur.
- **Un passage de frontière est daté par sa transaction PostgreSQL**, pas par une horloge : la cible refuse ce qu'elle a déjà lu dans la base. Si un autre processus meurt à cet instant précis, les cavaliers reviennent à pied.
- **Un service qui s'arrête ne répond plus dès sa dernière copie** : l'appel attend le processus suivant, plutôt que de réussir sans être enregistré.

## Réseau, vie privée et abus
- **La force d'un signal est donnée par pas de 6 dB, et calculée depuis le milieu de la cellule zoom 14 de l'émetteur** : un décalage aléatoire s'efface en répétant les mesures, alors que celui-ci ne dit jamais plus que la cellule. Le fait d'entendre ou non suit la même règle : trente points du bord d'une zone d'écoute situaient l'émetteur à quelques dizaines de tuiles près. Un site compte donc par sa cellule, la hauteur de son mât, sa puissance et son gain, pas par la tuile choisie dans la cellule.
- **L'accusé « quelqu'un a entendu » se calcule de cellule à cellule** : sinon, appeler de plusieurs endroits situerait celui qui écoute. Il peut donc se tromper au bord de la portée.
- **Dans une galerie commune, une voix reçue est toujours nette** : la roche affaiblit si vite que la force y mesurerait la distance.
- **Le hasard du jeu vient du système, la graine ne sert qu'au terrain** et n'est plus envoyée au client : ce qu'on voit du sol suffit à la retrouver. Un filon ou un butin se tire avec `ctx.rng`, puis s'enregistre.
- **On choisit sa cellule d'arrivée, pas sa tuile** : le serveur tire de nouveau le point, et jamais dans une pièce fermée. Sinon un invité naîtrait dans la base d'un autre. Le mode test garde le point exact.
- **On ne passe ni mur, ni fenêtre, ni clôture en prenant un escalier ou une selle** : voir suffit pour la main, pas pour le corps.
- **Un changement de tuile n'est annoncé que dans les deux morceaux de carte autour du joueur** ; au-delà, il l'apprend en revenant.
- **Une entité qu'on ne voit pas répond comme une entité qui n'existe pas.**
- **Caddy n'écarte plus un serveur après une requête ratée** : une seule requête suffisait à fermer la porte à tous. Le contrôle actif toutes les 2 secondes suffit pour un serveur mort.
- **Un invité suspendu garde son jeton** et lit qu'il est suspendu : sans mot de passe, ce jeton est sa seule clé. Tant qu'un jeton est gardé, « Jouer » reprend la partie et n'en crée jamais une autre. Une déconnexion révoque le jeton de l'appareil.
- **Les plafonds par adresse reviennent au lot L**, par la question `connect` : le cœur ne limite que ce que fait une connexion.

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

## Contenu et équilibrage
Les chiffres sont dans `packages/content/src/e-content/balance.ts`, avec les fonctions pures qui s'en servent ; `node tools/e-content/simulate.ts` donne les durées. On importe ces règles depuis `@bml/content/e-content/balance`, pour n'avoir qu'un endroit.

- **Cinq paliers, chacun une demi-fois plus fort que le précédent** en dégâts et en vitesse d'outil : l'écart se sent, mais un débutant armé reste utile dans un groupe.
- **Le temps de récolte est écrit pour l'outil minimal.** Un niveau de compétence enlève 2 % ; les vingt niveaux valent à peu près un palier, jamais plus : l'outil compte davantage que l'ancienneté.
- **Une dizaine de travaux ouvre le palier suivant**, dans la même compétence. La recette apparaît avec le niveau ; seules celles qui changent le rapport aux autres (répéteur, salle, ondes courtes, brouilleur) demandent un cahier trouvé, acheté ou transmis.
- **Une vie dure** : la faim vide la jauge en huit heures réelles au repos, la soif en cinq, la fatigue en sept. Travailler coûte la moitié de plus, courir le double. Le froid creuse la faim et la chaleur la soif, pour que les vêtements valent de la nourriture.
- **Entre 3 et 34 °C ressentis, personne ne meurt du climat**, et la zone confortable va de 8 à 29 °C. Une tenue d'hiver complète vaut 30 °C : elle ouvre la neige, elle est une faute en été. Une chaleur négative rafraîchit.
- **Les résistances s'additionnent et s'arrêtent à 75 %**, pièces, modules et bonus compris. Aucune tenue ne protège de tout : la tôle attire le courant, le grand froid ralentit.
- **Une réparation coûte 40 % des matériaux perdus**, arrondis vers le haut : réparer vaut mieux que refaire, sans être gratuit.
- **La valeur d'un objet se calcule** : les matières qu'il contient, fois une part de travail bornée à 1,8. Un marchand paie au plus la moitié de la valeur et vend au moins un quart au-dessus. Comme 1,8 × 0,5 < 1,25, acheter, fabriquer et revendre perd toujours, quel que soit le nombre d'étapes. Démonter ne rend jamais plus de matière qu'il n'en est entré : un test le vérifie pour chaque recette.
- **Un marchand ne prend pas au détail ce qui vaut moins d'une pile** : le bois et la pierre ne fabriquent pas de monnaie.
- **Le premier récepteur se fait partout en moins d'une heure** (13 à 41 minutes de jeu sans détour dans la simulation), avec ce qui borde les routes : poteau tombé, épave, branches. Sans galène à proximité, une lame bleuie et une mine de crayon la remplacent, comme dans les vrais postes de fortune.
- **Une épave de voiture se fouille à mains nues.** Le fer du début en vient : si elle demandait une clé, et le minerai de fer une pioche en fer, rien ne commencerait. Les tests lisent les chiffres des objets posés sur la carte et échouent dans ce cas.
- **Ensuite, aucun paysage ne suffit** : le quartz est dans les hauteurs, la neige ou le désert, les cartes mortes en ville, la fibre de verre près de la mer ou des éoliennes, l'aluminium sous les lignes. Il faut marcher, ou échanger. Un test interdit à tout paysage seul de donner la parole.
- **Durées pour une personne seule, qui sait déjà tout et ne se trompe pas** : portatif 4 h, compagnon 7 h, répéteur 10 h, salle 13 h, ondes courtes 18 h. C'est un plancher, pas une moyenne ; près de la moitié est du trajet, donc ce qu'un groupe partage. À affiner avec les vraies parties.
- **Un atelier à moteur demande du courant** ; seul, on tourne la manivelle. C'est la première raison d'avoir des panneaux.
- **Les figures radio sont réelles** : VHF de 144 à 146 MHz, LoRa de 869,4 à 869,65 MHz avec 27 dBm et 10 % du temps au plus, pertes de câble par bande. Le poste à galène ne consomme rien, puisque l'onde le fait marcher. Un brouilleur ne respecte aucune limite : on le trouve d'autant mieux.
- **Antennes, câbles, filtres et modules d'armure ont leurs chiffres dans des tables par clé** (`RADIO_PARTS`, `MODULE_EFFECTS`), car `ItemDef` n'a pas de champ pour eux.
- **Chaque boss demande autre chose que de frapper fort** : placer un obstacle, compter des rangs, émettre à tour de rôle, quitter l'acier, abattre la meute d'abord.
- **Les objets à récolter sont proposés avec leurs chiffres** (`SOURCES`) : clé, paysages, outil, durée, distance entre deux. Le lot qui les pose reprend la clé ; le butin est déjà écrit.
- **Prises laissées aux autres lots** : des étiquettes (`ore`, `ingot`, `fodder`, `seed`, `salvage`, `food`, `repair`), les paliers, et `charged-cell`, seul objet que rien ne produit ici. Les minerais profonds du lot P donneront les mêmes lingots que la récupération.
