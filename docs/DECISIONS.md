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
- **Un passage de frontière est daté par sa transaction PostgreSQL**, pas par une horloge : la cible refuse ce qu'elle a déjà lu dans la base.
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

## Rendu et interface (lot C)
- **Une courbe de niveau tous les 0,5 m, la cinquième plus forte** : le relief proche est doux, un pas plus grand laisserait la feuille vide.
- **Une route est un sol où l'on marche plus vite ou dont le pas sonne comme une route, un plancher un sol couvert en bois** : le rendu lit le contenu, pas les noms. Une nouvelle définition est dessinée sans toucher au client.
- **On ne voit pas son propre nom**, et deux noms ne se chevauchent jamais : le second monte, au-delà de quatre rangs il disparaît.
- **Une fenêtre ne s'éclaire que si une pièce est ouverte à la vue** : une lumière dans une maison dont on ne sait rien trahirait une présence.
- **Chaque joueur porte une lampe**, sans objet à posséder. Les murs, les portes fermées et les toits fermés arrêtent sa lumière, une fenêtre la laisse passer. C'est du dessin : ce que l'on a le droit de savoir reste décidé par le serveur.
- **Un seul bouton d'action, pour la cible la plus proche dans le sens de la marche** ; il dit le verbe et la chose. Il agit dès l'appui au doigt : avec le pouce sur le manche, un téléphone n'envoie pas de clic pour l'autre main.
- **On ne se déplace pas à la souris** : elle vise et agit, le clavier marche.
- **Une coupure se dit après 1,5 s, un bouton pour réessayer après 12 s** : la plupart des coupures d'un téléphone passent sans qu'on ait à les lire.
- **La page vient d'abord du réseau**, du cache seulement sans réseau : on perd quelques millisecondes, personne ne reste sur une vieille version. Si le protocole a changé, la page se recharge seule, une fois.
- **Sans réseau, le jeu ne se joue pas** : l'écran d'attente le dit et la partie reprend d'elle-même.
- **Une machine lente dessine moins, et remonte après 30 s de calme** : un point par pixel du dessin, puis sans la chaleur ni les ombres des lampes. L'attente double à chaque rechute, pour que l'image ne change pas sans cesse de finesse. Le plafond de 20 images par seconde ne vaut que là où le processeur dessine.
- **Une page restée ouverte passe seule à la version suivante**, mais seulement cachée ou au retour d'une coupure, sans panneau ouvert ni texte en cours : on ne perd jamais ce que l'on faisait.
- **« Autres actions », touche F** : le menu de la cible était réservé au clic droit et à l'appui long, il est maintenant à la portée du clavier et d'un lecteur d'écran.
- **Le nom de quelqu'un qui se tient juste en dessous passe sous ses pieds**, pour ne pas cacher son propre personnage.
- **Une monture suit l'avance de son cavalier, une charrette est tirée à 1,3 tuile** : pour le serveur elle est au même endroit que l'attelage, l'écart n'existe qu'à l'écran.
- **Les dessins du lot sont provisoires** : le lot F fournit l'atlas par `ctx.sprites.provide`, aux mêmes clés.

## Lot B : zones, frontières, intégrité
- **Une zone occupée rejoint son processus quand la liste des processus est stable depuis 15 secondes**, une à la fois. Sinon, après un redémarrage tour à tour, un seul processus porterait tout le monde jusqu'au départ des joueurs. Ils voient une courte pause, leur connexion reste ouverte. La zone attend si PostgreSQL ne répond pas, ou si un joueur qui vient de couper sa connexion y est encore exposé. Cela remplace la règle « une zone occupée ne bouge pas ».
- **Un processus qui a perdu Valkey enregistre, puis recommence**, au lieu de tout oublier. PostgreSQL refuse de toute façon l'écriture si un autre a repris la zone. Il attend ensuite une seconde, pour que les autres enregistrent aussi avant qu'on prenne leurs zones.
- **Chaque enregistrement laisse un jeton dans sa propre transaction** (table `flushes`). Après une coupure, sa présence dit s'il est passé : réécrire à l'aveugle enverrait une seconde fois un courrier déjà reçu et effacé, donc copierait des objets. Le numéro de transaction ne suffit pas : après un arrêt brutal, PostgreSQL le donne à une autre. L'enregistrement suivant efface le jeton ; il en reste un par processus mort.
- **Un appel à un processus que personne n'écoute échoue tout de suite** : Valkey dit combien de destinataires ont reçu le message. Avant, chaque appel à un processus tué attendait 3 à 10 secondes.
- **On retrouve sa selle après la mort d'un processus** si la monture est encore là : à moins de 64 tuiles quand l'état date de moins d'une minute, à portée de main sinon.
- **Ce qu'on voit d'une pièce n'est recalculé qu'autour de ce qui change.** Une porte qui bouge à chaque tick dans une base de verre coûtait 68 ms devant 100 joueurs, et 13 ms maintenant ; un mur, 19 ms. Une zone ou un morceau de carte qui se charge ailleurs n'y change rien. Le premier regard sur la base coûte environ 60 ms, une fois, si les 100 joueurs arrivent au même instant.
- **`ctx.tiles.restore` rend une tuile au générateur** et efface sa ligne dans PostgreSQL : un arbre repoussé ne laisse pas de trace. Il faut que l'étage soit chargé.
- **Les mesures sont des totaux** : ni identifiant, ni nom, ni lieu, même avec le jeton.
- **La charge se mesure avec la foule au même endroit** : 100 joueurs qui se voient tous, le pire cas, plutôt que 100 joueurs dispersés dans la zone.
- **Une graine du chaos ne rejoue pas un scénario** : elle redonne les mêmes coupures et les mêmes dés à chaque joueur, mais le réseau et l'ordonnanceur décident de ce sur quoi ils tombent. Un échec se lit donc dans le journal imprimé avec lui. La lenteur vue une fois avec la graine 33 n'est pas revenue en sept passages de l'ancien code (38 à 50 s), ni avec le nouveau (36 s) : elle reste sans explication prouvée. Les appels vers un processus tué, qui attendaient 3 à 10 secondes, sont la cause la plus plausible.
- **Un processus qui n'a pas pu enregistrer ses dernières secondes sort avec le code 1** : un redémarrage tour à tour doit s'arrêter là.
- **L'attente de la boucle d'événements se mesure entre deux ticks, sans le tick** : il a déjà sa mesure, et cacherait ce qui bloque en dehors de lui.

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

