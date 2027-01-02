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
- **Dependabot passe une fois par mois, en PR groupées**, pour limiter le bruit (le dépôt est public depuis le 1er janvier 2027, à la demande de son propriétaire : la CI y est gratuite).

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
- **La force d'un signal est donnée par pas de 6 dB, et calculée depuis le milieu de la cellule zoom 14 de l'émetteur** : un décalage aléatoire s'efface en répétant les mesures, alors que celui-ci ne dit jamais plus que la cellule. Le fait d'entendre ou non suit la même règle : trente points du bord d'une zone d'écoute situaient l'émetteur à quelques dizaines de tuiles près. Un site compte donc par sa cellule, sa classe (creux, versant ou crête, voir « Lot D : radio »), la hauteur de son mât, sa puissance et son gain, pas autrement par la tuile choisie dans la cellule.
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
- **Une machine lente dessine moins, et remonte après 30 s de calme** : un point par pixel du dessin, puis sans la chaleur ni les ombres des lampes. L'attente double à chaque rechute, pour que l'image ne change pas sans cesse de finesse. Le plafond de 20 images par seconde ne vaut que là où le processeur dessine. Là, un point par pixel du dessin : 110 ms par image au lieu de 250 en 1440×900 sur deux cœurs.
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
- **Rien de ce qu'on dit à un joueur ne se perd pendant qu'il change de processus** (zone redonnée, frontière, téléportation, arrêt ou mort du processus). Sa passerelle, qui garde sa connexion, est le seul point fixe : un texte (`send`) y passe aussitôt ; un effet (`effect`) l'y attend, dans l'ordre de son expéditeur, 200 au plus et 30 secondes, et s'applique une fois à l'arrivée. S'il ferme sa connexion, rien n'est gardé : on ne lui raconte pas ce qui s'est dit sans lui. Un module n'a donc plus à garder de copie.
- **Un message direct et une diffusion arrivent dans l'ordre où un processus les a envoyés.** Sinon un service d'un autre processus, prévenu d'une arrivée par `player.connected`, répondait avant de savoir où est le joueur, et sa réponse se perdait. Une diffusion coupe donc l'envoi groupé en deux.
- **Un effet qui a fait le plus long chemin passe devant** : il a d'abord cherché le joueur là où il n'était plus. Celui qui repart dans le dixième de seconde de son arrivée attend que ses effets soient rangés, puis les emporte.
- **Ce qui n'est pas couvert** : ce qu'on dit à un joueur sur `player.entered`, avant que sa connexion soit rattachée (parler sur `player.connected`), un joueur dont la passerelle elle-même s'arrête, une coupure de Valkey, un processus figé que Valkey compte encore comme à l'écoute, un effet dont le passage n'a jamais été confirmé (peut-être déjà appliqué : on préfère une perte à un doublon), les intentions du joueur pendant la sauvegarde du passage, et les messages entre processus (`ctx.bus.send`).
- **Plusieurs signaux d'arrêt ne font qu'un arrêt** : Ctrl+C puis SIGTERM sortait avec le code 0 avant la fin de la sauvegarde, et deux fois le même signal (un seul Ctrl+C sous `npm run dev`) tuait le processus au milieu.
- **Un test de navigateur ne suppose rien de ce qui l'entoure** : il se place sur un sol dégagé connu (`openNear`), loin des autres tests, n'affirme pas qu'il est seul, et attend dans la page elle-même. Sans carte graphique, dessiner un nouveau lieu la fige jusqu'à cinq secondes, parfois plus de dix : le client ne prend donc plus son propre silence pour celui du serveur.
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

## Contenu et équilibrage
Les chiffres sont dans `packages/content/src/e-content/balance.ts`, avec les fonctions pures qui s'en servent ; `node tools/e-content/simulate.ts` donne les durées. On importe ces règles depuis `@bml/content/e-content/balance`, pour n'avoir qu'un endroit.

