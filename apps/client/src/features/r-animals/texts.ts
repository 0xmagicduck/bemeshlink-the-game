import type { Dictionary } from '../../core/api.ts';

/** `{who}` is a name or a species: it stands before a colon or in a place where no article is missed. */
export const fr: Dictionary = {
  'animals.book': 'Carnet d’élevage', 'animals.letters': 'Courrier du pigeonnier', 'animals.write': 'Lettre à faire voler',
  'animals.look': 'Examiner', 'animals.feed': 'Nourrir', 'animals.offer': 'Tendre à manger', 'animals.harvest': 'Récolter', 'animals.lead': 'Mettre la corde', 'animals.letGo': 'Lâcher la corde', 'animals.askRope': 'Demander la corde', 'animals.steal': 'Voler cette bête', 'animals.steal.title': 'Voler cette bête ?', 'animals.steal.text': 'Quelqu’un s’en occupe. Votre nom restera attaché à ce geste, et la confiance repartira de presque rien.', 'animals.fill': 'Remplir au seau', 'animals.readLetters': 'Lever le courrier', 'animals.whistle': 'Siffler vos bêtes',
  'animals.age.young': 'tout jeune', 'animals.age.adult': 'adulte', 'animals.age.old': 'grand âge', 'animals.line': '{species}, {age}',

  // What it says, most pressing first.
  'animals.says.ill': 'L’œil est terne. Un remède, ou des jours au sec et le ventre plein.',
  'animals.says.water': 'La langue est sèche. De l’eau à portée, mare ou abreuvoir.',
  'animals.says.food': 'Les côtes se comptent. Un repas de la main, puis une mangeoire garnie.',
  'animals.says.warmth': 'Le poil est trempé de froid. Un abri suffirait, un feu aide.',
  'animals.says.due': 'Le ventre est rond. Naissance dans {time}.',
  'animals.says.shy': 'Vous avez droit à un regard, pas davantage. Nourrissez de la main, puis laissez du temps.',
  'animals.says.young': 'Tout en pattes. La taille viendra, le travail aussi.',
  'animals.says.night': 'Ça dort debout, ou ça fait semblant.',
  'animals.says.theirs': 'Une bête qui suit déjà quelqu’un. Son carnet ne s’ouvre qu’à cette personne et à son clan.',
  'animals.says.far': 'De loin, on ne voit qu’une silhouette. Approchez pour en savoir plus.',
  'animals.says.looking': 'Vous approchez la main.',

  'animals.need.trust': 'Confiance', 'animals.need.food': 'Ventre', 'animals.need.water': 'Eau', 'animals.need.warmth': 'Chaleur', 'animals.need.health': 'Santé', 'animals.need.breath': 'Souffle',
  'animals.trust.0': 'garde ses distances', 'animals.trust.1': 'vous reconnaît', 'animals.trust.2': 'vous suit', 'animals.trust.3': 'dort en paix',
  'animals.food.0': 'vide depuis des jours', 'animals.food.1': 'vide', 'animals.food.2': 'un creux', 'animals.food.3': 'plein',
  'animals.water.0': 'gorge sèche', 'animals.water.1': 'a soif', 'animals.water.2': 'boirait bien', 'animals.water.3': 'a bu',
  'animals.warmth.0': 'grelotte', 'animals.warmth.1': 'a froid', 'animals.warmth.2': 'au frais', 'animals.warmth.3': 'au chaud',
  'animals.health.0': 'au plus mal', 'animals.health.1': 'mal en point', 'animals.health.2': 'se remet', 'animals.health.3': 'en forme',
  'animals.breath.0': 'ne tient plus', 'animals.breath.1': 'court', 'animals.breath.2': 'tient la route', 'animals.breath.3': 'prêt à partir',

  'animals.gives': 'Ce que ça donne', 'animals.ready': 'à prendre', 'animals.in': 'dans {time}', 'animals.minutes': '{n} min', 'animals.hours': '{h} h {m}', 'animals.hoursOnly': '{h} h',
  'animals.cure': 'Soigner avec : {item}', 'animals.smell': 'Faire sentir : {item}',
  'animals.gear': 'Harnachement', 'animals.gear.saddle': 'Selle', 'animals.gear.harness': 'Harnais', 'animals.gear.bags': 'Sacoches', 'animals.gear.on': 'en place', 'animals.gear.have': 'dans votre sac', 'animals.gear.none': 'à fabriquer', 'animals.openBags': 'Ouvrir les sacoches',
  'animals.lineage': 'Lignée', 'animals.trait.hardiness': 'Rusticité', 'animals.trait.yield': 'Rendement', 'animals.trait.temper': 'Sang-froid', 'animals.born.of': 'Parents : {a} et {b}.', 'animals.born.wild': 'Une naissance au grand air, de parents inconnus.', 'animals.unnamed': 'parent sans nom',
  'animals.breedWith': 'Accoupler', 'animals.mates': 'À côté', 'animals.noMate': 'Pour une portée, il en faut deux de la même espèce, à moins de huit pas.', 'animals.rule': 'Un petit tient le milieu entre ses parents, souvent un peu mieux. Entre proches, toujours un peu moins bien.', 'animals.mate.unknown': 'à examiner d’abord', 'animals.mate.traits': 'rusticité {h}, rendement {y}, sang-froid {t}',
  'animals.nest': 'Son pigeonnier : {loft}.', 'animals.nestless': 'Pas encore de pigeonnier. Une journée entière à côté de l’un d’eux, et ce sera le sien.',
  'animals.name': 'Nom', 'animals.rename': 'Donner ce nom',
  'animals.slaughter': 'Abattre', 'animals.slaughter.title': 'Abattre cette bête ?', 'animals.slaughter.text': '{who} : c’est rapide, et cela ne se reprend pas. La viande et la peau resteront sur place.',

  'animals.letter.to': 'La bête ne connaît qu’une route : {loft}. Elle n’emporte qu’une feuille de papier.', 'animals.letter.text': 'Votre lettre', 'animals.letter.left': 'Signes restants : {n}', 'animals.letter.send': 'Lâcher le pigeon',
  'animals.letter.empty': 'Le casier est vide', 'animals.letter.emptyText': 'Un pigeon élevé ici y revient, où qu’on l’emporte. Confiez-en un à quelqu’un qui part, et attendez.',
  'animals.letter.from': 'De {from}', 'animals.letter.mine': 'Pour {loft}', 'animals.letter.flying': 'Parti. Rien ne dira si la lettre est arrivée, sauf une réponse.', 'animals.letter.days': 'il y a {n} jours', 'animals.letter.yesterday': 'hier', 'animals.letter.today': 'aujourd’hui', 'animals.letter.more': 'Lettres plus anciennes',

  // Said by the server.
  'animals.wild': 'Encore à personne. Nourrissez de la main, plusieurs fois, et laissez du temps entre deux.',
  'animals.notYours': 'À quelqu’un d’autre. Une bête se donne en passant la corde de la main à la main.', 'animals.tooYoung': 'Trop jeune. Il faut attendre l’âge adulte.', 'animals.notReady': 'Pas encore assez de confiance pour porter quelqu’un. Son carnet dit combien de repas il manque.', 'animals.noTrust': 'Pas encore assez de confiance. Son carnet dit combien de repas il manque.',
  'animals.noBreeding': 'Pas de petits avec cette espèce.', 'animals.expecting': 'Une naissance est déjà en route.', 'animals.tooWeak': 'Trop faible. Il faut d’abord manger et se remettre.', 'animals.crowded': 'Trop de bêtes ici pour une de plus. Agrandissez ailleurs, ou donnez-en.', 'animals.otherSpecies': 'Deux espèces différentes.', 'animals.tooFarApart': 'Trop loin l’un de l’autre. Amenez-les côte à côte.',
  'animals.bred': '{who} : une naissance est en route.', 'animals.born': '{who} : un petit est né.', 'animals.litter': '{who} : {count} petits sont nés.', 'animals.left': '{who} : plus personne. La faim a eu raison de la confiance.', 'animals.oldAge': '{who} : la vieillesse, pendant le sommeil.', 'animals.mice': '{store} : des souris se servent. Un chat réglerait la question.',
  'animals.needsTool': 'Il vous faut {tool}.', 'animals.tool.knife': 'un couteau', 'animals.tool.bucket': 'un seau', 'animals.tool.shovel': 'une pelle',
  'animals.own': 'C’est une de vos bêtes.', 'animals.keeperAway': 'Son gardien n’est pas là pour répondre.', 'animals.noBags': 'Pas de sacoches sur cette bête.', 'animals.bagsFull': 'Videz d’abord les sacoches.',
  'animals.noFood': '{who} : il faudrait {what}.', 'animals.eats.fodder': 'du foin ou de l’herbe', 'animals.eats.seed': 'des graines', 'animals.eats.meat': 'de la viande', 'animals.eats.fibre': 'des fibres, ortie ou roseau',
  'animals.full': '{who} : plus faim pour le moment.', 'animals.fullUntil': '{who} : plus faim. Le prochain repas qui compte, dans {minutes} min.', 'animals.tooSoon': '{who} : le ventre, oui. La confiance, pas avant {minutes} min.', 'animals.fedTheirs': '{who} : a mangé, et regarde ailleurs. Son gardien, c’est quelqu’un d’autre.', 'animals.next': '{who} : un peu plus de confiance. Encore {left} repas, à {minutes} minutes d’écart, {goal}.', 'animals.nextMeals': 'Encore {left} repas de la main, à {minutes} minutes d’écart, {goal}.', 'animals.opens.keeps': 'pour vous laisser récolter', 'animals.opens.mates': 'pour accepter un partenaire', 'animals.opens.tack': 'pour accepter une selle', 'animals.opens.rides': 'pour porter quelqu’un', 'animals.opened.keeps': '{who} : vous laisse désormais récolter.', 'animals.opened.mates': '{who} : accepte désormais un partenaire.', 'animals.opened.tack': '{who} : accepte désormais une selle.', 'animals.opened.rides': '{who} : accepte désormais de porter quelqu’un.', 'animals.tamed': '{who} : vous suit désormais.', 'animals.closer': '{who} : un peu moins de distance. Encore {left} repas, à {minutes} minutes d’écart.',
  'animals.cannotTame': 'Celui-là ne sera jamais à personne.', 'animals.tooNervous': '{who} : trop sur ses gardes. Reculez, et attendez.', 'animals.troughFull': 'L’abreuvoir est plein.', 'animals.noWater': 'Pas d’eau à portée de seau. Il faut une mare ou une rivière plus près.',
  'animals.healthy': '{who} : rien à soigner.', 'animals.cared': '{who} : soins donnés. Du repos fera le reste.', 'animals.givesNothing': '{who} : ne donne que sa compagnie.', 'animals.notYet': '{who} : rien à prendre pour l’instant.', 'animals.noHive': 'Sans ruche, pas de rayon à lever. Posez une ruche de paille à côté.', 'animals.noSlaughter': 'Pas cette espèce.', 'animals.noName': 'Ce nom est vide.',
  'animals.given': '{who} : la corde est à {to}, désormais.', 'animals.received': '{who} : {from} vous passe la corde. La confiance est à refaire, à moitié.', 'animals.ridden': 'Quelqu’un est dessus.', 'animals.held': 'Quelqu’un tient déjà la corde.', 'animals.asksRope': '{from} tend la main vers la corde. Lâchez-la pour lui donner : {who}.', 'animals.asksForIt': '{from} demande la corde. Mettez-la puis lâchez-la dans la minute pour lui donner : {who}.', 'animals.askedRope': 'C’est demandé. À {to} de vous lâcher la corde.', 'animals.stolen': '{who} : un vol. Quelqu’un d’autre tient la corde.', 'animals.stolenBy': '{who} : un vol, sous vos yeux. C’est {by} qui tient la corde.', 'animals.stole': '{who} : un vol, et vous tenez la corde. Presque toute la confiance est à refaire.',
  'animals.cannotWear': '{who} : cela ne lui va pas.', 'animals.noGear': 'Il manque : {what}. Cela se fabrique.', 'animals.ropeLost': '{who} : la corde a filé. Revenez sur vos pas.', 'animals.thrown': '{who} : la peur a été la plus forte. Vous voilà à terre.', 'animals.balks': '{who} : refuse d’avancer.',
  'animals.onTrail': '{who} : une piste. Suivez.', 'animals.noTrail': '{who} : rien de tel par ici.', 'animals.come': 'Un bruit de pas vous répond.', 'animals.noneComes': 'Rien ne répond. La voix ne porte pas plus loin.', 'animals.noLadder': '{who} : une échelle, non. Cherchez une rampe.', 'animals.exhausted': '{who} : à bout de souffle. Une halte de dix minutes, et ça repart.', 'animals.winded': '{who} : le souffle se raccourcit, l’allure baisse. Une halte ferait du bien.',
  'animals.nested': '{who} : a choisi son pigeonnier, et y reviendra d’aussi loin que vous voudrez.', 'animals.notAPigeon': 'Seul un pigeon porte une lettre.', 'animals.emptyLetter': 'La page est blanche.', 'animals.noNest': '{who} : aucun pigeonnier où revenir. Il faut passer une journée à côté de l’un d’eux.', 'animals.noSky': 'Il faut le ciel ouvert. Sortez d’abord.', 'animals.alreadyHome': '{who} : déjà à la maison. Il faut partir de plus loin.', 'animals.neverBeen': 'Vous n’avez jamais vu {loft}. On n’écrit qu’à un lieu où l’on est allé.', 'animals.noPaper': 'Il manque une feuille de papier.', 'animals.flewOff': '{who} : deux tours au-dessus de vous, puis tout droit vers {loft}.', 'animals.letterHere': 'Une lettre dans le casier.',
};
for (const [wind, where] of Object.entries({ n: 'au nord', ne: 'au nord-est', e: 'à l’est', se: 'au sud-est', s: 'au sud', sw: 'au sud-ouest', w: 'à l’ouest', nw: 'au nord-ouest' })) {
  fr[`animals.growls.${wind}`] = `{who} : grogne. Quelqu’un ou quelque chose, ${where}.`;
  fr[`animals.found.${wind}`] = `{who} : à l’arrêt. C’est tout près, ${where}.`;
}
export const en: Dictionary = {
  'animals.book': 'Stock book', 'animals.letters': 'Loft mail', 'animals.write': 'A letter to fly',
  'animals.look': 'Look over', 'animals.feed': 'Feed', 'animals.offer': 'Hold out food', 'animals.harvest': 'Collect', 'animals.lead': 'Put the rope on', 'animals.letGo': 'Drop the rope', 'animals.askRope': 'Ask for the rope', 'animals.steal': 'Steal this animal', 'animals.steal.title': 'Steal this animal?', 'animals.steal.text': 'Somebody looks after it. Your name will stay tied to this, and trust will start again from next to nothing.', 'animals.fill': 'Fill from the bucket', 'animals.readLetters': 'Check the mail', 'animals.whistle': 'Whistle for your animals',
  'animals.age.young': 'young', 'animals.age.adult': 'grown', 'animals.age.old': 'old', 'animals.line': '{species}, {age}',

  'animals.says.ill': 'The eye is dull. Medicine, or days in the dry with a full belly.',
  'animals.says.water': 'The tongue is dry. Water within reach, pond or trough.',
  'animals.says.food': 'You can count the ribs. A meal from the hand, then a full rack.',
  'animals.says.warmth': 'Cold to the skin. A shelter would do, a fire helps.',
  'animals.says.due': 'The belly is round. Birth in {time}.',
  'animals.says.shy': 'You get a look, no more. Feed by hand, then give it time.',
  'animals.says.young': 'All legs. The size will come, and so will the work.',
  'animals.says.night': 'Asleep on its feet, or pretending.',
  'animals.says.theirs': 'This one already follows somebody. Its book opens only to them and to their clan.',
  'animals.says.far': 'From here it is only a shape. Come closer to know more.',
  'animals.says.looking': 'You hold out a hand.',

  'animals.need.trust': 'Trust', 'animals.need.food': 'Belly', 'animals.need.water': 'Water', 'animals.need.warmth': 'Warmth', 'animals.need.health': 'Health', 'animals.need.breath': 'Wind',
  'animals.trust.0': 'keeps its distance', 'animals.trust.1': 'knows you', 'animals.trust.2': 'follows you', 'animals.trust.3': 'sleeps soundly',
  'animals.food.0': 'empty for days', 'animals.food.1': 'empty', 'animals.food.2': 'peckish', 'animals.food.3': 'full',
  'animals.water.0': 'parched', 'animals.water.1': 'thirsty', 'animals.water.2': 'could drink', 'animals.water.3': 'watered',
  'animals.warmth.0': 'shivering', 'animals.warmth.1': 'cold', 'animals.warmth.2': 'cool', 'animals.warmth.3': 'warm',
  'animals.health.0': 'very low', 'animals.health.1': 'poorly', 'animals.health.2': 'mending', 'animals.health.3': 'sound',
  'animals.breath.0': 'spent', 'animals.breath.1': 'short', 'animals.breath.2': 'good for a while', 'animals.breath.3': 'ready to go',

  'animals.gives': 'What it gives', 'animals.ready': 'to take', 'animals.in': 'in {time}', 'animals.minutes': '{n} min', 'animals.hours': '{h} h {m}', 'animals.hoursOnly': '{h} h',
  'animals.cure': 'Treat with: {item}', 'animals.smell': 'Let it smell: {item}',
  'animals.gear': 'Tack', 'animals.gear.saddle': 'Saddle', 'animals.gear.harness': 'Harness', 'animals.gear.bags': 'Saddlebags', 'animals.gear.on': 'worn', 'animals.gear.have': 'in your bag', 'animals.gear.none': 'to be made', 'animals.openBags': 'Open the saddlebags',
  'animals.lineage': 'Bloodline', 'animals.trait.hardiness': 'Hardiness', 'animals.trait.yield': 'Yield', 'animals.trait.temper': 'Nerve', 'animals.born.of': 'Parents: {a} and {b}.', 'animals.born.wild': 'Born outside, parents unknown.', 'animals.unnamed': 'an unnamed parent',
  'animals.breedWith': 'Pair', 'animals.mates': 'Close by', 'animals.noMate': 'Young take two of the same species, within eight paces.', 'animals.rule': 'The young fall halfway between their parents, often a little better. Between close kin, always a little worse.', 'animals.mate.unknown': 'look it over first', 'animals.mate.traits': 'hardiness {h}, yield {y}, nerve {t}',
  'animals.nest': 'Its loft: {loft}.', 'animals.nestless': 'No loft yet. One whole day beside one, and it will be its own.',
  'animals.name': 'Name', 'animals.rename': 'Give this name',
  'animals.slaughter': 'Slaughter', 'animals.slaughter.title': 'Slaughter this animal?', 'animals.slaughter.text': '{who}: it is quick, and there is no taking it back. Meat and hide will lie where it stood.',

  'animals.letter.to': 'The bird knows one road only: {loft}. It carries a single sheet of paper.', 'animals.letter.text': 'Your letter', 'animals.letter.left': 'Characters left: {n}', 'animals.letter.send': 'Let the pigeon go',
  'animals.letter.empty': 'The pigeonhole is empty', 'animals.letter.emptyText': 'A pigeon raised here comes back here, however far it is taken. Give one to somebody who is leaving, and wait.',
  'animals.letter.from': 'From {from}', 'animals.letter.mine': 'To {loft}', 'animals.letter.flying': 'Gone. Nothing will tell you whether it arrived, except an answer.', 'animals.letter.days': '{n} days ago', 'animals.letter.yesterday': 'yesterday', 'animals.letter.today': 'today', 'animals.letter.more': 'Older letters',

  'animals.wild': 'Nobody’s yet. Feed it by hand, several times, and let time pass in between.',
  'animals.notYours': 'This one is somebody else’s. An animal is given by handing over the rope.', 'animals.tooYoung': 'Too young. Wait until it is grown.', 'animals.notReady': 'It does not trust you enough to carry anyone yet. Its book says how many meals are missing.', 'animals.noTrust': 'It does not trust you enough yet. Its book says how many meals are missing.',
  'animals.noBreeding': 'This species has no young.', 'animals.expecting': 'A birth is already on its way.', 'animals.tooWeak': 'Too weak. It has to eat and recover first.', 'animals.crowded': 'Too many animals here for one more. Settle elsewhere, or give some away.', 'animals.otherSpecies': 'Two different species.', 'animals.tooFarApart': 'Too far from each other. Bring them side by side.',
  'animals.bred': '{who}: a birth is on its way.', 'animals.born': '{who}: one young was born.', 'animals.litter': '{who}: {count} young were born.', 'animals.left': '{who}: gone. Hunger got the better of trust.', 'animals.oldAge': '{who}: died of old age, asleep.', 'animals.mice': '{store}: mice are helping themselves. A cat would settle it.',
  'animals.needsTool': 'You need {tool}.', 'animals.tool.knife': 'a knife', 'animals.tool.bucket': 'a bucket', 'animals.tool.shovel': 'a shovel',
  'animals.own': 'It is one of yours.', 'animals.keeperAway': 'Its keeper is not here to answer for it.', 'animals.noBags': 'No saddlebags on this one.', 'animals.bagsFull': 'Empty the saddlebags first.',
  'animals.noFood': '{who}: it would take {what}.', 'animals.eats.fodder': 'hay or grass', 'animals.eats.seed': 'seeds', 'animals.eats.meat': 'meat', 'animals.eats.fibre': 'fibre, nettle or reed',
  'animals.full': '{who}: not hungry for now.', 'animals.fullUntil': '{who}: not hungry. The next meal that counts, in {minutes} min.', 'animals.tooSoon': '{who}: good for the belly. For trust, not before {minutes} min.', 'animals.fedTheirs': '{who}: has eaten, and looks elsewhere. Its keeper is somebody else.', 'animals.next': '{who}: a little more trust. Meals still needed {goal}: {left}, {minutes} minutes apart.', 'animals.nextMeals': 'Meals from the hand still needed {goal}: {left}, {minutes} minutes apart.', 'animals.opens.keeps': 'before you may collect', 'animals.opens.mates': 'before it takes a mate', 'animals.opens.tack': 'before it takes a saddle', 'animals.opens.rides': 'before it carries anyone', 'animals.opened.keeps': '{who}: you may collect from it now.', 'animals.opened.mates': '{who}: takes a mate from now on.', 'animals.opened.tack': '{who}: takes a saddle from now on.', 'animals.opened.rides': '{who}: carries a rider from now on.', 'animals.tamed': '{who}: follows you from now on.', 'animals.closer': '{who}: a little less distance. Meals still needed: {left}, {minutes} minutes apart.',
  'animals.cannotTame': 'This one will never be anybody’s.', 'animals.tooNervous': '{who}: too much on edge. Step back, and wait.', 'animals.troughFull': 'The trough is full.', 'animals.noWater': 'No water within reach of a bucket. It takes a pond or a river closer by.',
  'animals.healthy': '{who}: nothing to treat.', 'animals.cared': '{who}: treated. Rest will do the remainder.', 'animals.givesNothing': '{who}: gives nothing but company.', 'animals.notYet': '{who}: nothing to take for now.', 'animals.noHive': 'No hive, no comb to lift. Put a straw skep beside them.', 'animals.noSlaughter': 'Not this one.', 'animals.noName': 'This name is empty.',
  'animals.given': '{who}: now with {to}.', 'animals.received': '{who}: {from} hands it over. Half of the trust has to be earned again.', 'animals.ridden': 'Somebody is riding it.', 'animals.held': 'Somebody already holds the rope.', 'animals.asksRope': '{from} reaches for the rope. Drop it to hand over: {who}.', 'animals.asksForIt': '{from} asks for the rope. Put it on and drop it within a minute to hand over: {who}.', 'animals.askedRope': 'You have asked. It is up to {to} to drop the rope for you.', 'animals.stolen': '{who}: stolen. Somebody else holds the rope.', 'animals.stolenBy': '{who}: stolen before your eyes. {by} holds the rope.', 'animals.stole': '{who}: stolen, and the rope is yours. Almost all of the trust has to be earned again.',
  'animals.cannotWear': '{who}: this does not fit.', 'animals.noGear': 'Missing: {what}. It can be made.', 'animals.ropeLost': '{who}: the rope slipped. Go back a little.', 'animals.thrown': '{who}: fear won. You are on the ground.', 'animals.balks': '{who}: will not go on.',
  'animals.onTrail': '{who}: has a trail. Follow.', 'animals.noTrail': '{who}: nothing like it around here.', 'animals.come': 'Footsteps answer.', 'animals.noneComes': 'Nothing answers. A voice carries no further.', 'animals.noLadder': '{who}: not a ladder. Look for a ramp.', 'animals.exhausted': '{who}: out of breath. Ten minutes at a halt will set it right.', 'animals.winded': '{who}: short of breath, and slowing down. A halt would help.',
  'animals.nested': '{who}: has chosen its loft. Take it as far as you like.', 'animals.notAPigeon': 'Only a pigeon carries a letter.', 'animals.emptyLetter': 'The page is blank.', 'animals.noNest': '{who}: no loft to go back to. Raise it beside one.', 'animals.noSky': 'It takes open sky. Go outside first.', 'animals.alreadyHome': '{who}: already home. Take it further away.', 'animals.neverBeen': 'You have never seen {loft}. One only writes to a place one has been to.', 'animals.noPaper': 'A sheet of paper is missing.', 'animals.flewOff': '{who}: two turns above you, then straight for {loft}.', 'animals.letterHere': 'A letter in the pigeonhole.',
};
for (const [wind, where] of Object.entries({ n: 'to the north', ne: 'to the north-east', e: 'to the east', se: 'to the south-east', s: 'to the south', sw: 'to the south-west', w: 'to the west', nw: 'to the north-west' })) {
  en[`animals.growls.${wind}`] = `{who}: growls. Somebody or something, ${where}.`;
  en[`animals.found.${wind}`] = `{who}: stands still. It is very close, ${where}.`;
}
// The server may refuse for these before the lots that own them are there; theirs are the same sentences.
Object.assign(fr, { 'protection.clan': 'C’est un allié de votre clan.', 'protection.ally': 'C’est un allié.', 'protection.beginner': 'Un nouveau venu. Laissez-lui le temps d’arriver.', 'protection.noWar': 'Pas de guerre, pas de prise.', 'protection.outsideSlot': 'Hors des heures de guerre.', 'protection.invulnerable': 'Protégé pour le moment.' });
Object.assign(en, { 'protection.clan': 'One of your own clan.', 'protection.ally': 'An ally.', 'protection.beginner': 'A newcomer. Give them time to arrive.', 'protection.noWar': 'No war, no taking.', 'protection.outsideSlot': 'Outside the hours of war.', 'protection.invulnerable': 'Protected for now.' });