## Lot A : carte et monde
- **Une zone se lit dans quatre tuiles de zoom 15, pas dans sa tuile de zoom 14** : au zoom 14, Protomaps a déjà fondu les maisons en pâtés.
- **L'extrait du dépôt pèse 19 Mo** : 163 zones détaillées autour des villes de départ et de quelques lieux (côte, village d'Ardenne, haute montagne), le pays autour d'elles aux zooms 8 et 9 pour l'atlas, et le monde entier en grossier (zoom 5). On n'y garde que les champs lus par le générateur ; les maisons y perdent les décrochements de moins de deux mètres. Hors de ces zones, la mer et la terre restent vraies ; routes et villages sont inventés.
- **La Belgique se découpe selon un contour simplifié, pas un rectangle** : 885 Mo au lieu de 1,26 Go.
- **La carte se choisit avant d'ouvrir le monde** : en changer déplacerait les murs sous les bases. Le monde retient l'empreinte de sa carte et de sa graine ; si elle change, le serveur l'écrit en erreur à chaque démarrage, sans refuser de partir : un fichier perdu ne doit pas fermer le jeu.
- **Entre une zone détaillée et une zone inventée, la couverture se fond sur 72 tuiles**, en miroir depuis le côté détaillé, coins compris, et les routes s'effilochent : pas de ligne droite au milieu d'un champ. Le côté détaillé ne change jamais.
- **Ce qui est caché est tiré une fois par zone et enregistré** (`world_hidden`) : grottes, abris, filons, repaires, caisses. La graine est publique, le reste ne doit pas s'en déduire. Si deux processus tirent la même zone, la première ligne écrite fait foi.
- **Une caisse est une structure, remplie à la première visite de la zone**, jamais de nouveau : sinon il suffirait de s'éloigner pour la regarnir. Le retour du butin appartient aux saisons et aux événements.
- **Tout bâtiment a une sortie vers le reste de la zone** : après le dessin, une passe ouvre les espaces fermés. Un nouveau joueur dont le point tombe dans l'eau ou dans un mur est mené au sol sec et libre le plus proche, même à des dizaines de kilomètres s'il est en mer ; en plein océan, il commence à Bruxelles. Le droit à ce secours reste noté sur le personnage jusqu'à ce qu'il ait touché terre : quitter le jeu ne le perd pas.
- **Un îlot isolé par l'eau dans une zone est inondé** s'il est trop petit pour y vivre, sauf s'il touche un bord : son voisin peut le relier.
- **Le relief reste une fonction de `shared`** : la carte n'a pas d'altitude. Pentes et sommets décident des éboulis, de la neige et des pins ; dans les Alpes, c'est la couverture réelle (roche, glacier) qui parle.
- **Un sentier disparaît sur une place pavée** : la Grand-Place reste une place.
- **L'atlas est un objet** (`printed-atlas`), trouvé dans les caisses : sans lui, pas de carte. Il montre le pays d'avant, centré sur la cellule du joueur, sans point « vous êtes ici », sans joueur ni base.
- **La carte générale est dessinée par le serveur** dans les couleurs du jeu, du zoom 0 au zoom 14, dans le même fil que le terrain et après lui. Elle est publique et gardée en cache : elle ne dépend d'aucun joueur.
- **Le crédit OpenStreetMap est toujours à l'écran**, en haut à gauche, et dans l'atlas : le sol lui-même vient de ces données.
- **Les tests du cœur gardent un monde simple et fixe** (une clairière, une maison, une rampe) : ils ne dépendent ni de la carte ni du générateur.
- **La terre la plus proche se cherche sur la carte du monde**, pas en générant des zones : un invité en plein océan ne fait plus travailler le serveur pour tout le monde.
- **Dans un port, l'eau douce et l'eau de mer se mélangent sur huit tuiles** : la carte range les bassins à part, le long d'une ligne droite.
- **Une caisse ne ferme jamais un passage** : elle se pose seulement là où l'on peut la contourner.
- **L'atlas porte les noms des pays, des mers et des villes**, en français ou en anglais, tirés de la carte. Là où l'extrait s'arrête, le dessin se dissout en trame dans la carte plus grossière, et les champs s'y dessinent comme les prés.