- **Cinq paliers, chacun une demi-fois plus fort que le précédent** en dégâts et en vitesse d'outil : l'écart se sent, mais un débutant armé reste utile dans un groupe.
- **Le temps de récolte est écrit pour l'outil minimal.** Un niveau de compétence enlève 2 % ; les vingt niveaux valent à peu près un palier, jamais plus : l'outil compte davantage que l'ancienneté.
- **Une dizaine de travaux ouvre le palier suivant**, dans la même compétence. La recette apparaît avec le niveau ; seules celles qui changent le rapport aux autres (répéteur, salle, ondes courtes, brouilleur) demandent un cahier trouvé, acheté ou transmis.
- **Une vie dure** : la faim vide la jauge en huit heures réelles au repos, la soif en cinq, la fatigue en sept. Travailler coûte la moitié de plus, courir le double. Le froid creuse la faim et la chaleur la soif, pour que les vêtements valent de la nourriture.
- **Entre 3 et 34 °C ressentis, personne ne meurt du climat**, et la zone confortable va de 8 à 29 °C. Une tenue d'hiver complète vaut 30 °C : elle ouvre la neige, elle est une faute en été. Une chaleur négative rafraîchit.
- **Les résistances s'additionnent et s'arrêtent à 75 %**, pièces, modules et bonus compris. Aucune tenue ne protège de tout : la tôle attire le courant, le grand froid ralentit.
- **On répare avec des trousses, pas avec les pièces d'origine** (`REPAIR_KITS`, `kitsToRepair`) : une trousse rend une valeur fixe, environ deux fois et demie la sienne. Arrondir pièce par pièce demandait un moteur neuf pour une égratignure. La trousse simple va jusqu'au palier 3, celle de mécanicien partout. Remettre à neuf coûte toujours moins que refaire ; un test le vérifie pour chaque outil, arme et pièce d'armure.
- **La valeur d'un objet se calcule** : les matières qu'il contient, fois une part de travail bornée à 1,8. Un marchand paie au plus la moitié de la valeur et vend au moins un quart au-dessus. Comme 1,8 × 0,5 < 1,25, acheter, fabriquer et revendre perd toujours, quel que soit le nombre d'étapes. Démonter ne rend jamais plus de matière qu'il n'en est entré : un test le vérifie pour chaque recette.
- **Un marchand ne prend pas au détail ce qui vaut moins d'une pile** : le bois et la pierre ne fabriquent pas de monnaie. Tout objet fabriqué a un acheteur, sauf la pierre travaillée, les boissons et les récipients. L'armurier et la couturière reprennent ce qu'ils vendent.
- **Une gourde revient toujours** : la tisane, la bière ou la décoction rendent le récipient, et une gourde pleine vaut au moins une vide. Le seau sert au mortier et aux teintures.
- **Le premier récepteur se fait partout en moins d'une heure** (19 à 31 minutes depuis les trente-quatre villes de départ, dans la simulation, pour qui sait tout et ne se trompe pas), avec ce qui traîne partout : poteau tombé, cailloux, branches. Chaque zone a au moins un affleurement de galène, jusque sur les îlots, tant qu'il y reste trois tuiles de côté au sec. Mesuré par neuf tirages autour de chaque ville : depuis le centre, la galène la plus proche est à 20 à 100 tuiles le plus souvent, à moins de 200 toujours. Une pyrite ou une lame bleuie avec une mine de crayon la remplace, comme dans les vrais postes de fortune.
- **Le début ne dépend d'aucun objet unique** : le premier fer vient des ferrures d'un poteau tombé aussi bien que d'une épave, et la bobine se fait sur du bois quand on n'a pas de papier. Une épave qui demande une clé ne bloque donc plus personne. Les tests lisent les chiffres des objets posés sur la carte.
- **Ensuite, aucun paysage ne suffit** : le quartz n'est jamais en ville, les cartes mortes n'y sont presque que là, la fibre de verre vient surtout des bateaux et des éoliennes, l'aluminium des lignes. Il faut marcher, ou échanger. Un test interdit à tout paysage seul de donner la parole.
- **Une ville de départ n'a souvent ni colline, ni lande, ni côte à un quart d'heure de marche** : avec les seuls pays des minerais, vingt-huit sur trente-quatre ne pouvaient pas faire un portatif. On y trouve donc un peu d'étain en ville, un peu de quartz en plaine et en forêt (deux fois plus rares que dans leur pays), du cuivre en refondant du fil, des panneaux fêlés sur les toits tombés, un disque dur dans un bureau, et des centres d'émission en plaine et en forêt. L'Écouteur y rôde aussi. Seule Paris n'a pas de quartz à moins de dix minutes : il faut sortir de la ville.
- **Durées pour une personne seule, qui sait déjà tout et ne se trompe pas**, en moyenne et de la ville la plus favorable à la moins favorable : portatif 3,6 h (3,1 à 4,3), compagnon 6,6 h (6,2 à 7,8), répéteur 9,2 h (8,3 à 11,0), salle 13,8 h (11,5 à 16,3), ondes courtes 20,2 h (18,9 à 23,0). Paris est la plus lente. Réveillé ailleurs, au hasard d'un paysage : au plus 4,4 h, 8,2 h, 11,1 h, 14,2 h et 22,5 h. `tools/e-content/cities.json` garde, pour chaque ville, la distance à laquelle on a vu assez de chaque paysage, sur 169 zones ; un test fait le calcul depuis les trente-quatre et remesure Liège.
- **Hypothèses de ces durées** : on voit 24 tuiles de large en marchant à 4 tuiles par seconde (un téléphone en montre 12 sur 26 : en marchant vers le haut, on y cherche deux fois plus longtemps) ; on fait 1,2 pas pour une tuile à vol d'oiseau (mesuré dans neuf villes : 1,08 à 1,23) ; chaque paysage d'une étape est un aller et retour depuis le centre ; un filon vidé ne resservira pas ; on ne va pas sous terre pour une pierre ; manger, dormir, porter et se perdre ajoutent la moitié. Hors des villes, un autre paysage est compté à 1200 tuiles, la moyenne de ce qu'on mesure autour d'elles. C'est un plancher, pas une moyenne : les blessures, l'armure et la place dans le sac n'y sont pas. Seul, on chasse avec une arme que l'on a faite, jusqu'au niveau 6 et rien qui attaque en groupe. À affiner avec les vraies parties.
- **Le travail d'atelier prend plus de temps à chaque palier** (`RECIPE_PACE`, 1 à 2) : les minerais étant désormais à quelques minutes, c'est lui qui tient les durées, pas une heure de marche vide.
- **Les distances de la simulation sont mesurées, pas souhaitées.** `every` donne, paysage par paysage, les tuiles marchées entre deux objets. `tools/e-content/distances.test.ts` lit 36 zones, villes et campagne à part, trente tirages de ce qui est caché, et refuse un chiffre faux de plus d'un facteur deux dans l'un des deux groupes, un paysage oublié qui en a deux fois plus, ou un chiffre qu'il n'a pas pu juger (un seul est admis : pêcher dans la neige). Un objet trop rare ou trop inégal quelque part n'y est pas inscrit : on en trouve parfois, on n'y compte pas. `node tools/e-content/distances.ts` montre tout.
- **Coût par zone, mesuré sur ces 36 zones** : 1 ms pour tirer ce qui est caché (une fois dans la vie du monde), 5 ms pour disperser les objets de la surface, à chaque chargement.
- **Chaque minerai a son pays** : charbon et fer en forêt, silex et argile en plaine et aux champs, étain et fer sur la lande, cuivre, étain, quartz et argent sur les hauteurs, argile au marais, silex, argile et quartz sur la côte, charbon et cuivre près des usines ; la galène est partout. Dans son pays, un affleurement de trois blocs est à deux à quatre minutes de marche, ailleurs à six. Le lieu décide du minerai, puis les blocs cherchent la terre nue autour ; ce qui n'a pas trouvé de place sous les pavés sort plus loin dans le même paysage : une colline bâtie en porte autant qu'une colline nue. Cent à deux cent soixante blocs par zone, soit un millième du sol au plus. À surface égale, la roche creusée en porte six à quinze fois plus.
- **Ce que le lot pose essaie 64 endroits par objet** avant de renoncer : en ville, une armoire de rue ou un bloc moteur est aussi fréquent qu'annoncé. Une maison isolée dans les champs est meublée comme en ville.
- **Les ondes courtes ne se gagnent pas seul** : leur cahier est gardé par l'Écouteur, prévu pour trois à cinq personnes. La simulation compte quatre personnes armées ce jour-là, et le dit sur la ligne. On peut aussi recevoir le cahier de quelqu'un.
- **Un atelier à moteur demande du courant** ; seul, on tourne la manivelle. C'est la première raison d'avoir des panneaux.
- **Les figures radio sont réelles** : VHF de 144 à 146 MHz, LoRa de 869,4 à 869,65 MHz et 10 % du temps au plus, pertes de câble par bande. La limite de 27 dBm porte sur la puissance rayonnée : puissance et gain ajoutés ne dépassent pas 29,15 dBm (PIRE) pour un poste LoRa avec son antenne, d'où 23 dBm pour le répéteur de crête. Un répéteur compte son antenne une seule fois, dans `radio.gain` ; son `mast` ne dit que la hauteur. Le poste à galène ne consomme rien, puisque l'onde le fait marcher. Un brouilleur ne respecte aucune limite : on le trouve d'autant mieux.
- **L'argent sert aux cavités** : un filtre argenté perd moins. C'est la raison de creuser un filon de palier 3.
- **Antennes, câbles, filtres et modules d'armure ont leurs chiffres dans des tables par clé** (`RADIO_PARTS`, `MODULE_EFFECTS`), car `ItemDef` n'a pas de champ pour eux.
- **Chaque boss demande autre chose que de frapper fort** : placer un obstacle, compter des rangs, émettre à tour de rôle, quitter l'acier, abattre la meute d'abord.
- **Chaque chose à récolter a son objet sur la carte** : le lot A dessine les plus courants ; ceux qu'aucun lot ne pose (`PLACED` : poteau tombé, armoire de rue, pylône, buffet de cuisine...) sont définis et dispersés ici, par `terrain.refine`. Sans cela, près de la moitié des objets n'existait que sur le papier. On ne pose que là où rien ne se tient, et ce qui barre la route garde ses huit voisins libres : aucun passage ne se ferme. Un lot qui reprend un objet le retire de la liste ; pour le lot A, c'est automatique. Le mobilier est provisoire jusqu'au lot Q : on marche dessus, pour ne murer aucune pièce. Leurs dessins, côté client, sont des blocs provisoires en attendant l'atlas du lot F ; les meubles gardent la caisse par défaut.
- **Branches, buissons et épaves sont posés dans tous les paysages** (`EVERYWHERE`), même ceux où le lot A n'en met pas : on naît n'importe où.
- **Une table ne sait pas promettre deux choses** (`LootDef` tire au poids) : un champ de lin ne rend que des tiges, et l'on bat une tige pour avoir la graine.
- **Les durées de repousse sont en minutes de jeu**, 1440 par jour.
- **Prises laissées aux autres lots** : des étiquettes (`ore`, `ingot`, `fodder`, `seed`, `salvage`, `food`, `repair`), les paliers, et `charged-cell`, seul objet que rien ne produit ici. Les minerais profonds du lot P donneront les mêmes lingots que la récupération.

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
- **Une voiture bloque les trois cases sur lesquelles elle est dessinée** : un objet invisible (`car-end`) de chaque côté. Elle ne reste que là où l'on en fait le tour à pied, loin des murs et des portes ; démontée, elle emporte ses bouts.

## Lot D : radio

- **Un site compte par sa cellule et par sa classe : creux, versant ou crête.** La distance et le trajet partent toujours du milieu de la cellule zoom 14, aux deux bouts ; la classe vient du relief de la tuile exacte, comparé à celui des alentours. Choisir la colline change donc vraiment la portée (un répéteur de crête joint 90 % des postes à 10 km, 66 % depuis un creux), et un attaquant n'apprend qu'une chose de plus que la cellule : laquelle des trois classes. Un test mesure tout ce que rendent des milliers de lectures prises de partout : une valeur par couple cellule et classe, jamais plus. Cela remplace la règle « un site compte par sa cellule, pas par la tuile ».
- **Les stations du jeu sont sur une grille tirée du hachage, pas dans la base** : elles existent partout, même sans données de carte, et ne coûtent rien tant que personne n'écoute. Elles donnent la météo à venir, les tempêtes solaires et des conseils : il y a une raison d'écouter. Leurs noms sont refusés aux joueurs.
- **Le récepteur à cristal entend toujours la Porteuse**, en bas de sa bande, partout dans le monde : la première heure a toujours une voix.
- **Un joueur a un indicatif pour tous ses postes portés**, tiré au sort, puis au choix. Ce qui ressemble à un vrai indicatif est refusé, même coupé par des espaces ou des tirets et suivi d'un prénom ; quelques noms innocents (« Relais N 2 Nord ») le sont aussi, tant pis. Un indicatif collé au prénom (« F4ABCPaul ») passe : rien ne le distingue d'un mot. Une station a le sien, et en change quand elle change de mains : on ne se fait pas passer pour celui qu'on a pillé.
- **Un canal est sa clé** : créer un canal du même nom fait une nouvelle clé, et ceux qui gardent l'ancienne n'entendent plus rien. C'est la rotation.
- **Les conversations restent sur l'appareil du joueur**, par choix : le serveur ne garde que ce qu'une salle garde, et les messages en route. Qui change d'appareil les perd ; une salle est faite pour cela.
- **Un échec ne dit son endroit et sa raison que devant un répéteur**, qui est public. Devant une personne, c'est « personne ne l'a entendu », sans plus : le reste dirait où elle est.
- **« Qui m'entend ? » est une annonce locale** : les répéteurs et les salles à portée répondent une fois. L'annonce au loin est relayée, et coûte du temps d'antenne.
- **Le maillage en clair, c'est le canal public** : tout le monde en a la clé.
- **Une antenne directive portée dans le sac ne sert qu'une fois orientée** ; une antenne filaire longue ne se porte pas, elle demande un mât.
- **Une station sans alimentation connue est nourrie gratuitement** tant qu'aucun lot ne répond à la demande `power`. Dès qu'une réponse vient, c'est elle qui compte.
- **Un câble est perdu quand l'un de ses deux bouts tombe.**
- **Cinq messages d'affilée, puis un toutes les 1,5 s**, en plus du temps d'antenne légal. Le lot L refuse un texte par la garde `radio.send`, un indicatif par `radio.callsign`, et une personne bloquée par `hear`.
- **Le relèvement tire son erreur une fois par couple de lieux** et la garde : le répéter ne l'affine pas.
- **La foudre frappe les stations pendant les orages**, d'autant plus que leur antenne est haute. Les coups sont une fonction pure de la station et de l'heure : le service, qui tourne sans la zone, et la zone, à son réveil, trouvent les mêmes. Un parafoudre monté encaisse un coup et disparaît (il échoue une fois sur vingt) ; une station dont la recette en contient un est à l'abri pour de bon. Sans lui, le préamplificateur et le filtre brûlent, et la station reste éteinte jusqu'à ce que quelqu'un vienne la rallumer.
- **Le premier message direct est toujours relayé par tous ; seuls l'accusé de réception et ce qui fut adressé à soi apprennent un chemin.** Une annonce ou un message de canal montrent qui l'on entend, pas qui nous entend.
- **L'accusé d'un message relayé par tous est lui aussi relayé par tous, après un silence.** Renvoyé par un seul chemin, il était recouvert neuf fois sur dix par le message qui se propageait encore (mesure : 250 relais, 6 accusés sur 60 avant, 59 après, et moins d'émissions en tout car on ne recommence plus). Un relais qui a mal entendu parle le dernier : le chemin appris passe par les bons liens.
- **Un essai raté n'est pas un échec.** Trois essais par le chemin connu, puis deux par tous les relais. Le joueur lit « nouvel essai, 2 sur 5 » et la raison du précédent ; l'échec n'est dit qu'une fois, à la fin.
- **La carte suit un seul chemin**, le plus long parcouru, puis celui qui a abouti : chaque trait correspond à un saut qui a eu lieu, même quand vingt relais ont repris le message.
- **Un canal n'accuse rien.** « Entendu par quelqu'un » ne vient que de qui a la clé et écoute. Un inconnu qui capte le chiffré ne se trahit pas, et un poste muet n'entend pas les canaux, seulement ce qui lui est adressé.
- **Une salle sert trois membres à la fois, dans l'ordre, chacun par son chemin.** Ce qu'un membre a manqué reste dû tant qu'il n'en a pas accusé réception ; sans réponse, on l'appelle encore deux fois, cinq puis dix minutes plus tard, puis une seule fois pour ce qui se dit ensuite, au plus toutes les vingt minutes : chaque appel inonde la région. Un appel que la salle n'a pas pu émettre, faute de temps d'antenne ou de courant, n'inonde rien : il est remis de cinq minutes et ne compte pas. Le moindre signe de lui (annonce, demande, message, retour en jeu, poste rallumé) relance l'envoi. Une salle prise est vidée, dans la base aussi. Un message refusé par la salle est dit refusé, pas reçu.
- **L'identifiant d'un message de salle ne dit pas son ordre** : il vient du bloc du processus qui l'a créé. L'ordre d'arrivée est un numéro par salle (`seq`), gardé à part ; le client nomme le dernier message qu'il a, le serveur en retrouve le rang.
- **Un message est lu quand sa conversation est à l'écran**, pas quand le panneau est ouvert : sur un autre onglet il est compté dans le titre de l'onglet et annoncé au lecteur d'écran ; s'il arrive sur une autre sorte de poste que celui en main, il est compté à côté du choix du poste.
- **Les annonces du jeu se posent au-dessus du panneau ouvert**, deux au plus sur un téléphone : elles ne couvrent jamais ses commandes. Sur un téléphone couché, le panneau perd une trentaine de pixels pour leur laisser la place d'une.
- **Un joueur est accueilli par la radio quand on sait où lui écrire.** Sur une machine chargée, la radio peut apprendre son arrivée avant sa présence : sa liste de postes se perdait, et le cadran ne venait jamais. `ctx.send` dit désormais s'il a trouvé où envoyer, et la radio recommence chaque seconde.
- **Une émission donne un seul cône**, depuis l'endroit où elle fut entendue, et seulement à une antenne tournante de la même bande. On relève tout ce qu'on entend, brouillage et messages chiffrés compris : pour croiser, il faut une deuxième émission et un deuxième lieu.
- **Un câble part par courrier** : les rouleaux quittent le sac et le câble existe, ou les rouleaux reviennent, jamais autre chose.
- **La pluie et la neige mouillent le feuillage** aux deux bouts d'un lien VHF ou LoRa ; le brouillard porte plus loin. Le site essayé avant de bâtir en tient compte.
- **Dans une galerie, deux personnes s'entendent à portée de roche quelle que soit leur cellule** : sous terre, la radio connaît un bloc de 32 tuiles, et ne donne ce lieu à personne.
- **Un réglage sans azimut laisse l'antenne comme elle est** : régler sa puissance n'oriente pas une Yagi vers l'est par accident. Montré au joueur, l'azimut 0 veut dire « jamais tournée ».
- **Événements du monde** : `radioNoise` est un bruit en dB et `hfBlackout` une part de 0 à 1, tous deux à pleine puissance de l'événement (255) ; `radius` est lu en tuiles.
- **Un message sans nouvelles pendant trois minutes est dit perdu**, à renvoyer : un processus tué avant sa sauvegarde n'a plus rien à en dire. Un message déjà sauvegardé, lui, repart (test qui tue le processus).

## Lot F : dessins
- **Tout est dessiné par un script** (`tools/f-art`), sans image retouchée ni service extérieur : 16 rampes de 6 tons, l'ombre et le rouge radio. Une teinture remplace une rampe par une autre, ton pour ton ; rien d'autre ne change de couleur.
- **L'atlas produit est versionné** : le client ne dépend pas d'une étape de plus, et un test échoue si le script dessine autre chose. Il compare les pixels et non les octets, car zlib peut compresser autrement sur un autre processeur ; deux exécutions sur une même machine donnent les mêmes octets.
- **La lumière vient toujours d'en haut à gauche** : ce qui regarde à gauche est dessiné à part, jamais retourné. Le miroir au hasard des objets du sol a disparu ; des variantes choisies d'après le lieu le remplacent.
- **Une personne est assemblée dans le client** : corps, habits, cinq pièces d'armure, sac, radio et objet tenu, pièce par pièce. Dessiner d'avance chaque combinaison demanderait des millions d'images. Les 400 dernières poses sont gardées.
- **On voit ce que porte un voisin, donc aussi qu'il porte une radio.** C'est le seul indice gratuit, et il demande d'être à portée de vue.
- **Les personnages que le serveur ne fait que nommer sont habillés par leur clé** (`cast.ts`) ; s'il annonce un équipement, c'est lui qui a raison.
- **Une peinture couvre la rampe la plus présente d'un mur**, et laisse le reste (ferrures, soubassement de pierre).
- **Aucune option d'apparence ne dit qui l'on est** : deux carrures, et tout va avec tout.
- **Ce qui n'a pas de dessin se voit** : une tuile violette à point d'interrogation dans le jeu, et un test qui nomme la clé.
- **Le labour va d'ouest en est** et couvre tout le champ, rangs de terre nue compris : des sillons dans les deux sens montraient la grille, et par morceaux ils ne disaient rien. Il s'arrête aux routes, aux chemins et aux haies ; une case que le tracé lissé d'une route recouvre, même en partie, reste sans sillon.
- **Un toit monte depuis tous ses bords** : chaque pan a sa lumière, adoucie sur deux cases pour qu'un mur en escalier ne tache pas les ardoises (une petite cour est un trou dans le toit, pas un bord), le faîte n'est dessiné que s'il suit au moins quatre cases, et un toit large porte de temps en temps une lucarne, un ventilateur, une cheminée éteinte ou une bâche.
- **L'allure s'ouvre depuis le sac** (ou la touche P), sans bouton permanent : on en change rarement. Un choix que le serveur n'a pas pris disparaît de l'écran après deux secondes.
- **Une chose teinte garde sa couleur au sol** : la couleur s'ajoute à ce que voient les voisins (protocole 3).
- **Un texte posé sur la carte a un contour sombre**, pas de cadre : au moins 4,5:1 sur la neige à midi, mesuré par un test dans le navigateur.
- **Les sols changent de couleur avec la saison** dans le client seulement : givre en hiver, paille et feuilles en automne. Entre les tropiques, toujours l'été. Routes, eau et sable ne changent pas.
- **Une fumée part de la bouche de la cheminée dessinée** (`vent`, à côté du dessin), et non d'une table à part qui se trompait dès qu'on redessinait un four ou qu'on le tournait.
- **Une porte qui n'est pas en façade montre un auvent sur le toit** : vue d'en haut, elle serait sinon cachée par le toit.
- **Chacun choisit son allure quand il veut**, sans prix ni objet : l'écran montre chaque choix sur soi, et les voisins le voient aussitôt. Le serveur vérifie les index.
- **Une plaque d'égout est une trouvaille** : une case de rue sur 300. Les marques les plus calmes d'un sol reviennent deux fois plus souvent.
- **Les tuiles pleines débordent d'un pixel dans l'atlas** et la scène est posée sur les pixels de l'écran : pas de ligne entre deux tuiles, même agrandies de 1,25 ou 1,5.

## Lot Q : maisons
- **Le plan d'un bâtiment est une règle pure** (`rules/q-homes`), tirée de la graine du bâtiment : mêmes octets partout, et un chemin à pied de la rue à chaque pièce de chaque étage. Un test le refait sur des centaines d'emprises, meubles posés.
- **Un étage n'est pas un autre monde** : c'est le niveau au-dessus de la même carte. Un toit en est le plancher, un escalier sous ce toit l'ouvre, et on y bâtit comme en bas, jusqu'à trois étages. Un toit qui porte quelque chose ne se démonte pas ; brûlé, son plancher tient tant que quelque chose y est posé.
- **Une trappe de cave creuse une petite pièce de trois cases sur trois**, sans autre matériau que la trappe. Agrandir demande une pioche, donc le lot P.
- **Un toit ne cache que ce qu'on ne doit pas voir** : il se lève au-dessus de la pièce où l'on est, et de celle dont on voit les occupants par une porte ouverte. Le serveur, lui, n'envoie jamais ce qu'une pièce fermée contient ; un toit opaque n'est pas une protection, c'est une politesse.
- **Aménager se fait par une caisse posée au bord de l'écran**, et non par un menu : on prend, on touche la place, on pose. La place touchée s'annonce d'abord (le doigt cache ce qu'il touche) ; la souris, qui montre déjà sa place, pose au premier clic.
- **Un refus se dit en une phrase avant de poser**, avec la case barrée. Le navigateur applique la même règle que le serveur (`placing`), et le serveur a le dernier mot.
- **Rien ne se pose qui fermerait le passage** : ni devant une porte, ni de façon à isoler un coin ou quelqu'un. C'est la seule règle qui refuse une place libre.
- **Un mur ne se déplace pas, il se démonte** : il rend ses matériaux. Un meuble se déplace avec ce qu'il contient, sans passer par le sac.
- **Défaire repasse par les mêmes portes que faire** : chaque pas reprend ou repaie ce que l'action avait pris. Cinquante pas, oubliés quand on ferme la caisse. Ce qu'un pillage a détruit ne revient pas.
- **Une teinture sèche n'est pas rendue** quand on reprend un meuble peint ; elle l'est quand on défait.
- **Un plan copie ce qu'on a le droit de refaire là**, quatre niveaux, 24 cases de côté, et reste à son auteur. Il se paie comme le reste : ce qui manque au sac reste à faire, et on revient avec le reste des planches.
- **Le confort est une somme de douze envies plafonnées** (dormir, se chauffer, s'éclairer, une table, de la compagnie…), cent au plus : une petite pièce où rien ne manque vaut un palais, et dix lits n'en valent qu'un. Une pièce de moins de quatre cases compte pour moitié.
- **Un poêle chauffe tant qu'il brûle et jamais au-delà de 22 degrés** : on l'ouvre moins quand il fait bon. Les murs seuls prennent la moitié du froid, et une porte ouverte en rend une partie.
- **On donne une clé à quelqu'un, pas à un nom** : il faut l'avoir devant soi, à portée de voix. Les groupes (clan, alliés, tout le monde) se choisissent chez soi. Ranger ou aménager suppose d'entrer.
- **On ne visite qu'en venant.** Aucune liste de maisons, aucun classement ; un mot laissé chez quelqu'un se lit sur place.
- **Ce qu'on accroche est à soi** : une carte reçue, une bête abattue, une feuille de carte où l'on a marché, une page qu'on sait lire. Le serveur le vérifie. Les dernières lettres entendues à la radio se choisissent dans la liste ; les plus anciennes se recopient.
- **Un texte encadré se lit sur la carte par qui voit le cadre**, et passe par le filtre des textes de joueurs.
- **Huit styles, seize meubles chacun** (ferme, récupération, atelier, salon d’avant, bord de mer, refuge, transmissions, serre) : chaque style suffit à une maison entière. Un meuble sans usage réel n'existe pas.
- **Les ruines gardent des pages** : dix-huit notes courtes, posées là où quelqu’un les a laissées, choisies d’après le lieu, les mêmes pour tous. Elles ne donnent ni objet ni position.
- **Un rideau se pend sur la fenêtre même**, et la referme : tiré, personne ne voit du dehors ; on l'écarte d'un geste. Sans rideau, une fenêtre laisse voir, et se dessine ouverte.
- **Une cloison peut se refermer autour de sa porte** : le passage passe par la porte, même fermée. La règle du passage ne refuse que ce qui n'en laisse plus aucun.
- **Pendant qu'on aménage, seule la pièce où l'on est se découvre.** Les autres gardent leur toit : vides à l'écran parce que le serveur en tait le contenu, elles mentiraient. L'onglet « Murs » les découvre toutes, puisqu'on y bâtit.
- **La caisse reste ouverte quand on change de processus**, mais ce qui était à défaire est oublié : les pas vivent dans la mémoire du serveur quitté.
- **Un plan se pose par tranches de huit millisecondes** : quatre cents pièces d'un coup arrêtaient le monde des autres un tiers de seconde. Si l'on part en chemin, ce qui est debout le reste.
- **Un refus ne dit rien de ce qu'on ne voit pas.** Viser une case d'une pièce fermée donne toujours la même réponse, qu'elle soit vide ou pleine, et un numéro caché répond comme un numéro qui n'existe pas. On voit chez soi et sous son propre toit, même du dehors.
- **Un escalier garde son toit et son palier** : ce toit ne se démonte pas avant lui, et le feu ne perce pas le plancher où l'on débouche. Quand plus aucun chemin ne descend, on redescend avec le plancher.
- **Le toit d'une ruine porte un étage comme un autre** : une échelle dans une remise d'un seul niveau ouvre un grenier.
- **On n'emmure personne, soi compris** : un enclos sans porte de soixante-quatre cases ou moins ne se ferme pas tant que quelqu'un s'y trouve, avec ou sans toit. Plus grand, c'est une cour : on la voit se fermer.
- **Un sol appartient à qui l'a posé**, ou à la maison. On ne l'ôte pas à travers une fenêtre : il faut être dans la pièce, ou n'avoir rien entre la main et lui.
- **Un invité qui aménage n'emporte rien** : ce qui n'est pas à lui reste sur le terrain où il l'a trouvé.
- **Une clé reprise l'est partout.** Chaque processus retient ce qu'on lui a dit des clés et le préfère à ce qu'il lit ; celui qui enregistre le redit une fois la base à jour.
- **Murs et toits se tirent entre deux coins**, comme les sols. Le tour d'une surface garde au sud la place d'une porte quand il n'y en a pas : sinon, on s'enfermerait à chaque maison. Un seul pas pour défaire, et l'on s'arrête où le sac s'arrête.
- **Un plan se montre avant de se poser** : dessiné là où il irait, ce qui n'a pas sa place barré, ce qui est déjà debout laissé de côté, et seul le reste compté. À deux cases près, il retombe sur la maison commencée. Un mur mal placé l'arrête ; un coffre de travers, non.
- **Une lampe à flamme est allumée par la main qui la pose.** On la souffle ensuite si l'on veut.
- **Un cadre vide ou un tapis ne comptent pas comme souvenir** dans le confort. Un ours sculpté, si : il se montre lui-même.
- **Une feuille marchée porte le nom du lieu le plus proche** (« Bruxelles, au nord-est »), tiré de l'atlas public, et montre ses courbes de niveau. Un numéro de feuille ne rappelle rien à personne.
- **Le bureau radio est une vraie station VHF**, faite avec un poste portable et son fouet : il porte plus loin que lui, moins qu'une station à antenne dirigée, et prend le mât voisin comme toute station.
- **Ce qu'on vient de poser ne se reprend pas au même bouton** : il faut toucher le meuble. Un doigt qui tape deux fois ne défait rien.
