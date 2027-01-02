import type { CharacterDef, Count, DialogueDef, FactionDef, Poi, StoryChoice, StoryCondition, StoryPlace } from '@bml/shared';
import { type Both, def, done, has, id, named, recalls, say, take, told, stand } from './write.ts';

export const FACTIONS: FactionDef[] = [
  { ...def(1, 'tuners', ['Les Accordeurs', 'The Tuners'], ['Ils réparent et relient. Se taire est pour eux une impolitesse.', 'They mend and they link. To them, silence is bad manners.']), color: 0xd8bd72, start: 0, hostile: -60, friendly: 30 },
  { ...def(2, 'mutes', ['Les Muets', 'The Mutes'], ['Ils coupent les mâts et dorment bien. Ils ont connu le bruit.', 'They cut masts down and they sleep well. They remember the noise.']), color: 0x76a5bf, start: -10, hostile: -50, friendly: 25 },
  { ...def(3, 'gleaners', ['Les Glaneurs', 'The Gleaners'], ['Tout ce qui fut perdu est à vendre, à quelqu’un, un jour.', 'Everything that was lost is for sale, to someone, some day.']), color: 0xc98058, start: 0, hostile: -60, friendly: 30 },
  { ...def(4, 'watchers', ['Les Veilleurs', 'The Watchers'], ['On dit qu’il n’en reste plus. Ce sont surtout eux qui le disent.', 'They say there are none left. It is mostly they who say so.']), color: 0xb08ebb, start: 0, hostile: -70, friendly: 40 },
];

/** How one is dressed: the look, then a piece for each slot of the gear with its dye, `-` for nothing. */
export type Dress = { look: readonly [body: number, skin: number, hair: number, hairTint: number, top: number, bottom: number]; gear: string; held?: string };
export const DRESS: Record<string, Dress> = {};
/** What each one says on the air when nobody waits for anything: keys `air.<character>.<n>`. */
export const AIR: Record<string, number> = {};
export const DIALOGUES: DialogueDef[] = [];

type Topic = { k: string; ask: Both; answer: Both; when?: StoryCondition };
type Who = {
  faction: string; callsign: Both; city: string; poi?: Poi['kind']; dress: Dress; needs: Count[];
  /** First meeting, the next ones, when his side cannot stand you, once he was helped. */
  hello: Both; again: Both; cold: Both; thanks: Both;
  /** Opens the dialogue before the others when it is true: what was done is remembered. */
  after?: [when: StoryCondition, text: Both][];
  topics: Topic[];
  air: Both[];
};
const NEVER: StoryCondition = { any: [] };
const PLACE: Pick<StoryPlace, 'prefer' | 'radius'> = { prefer: [], radius: 3 };

function who(n: number, key: string, name: string, desc: Both, w: Who): CharacterDef {
  const t = (what: string, text: Both): string => say(`who.${key}.${what}`, text);
  DRESS[key] = w.dress;
  // One callsign on the air, the French one: the client says it in the language of whoever listens.
  say(`callsign.${w.callsign[0]}`, w.callsign);
  AIR[key] = w.air.length;
  w.air.forEach((text, i) => say(`air.${key}.${i + 1}`, text));
  const topics = w.topics.map((x): StoryChoice => ({ key: x.k, text: t(`${x.k}.ask`, x.ask), next: x.k, ...(x.when && { when: x.when }) }));
  const gifts = w.needs.map(({ item, qty }): StoryChoice => ({
    key: `give-${item}`, text: 'who.give', next: 'thanks', when: { all: [has(item, qty), { not: recalls(key, item) }] },
    effects: [take(item, qty), told(key, item), told(key, 'helped'), stand(w.faction, 4)],
  }));
  const open = [...gifts, ...topics];
  DIALOGUES.push({
    id: id(100 + n), key,
    lines: [
      { key: 'cold', text: t('cold', w.cold), when: { standing: w.faction, max: FACTIONS.find((f) => f.key === w.faction)!.hostile }, choices: gifts },
      ...(w.after ?? []).map(([when, text], i) => ({ key: `after-${i + 1}`, text: t(`after.${i + 1}`, text), when, choices: open })),
      { key: 'hello', text: t('hello', w.hello), when: { not: recalls(key, 'met') }, choices: open },
      { key: 'again', text: t('again', w.again), choices: open },
      { key: 'thanks', text: t('thanks', w.thanks), when: NEVER, choices: topics },
      ...w.topics.map((x) => ({ key: x.k, text: t(x.k, x.answer), when: NEVER, choices: open.filter((c) => c.key !== x.k) })),
    ],
  });
  return {
    id: id(40 + n), key, name: { fr: name, en: name }, desc: named(desc), faction: w.faction, callsign: w.callsign[0], home: { city: w.city, ...(w.poi && { poi: w.poi }) }, needs: w.needs, dialogue: key,
    routine: [
      { from: 6, to: 12, place: { ...PLACE, from: 'home', distance: [3, 14] } },
      { from: 12, to: 19, place: { ...PLACE, from: 'home', distance: [14, 32] } },
      { from: 19, to: 6, place: { ...PLACE, from: 'home', distance: [0, 2] } },
    ],
  };
}

export const CHARACTERS: CharacterDef[] = [
  who(1, 'odile', 'Odile', ['Elle dit les heures, puis les noms, puis l’heure encore.', 'She reads out the hours, then the names, then the hour again.'], {
    faction: 'watchers', callsign: ['Petite Ourse', 'Little Bear'], city: 'Bruxelles', dress: { look: [0, 1, 2, 5, 0, 1], gear: '- wool-coat:2 - - leather-boots - vhf-handheld', held: 'pencil' }, needs: [{ item: 'pencil', qty: 2 }, { item: 'herbal-tea', qty: 1 }],
    hello: ['Vous avez une voix plus grave que je croyais. Asseyez-vous, il y a une chaise pour ça.', 'Your voice is lower than I had imagined. Sit down, there is a chair for that.'],
    again: ['Il est tard, ou très tôt. J’ai cessé de trancher.', 'It is late, or very early. I have stopped taking sides.'],
    cold: ['Je dirai votre nom ce soir, comme tous les soirs. N’y voyez pas d’amitié.', 'I will read your name tonight, as I do every night. Do not take it for friendship.'],
    thanks: ['Oh. On m’apporte surtout des problèmes, d’habitude. Merci.', 'Oh. People mostly bring me problems. Thank you.'],
    after: [[done('storm-night'), ['Vous savez, maintenant. Je continue de dire les heures. Dites-moi si vous préférez une autre voix.', 'So now you know. I still read out the hours. Tell me if you would rather have another voice.']]],
    topics: [
      { k: 'list', ask: ['Pourquoi lire cette liste tous les soirs ?', 'Why read that list every night?'], answer: ['Parce qu’un soir quelqu’un a répondu « présent » avec la bouche pleine. Depuis, je la lis à l’heure du dîner.', 'Because one night someone answered “present” with his mouth full. I have read it at dinner time ever since.'] },
      { k: 'before', ask: ['Que faisiez-vous avant ?', 'What did you do before?'], answer: ['De la maintenance. Je montais sur des toits pour que des gens se souhaitent bon anniversaire.', 'Maintenance. I climbed on roofs so that people could wish each other happy birthday.'] },
      { k: 'box', ask: ['Qui a posé les coffrets verts ?', 'Who put up the green boxes?'], answer: ['Des gens prudents. Il paraît que c’est un défaut, quand on est prudent sans prévenir.', 'Careful people. Being careful without telling anyone is a fault, apparently.'], when: done('first-night') },
    ],
    air: [
      ['Ici Petite Ourse. Il est l’heure qu’il est. Je lis les présents : Marthe, Kofi, Ansgar, la petite. Et vous, si vous voulez.', 'Little Bear here. It is whatever time it is. Reading the names: Marthe, Kofi, Ansgar, the little one. And you, if you like.'],
      ['Ici Petite Ourse. Rien à signaler. Je le dis lentement, pour que ça dure.', 'Little Bear here. Nothing to report. I am saying it slowly, to make it last.'],
      ['Ici Petite Ourse. Quelqu’un a toussé sur la fréquence hier à minuit. Soignez-vous. Et la prochaine fois, dites bonsoir.', 'Little Bear here. Someone coughed on this frequency last night at midnight. Look after yourself. And next time, say good evening.'],
    ],
  }),
  who(2, 'marthe', 'Marthe', ['Boulangère. Elle pétrit avec la radio allumée et de la farine sur le bouton.', 'A baker. She kneads with the radio on and flour all over the dial.'], {
    faction: 'tuners', callsign: ['Fournil', 'Bakery'], city: 'Namur', poi: 'city', dress: { look: [0, 2, 3, 3, 2, 3], gear: 'linen-scarf:6 - - - canvas-shoes', held: 'bread' }, needs: [{ item: 'flour', qty: 6 }, { item: 'salt', qty: 4 }],
    hello: ['Poussez la porte, pas la poignée. Vous êtes la voix du relais ? Je vous voyais plus près du sol.', 'Push the door, not the handle. Are you the voice from the relay? I pictured you closer to the ground.'],
    again: ['Encore vous. Il reste le croûton. C’est un compliment, le croûton.', 'You again. There is the crust left. The crust is a compliment.'],
    cold: ['Le pain est pour ceux qui répondent quand on appelle.', 'Bread is for people who answer when they are called.'],
    thanks: ['Posez ça là. Non, là. Bon. Je vous fais la prochaine fournée en premier.', 'Put it there. No, there. Right. You are first out of the next batch.'],
    after: [
      [recalls('marthe', 'lison-alive'), ['Elle écrit mal, Lison. Trois lignes et une faute à « pain ». Je les ai mises au-dessus du four.', 'Lison never could write. Three lines, and “bread” spelled wrong. I pinned them above the oven.']],
      [recalls('marthe', 'lison-lied'), ['Je continue de mettre deux bols. Ne dites rien, mangez.', 'I still put out two bowls. Do not say anything, just eat.']],
    ],
    topics: [
      { k: 'sister', ask: ['Vous parlez souvent d’une sœur.', 'You often mention a sister.'], answer: ['Lison. Elle est partie chercher du sel, le troisième jour. Il y en avait dans le placard, du sel.', 'Lison. She went out for salt, on the third day. There was salt in the cupboard.'] },
      { k: 'three', ask: ['Pourquoi commencer à trois heures ?', 'Why start at three?'], answer: ['Parce que le pain ne sait pas que le monde s’est arrêté. J’ai voulu lui dire, il a levé quand même.', 'Because bread does not know the world stopped. I tried telling it. It rose anyway.'] },
    ],
    air: [
      ['Ici Fournil. Trois heures. La pâte lève, moi aussi, et la première de nous deux qui se plaint a perdu.', 'Bakery here. Three in the morning. The dough is rising and so am I, and the first one to complain loses.'],
      ['Ici Fournil. Farine, eau, sel, et du temps. Du temps, on m’en livre tous les jours.', 'Bakery here. Flour, water, salt and time. Time is the one thing they still deliver.'],
      ['Ici Fournil. Lison, si tu écoutes : j’ai gardé ton bol. Les autres, bonjour quand même.', 'Bakery here. Lison, if you are listening: I kept your bowl. Everyone else, good morning all the same.'],
    ],
  }),
  who(3, 'ansgar', 'Ansgar', ['Gardien de phare. Il a une chèvre et peu de sujets de conversation.', 'A lighthouse keeper, with one goat and few topics.'], {
    faction: 'tuners', callsign: ['Corne de Brume', 'Foghorn'], city: 'København', dress: { look: [1, 0, 7, 5, 1, 0], gear: 'sou-wester:3 oilskin-coat:3 - - rubber-boots', held: 'oil-lantern' }, needs: [{ item: 'tallow', qty: 8 }, { item: 'hay', qty: 10 }],
    hello: ['Attention à la marche. La chèvre s’appelle Administration. Elle mange les papiers.', 'Mind the step. The goat is called Administration. She eats paperwork.'],
    again: ['Vous revoilà. Le vent a tourné. C’est tout pour les nouvelles.', 'You are back. The wind has turned. That is the news.'],
    cold: ['La lampe éclaire aussi ceux que je n’aime pas. C’est le métier.', 'The lamp shines on people I do not like. That is the job.'],
    thanks: ['Ah. Bien.', 'Ah. Good.'],
    topics: [
      { k: 'ships', ask: ['Il passe encore des bateaux ?', 'Do ships still come by?'], answer: ['Un, l’an dernier. Il a klaxonné, j’ai fait trois éclats. La meilleure soirée de l’année.', 'One, last year. It sounded its horn, I gave three flashes. Best evening of the year.'] },
      { k: 'goat', ask: ['Pourquoi « Administration » ?', 'Why “Administration”?'], answer: ['Elle a mangé la lettre qui fermait le phare. Je n’ai donc jamais été prévenu.', 'She ate the letter closing this lighthouse. So I was never notified.'] },
    ],
    air: [
      ['Corne de Brume. Vent de nord-ouest. Mer formée. Chèvre calme.', 'Foghorn. Wind north-west. Sea rough. Goat calm.'],
      ['Corne de Brume. Lampe allumée à la tombée du jour. Si vous la voyez, vous êtes trop près des rochers.', 'Foghorn. Lamp lit at dusk. If you can see it, you are too close to the rocks.'],
      ['Corne de Brume. Il manque une ampoule et un ami. Dans cet ordre.', 'Foghorn. Short of one bulb and one friend. In that order.'],
    ],
  }),
  who(4, 'nour', 'Nour', ['Électricienne. Elle parle plus vite que le courant.', 'An electrician. She talks faster than current.'], {
    faction: 'tuners', callsign: ['Fusible', 'Fuse'], city: 'Casablanca', dress: { look: [0, 3, 4, 0, 3, 2], gear: 'lineman-helmet lineman-harness lineman-gloves:3 - lineman-boots', held: 'lineman-knife' }, needs: [{ item: 'copper-wire', qty: 10 }, { item: 'solder', qty: 2 }],
    hello: ['Ne touchez pas le mur. Ni celui-là. Bonjour ! Le troisième mur, allez-y, adossez-vous.', 'Do not touch the wall. Nor that one. Hello! The third wall is fine, lean on it.'],
    again: ['J’ai trois minutes. J’en ai deux. Parlez.', 'I have three minutes. I have two. Talk.'],
    cold: ['Quelqu’un coupe mes lignes, et quelqu’un d’autre le regarde faire. Vous êtes lequel ?', 'Someone cuts my lines, and someone else watches him do it. Which one are you?'],
    thanks: ['Voilà ! Ça, c’est une phrase utile. Merci.', 'There! Now that is what I call a useful sentence. Thanks.'],
    after: [[{ chose: 'relight', in: 'choice' }, ['Elle tient. L’onde tient ! Je dors deux heures par nuit et je n’ai jamais été d’aussi bonne humeur.', 'It holds. The wave holds! I sleep two hours a night and I have never been in a better mood.']], [{ chose: 'keep', in: 'choice' }, ['Vous avez choisi les petits fils. Bon. J’ai boudé une semaine. Passez-moi la pince.', 'You all chose the small wires. Fine. I sulked for a week. Hand me the pliers.']]],
    topics: [
      { k: 'big', ask: ['Vous voulez vraiment tout rallumer ?', 'You really want to switch it all back on?'], answer: ['Ma mère est morte à deux rues d’un hôpital, parce que personne ne savait qu’il était ouvert. Oui. Tout.', 'My mother died two streets from a hospital, because nobody knew it was open. Yes. All of it.'] },
      { k: 'fear', ask: ['Et s’il retombe ?', 'And if it falls again?'], answer: ['Alors on saura le réparer. La première fois, on ne savait même pas où était l’interrupteur.', 'Then we will know how to mend it. The first time, we did not even know where the switch was.'] },
    ],
    air: [
      ['Fusible, Fusible, j’ai douze volts et je cherche quelqu’un à qui en parler !', 'Fuse, Fuse, I have twelve volts and nobody to tell!'],
      ['Ici Fusible. Le rouge sur le rouge, le noir sur le noir. Si vous n’avez que du vert, rappelez-moi avant, pas après.', 'Fuse here. Red to red, black to black. If all you have is green, call me before, not after.'],
      ['Ici Fusible. J’ai remis une rue en lumière. Onze fenêtres. Les gens sont sortis regarder leurs propres fenêtres.', 'Fuse here. I got one street lit again. Eleven windows. People came outside to look at their own windows.'],
    ],
  }),
  who(5, 'kofi', 'Kofi', ['Pêcheur. Il négocie avec la mer et perd avec le sourire.', 'A fisherman. He bargains with the sea and loses cheerfully.'], {
    faction: 'tuners', callsign: ['Pirogue', 'Canoe'], city: 'Dakar', dress: { look: [1, 5, 8, 0, 3, 1], gear: 'reed-hat:3 - - - reed-sandals', held: 'glass-fibre-rod' }, needs: [{ item: 'rope', qty: 3 }, { item: 'salt', qty: 6 }],
    hello: ['Vous arrivez pour le poisson ou pour la conversation ? Le poisson est parti.', 'Here for the fish or for the talk? The fish has left.'],
    again: ['Ah ! Asseyez-vous du côté sec. Il n’y a pas de côté sec.', 'Ah! Sit on the dry side. There is no dry side.'],
    cold: ['La mer rend tout, un jour. Même les mauvais services.', 'The sea gives everything back one day. Bad turns included.'],
    thanks: ['Mon ancre, mon filet et moi, nous vous sommes reconnaissants. Surtout le filet.', 'My anchor, my net and I are in your debt. The net especially.'],
    topics: [
      { k: 'far', ask: ['Jusqu’où entendez-vous, d’ici ?', 'How far can you hear from here?'], answer: ['Le soir, sur l’eau plate, un type qui chante faux à huit cents kilomètres. Je ne l’ai jamais dit à personne. C’est peut-être vous.', 'On flat water in the evening, a fellow singing out of tune five hundred miles away. I never told anyone. It may be you.'] },
      { k: 'boat', ask: ['Pourquoi ne pas traverser ?', 'Why not sail across?'], answer: ['Pour aller où ? Les gens que j’entends sont très bien où ils sont : dans la boîte, à l’heure du repas.', 'And go where? The people I hear are fine where they are: in the box, at supper time.'] },
    ],
    air: [
      ['Pirogue, sur l’eau. Trois poissons, dont un que je connaissais. Je l’ai relâché.', 'Canoe, on the water. Three fish, one of whom I knew. I let him go.'],
      ['Pirogue. La nuit la voix marche sur l’eau. Dites quelque chose de gentil, ça va loin.', 'Canoe. At night a voice walks on water. Say something kind, it will go far.'],
      ['Pirogue. J’ai oublié ce que je voulais dire. Ça reviendra avec la marée.', 'Canoe. I forgot what I was going to say. It will come in with the tide.'],
    ],
  }),
  who(6, 'yuna', 'Yuna', ['Onze ans. Elle tient la station pendant la sieste de son grand-père, qui fait de longues siestes.', 'Eleven years old. She runs the station while her grandfather naps, and he naps a lot.'], {
    faction: 'tuners', callsign: ['Grue de Papier', 'Paper Crane'], city: 'Tōkyō', dress: { look: [0, 1, 4, 0, 2, 0], gear: '- linen-shirt:8 - - canvas-shoes satchel', held: 'paper' }, needs: [{ item: 'paper', qty: 10 }, { item: 'honey', qty: 2 }],
    hello: ['Vous êtes la première personne que j’entends ET que je vois. Attendez. Dites « un, deux, trois ».', 'You are the first person I have heard AND seen. Wait. Say “one, two, three”.'],
    again: ['Grand-père dort. On parle bas, ou on va dehors et on parle fort ?', 'Grandpa is asleep. Do we talk quietly, or go outside and talk loud?'],
    cold: ['J’ai écrit votre nom dans le cahier des gens qui ne rappellent pas.', 'I wrote your name in the notebook of people who do not call back.'],
    thanks: ['Pour moi ? Je vais faire une liste de ce que j’en fais. Non, d’abord une liste des listes.', 'For me? I will make a list of what to do with it. No, first a list of lists.'],
    topics: [
      { k: 'school', ask: ['Qui t’apprend tout ça ?', 'Who teaches you all this?'], answer: ['Grand-père pour la radio, Mirela pour l’histoire, Kofi pour les gros mots. Il ne sait pas que je les note.', 'Grandpa for radio, Mirela for history, Kofi for swear words. He does not know I write them down.'] },
      { k: 'before', ask: ['Tu te souviens d’avant ?', 'Do you remember before?'], answer: ['D’un écran avec un chat qui tombait. Tout le monde l’avait vu, on me dit. Ça fait bizarre, un chat que tout le monde a vu.', 'A screen with a cat falling off something. They say everyone had seen it. It is odd, a cat that everyone has seen.'] },
    ],
    air: [
      ['Ici Grue de Papier. Question du jour : est-ce que les pigeons savent qu’on est moins nombreux ? Répondez !', 'Paper Crane here. Question of the day: do pigeons know there are fewer of us? Answer please!'],
      ['Ici Grue de Papier. Grand-père dort. J’ai le droit de parler dix minutes. J’en ai déjà pris quatre hier.', 'Paper Crane here. Grandpa is asleep. I am allowed ten minutes. I already used four of them yesterday.'],
      ['Ici Grue de Papier. J’ai compté les fenêtres allumées. Il y en a une de plus que la nôtre.', 'Paper Crane here. I counted the lit windows. There is one more than ours.'],
    ],
  }),
  who(7, 'tomas', 'Tomás', ['Il a retrouvé un accordéon. Tout le quartier est au courant.', 'He found an accordion. The whole neighbourhood is aware of it.'], {
    faction: 'tuners', callsign: ['Soufflet', 'Bellows'], city: 'Buenos Aires', dress: { look: [1, 2, 5, 1, 1, 0], gear: 'leather-cap leather-vest:1 - - leather-boots', held: 'speaker' }, needs: [{ item: 'leather', qty: 2 }, { item: 'bone-glue', qty: 3 }],
    hello: ['Il manque deux notes. Je joue autour. Vous n’entendrez rien, c’est-à-dire que vous n’entendrez pas ce qui manque.', 'Two notes are missing. I play around them. You will not hear a thing. I mean you will not hear what is missing.'],
    again: ['J’ai appris une valse. Enfin, le début. Le début, plusieurs fois.', 'I have learned a waltz. Well, the beginning. The beginning, several times.'],
    cold: ['Je joue pour ceux qui restent jusqu’au bout.', 'I play for people who stay until the end.'],
    thanks: ['Le soufflet vous remercie. Écoutez : il ne siffle plus que d’un côté.', 'The bellows thank you. Listen: it only wheezes on one side now.'],
    topics: [
      { k: 'why', ask: ['On se plaint de vous à la radio.', 'People complain about you on the air.'], answer: ['Oui. Ils étaient onze à écouter pour se plaindre. Avant l’accordéon, ils étaient deux.', 'Yes. Eleven of them were listening, so as to complain. Before the accordion there were two.'] },
      { k: 'wife', ask: ['Qui vous a appris ?', 'Who taught you?'], answer: ['Ma femme jouait. Moi, je tournais les pages. Il reste beaucoup de pages.', 'My wife played. I turned the pages. There are a lot of pages left.'] },
    ],
    air: [
      ['Ici Soufflet. Une valse. Les deux notes qui manquent, imaginez-les, chacun la sienne.', 'Bellows here. A waltz. Two notes are missing. Please each imagine one.'],
      ['Ici Soufflet. On m’a demandé d’arrêter. On me l’a demandé à la radio, donc on écoutait.', 'Bellows here. I have been asked to stop. I was asked on the radio, so somebody was listening.'],
      ['Ici Soufflet. Ce soir, rien. J’ai les mains froides. Demain, deux fois.', 'Bellows here. Nothing tonight. My hands are cold. Twice tomorrow.'],
    ],
  }),
  who(8, 'tove', 'Tove', ['Muette de parti pris. Elle écrit sur une ardoise, sa nièce lit tout haut.', 'Silent on principle. She writes on a slate, and her niece reads it out.'], {
    faction: 'mutes', callsign: ['Ardoise', 'Slate'], city: 'Oslo', poi: 'village', dress: { look: [0, 0, 1, 5, 0, 2], gear: 'wool-cap:6 wool-coat:6 wool-gloves wool-trousers felt-boots', held: 'stone-axe' }, needs: [{ item: 'wool-cloth', qty: 3 }, { item: 'candle', qty: 4 }],
    hello: ['(Elle écrit, tourne l’ardoise.) « Éteignez ça et entrez. »', '(She writes, turns the slate round.) “Switch that off and come in.”'],
    again: ['(L’ardoise est déjà prête.) « Le thé est chaud. Ne me racontez pas votre journée. »', '(The slate is ready.) “Tea is hot. Do not tell me about your day.”'],
    cold: ['(Elle retourne l’ardoise. Rien n’est écrit dessus.)', '(She turns the slate round. There is nothing on it.)'],
    thanks: ['(Elle pose la main à plat sur la table, un moment. C’est merci.)', '(She lays her hand flat on the table for a while. That is thank you.)'],
    topics: [
      { k: 'why', ask: ['Pourquoi ne plus parler ?', 'Why stop talking?'], answer: ['« Mon père est mort pendant que je répondais à un message. Le message disait : ha ha. »', '“My father died while I was answering a message. The message said: ha ha.”'] },
      { k: 'masts', ask: ['Vous coupez vraiment les mâts ?', 'Do you really cut masts down?'], answer: ['« Un seul. Il donnait sur l’école. Les enfants ont relevé la tête, et il y avait des oies. »', '“One. It overlooked the school. The children looked up, and there were geese.”'] },
    ],
    air: [
      ['Ici Signe. Je lis l’ardoise de ma tante : « Dis-leur d’aller dormir. » Voilà. Bonne nuit.', 'Signe here. I am reading my aunt’s slate: “Tell them to go to bed.” There. Good night.'],
      ['Ici Signe. L’ardoise dit : « Il a neigé. On n’avait pas besoin de vous pour le savoir. »', 'Signe here. The slate says: “It snowed. We did not need you to find out.”'],
      ['Ici Signe. Ma tante désapprouve que je vous parle. Elle a écrit « désapprouve » avec un p de trop. Ne dites rien.', 'Signe here. My aunt disapproves of my talking to you. She spelled “disapproves” with one p too few. Do not say anything.'],
    ],
  }),
  who(9, 'dario', 'Dario', ['Il savait comment tout marchait. Il coupe du bois, maintenant.', 'He used to know how it all worked. He chops wood now.'], {
    faction: 'mutes', callsign: ['Dernière Fois', 'Last Time'], city: 'Roma', dress: { look: [1, 2, 7, 1, 4, 0], gear: '- hide-jacket:5 leather-gloves - leather-boots', held: 'iron-axe' }, needs: [{ item: 'iron-axe', qty: 1 }, { item: 'small-beer', qty: 2 }],
    hello: ['Vous avez un poste sur vous. Ça se voit à la façon dont vous penchez la tête. J’ai fait ça vingt ans.', 'You carry a set. I can tell by how you tilt your head. I did that for twenty years.'],
    again: ['Le bois est rentré. Le reste peut attendre, c’est ce qu’il a de bien.', 'The wood is in. The rest can wait, which is the nice thing about it.'],
    cold: ['Partez avant que je me souvienne de mon ancien métier.', 'Leave, before I remember my old job.'],
    thanks: ['Rien ne vous forçait à y penser. C’est ce qui m’ennuie.', 'Nobody asked you to think of it. That is what bothers me.'],
    after: [[done('the-technician'), ['Vous n’avez rien dit, ou vous avez tout dit. Dans les deux cas, j’ai dormi.', 'Either you said nothing or you said everything. Either way, I slept.']]],
    topics: [
      { k: 'job', ask: ['Quel métier ?', 'What job was that?'], answer: ['Supervision. Quatre cents voyants verts. On me payait pour remarquer le premier qui serait rouge.', 'Supervision. Four hundred green lights. I was paid to notice the first one that turned red.'] },
      { k: 'big', ask: ['Faut-il rallumer le grand réseau ?', 'Should the great network be switched back on?'], answer: ['On l’a fait si grand que personne ne pouvait en tenir un bout. Gardez ce que vous pouvez porter.', 'We made it so big that no one could hold a corner of it. Keep what you can carry.'] },
    ],
    air: [
      ['C’est la dernière fois que j’allume cet engin. Il va geler. Rentrez vos bêtes.', 'This is the last time I switch this thing on. There will be frost. Bring your animals in.'],
      ['Dernière fois, bis. La femme au four, votre fréquence dérive de deux kilohertz. Ça m’empêchait de dormir.', 'Last time, again. The woman with the oven: you are drifting by two kilohertz. It was keeping me awake.'],
      ['Je coupe. J’ai dit que je coupais. Bon. L’accordéon, c’était mieux hier.', 'Signing off. I said I was signing off. Well. The accordion was better yesterday.'],
    ],
  }),
  who(10, 'wanda', 'Wanda', ['Médecin. Elle soigne les deux camps et se plaint des deux.', 'A doctor. She treats both sides and complains about both.'], {
    faction: 'mutes', callsign: ['Cataplasme', 'Poultice'], city: 'Warszawa', dress: { look: [0, 1, 2, 2, 1, 1], gear: 'linen-scarf:6 wool-coat:6 - - leather-boots satchel', held: 'bandage' }, needs: [{ item: 'willow-bark', qty: 6 }, { item: 'alcohol', qty: 2 }],
    hello: ['Montrez les mains. Dehors, lavez-les. Bonjour.', 'Show me your hands. Outside, wash them. Good day.'],
    again: ['Encore debout ? Je note un succès. J’en ai besoin pour mes chiffres.', 'Still standing? I am counting you as a success. I need it for my figures.'],
    cold: ['Je vous soignerai. Je ne suis pas obligée d’être douce.', 'I will treat you. I do not have to be gentle.'],
    thanks: ['Bien. C’est trois fièvres de moins, et une conversation de plus.', 'Good. That is three fevers fewer, and one conversation more.'],
    topics: [
      { k: 'sides', ask: ['Vous êtes du côté des Muets ?', 'Are you with the Mutes?'], answer: ['Je suis du côté des gens qui dorment la nuit. Ils guérissent plus vite, c’est agaçant.', 'I am on the side of people who sleep at night. They heal faster, it is infuriating.'] },
      { k: 'radio', ask: ['Une radio vous aiderait, pourtant.', 'A radio would help you, though.'], answer: ['Elle m’appellerait à quatre endroits à la fois. J’ai déjà connu ça. J’en ai raté trois sur quatre, avec beaucoup de réseau.', 'It would call me to four places at once. I have known that. I missed three out of four, with excellent coverage.'] },
    ],
    air: [
      ['Cataplasme. Faites bouillir l’eau. Non, plus longtemps que ça. Terminé.', 'Poultice. Boil the water. No, longer than that. Over.'],
      ['Cataplasme. L’écorce de saule pour la tête, le miel pour la plaie, et le silence pour tout le reste. Terminé.', 'Poultice. Willow bark for the head, honey for the wound, and silence for everything else. Over.'],
      ['Cataplasme. Un accouchement, cette nuit. Trois kilos deux. Elle crie très bien. Terminé.', 'Poultice. A birth last night. Seven pounds. She screams beautifully. Over.'],
    ],
  }),
  who(11, 'ilias', 'Ilias', ['Il vend les objets avec leur histoire. L’histoire est en supplément.', 'He sells things with their story. The story is extra.'], {
    faction: 'gleaners', callsign: ['Bric-à-Brac', 'Odds and Ends'], city: 'Athína', dress: { look: [1, 3, 5, 1, 4, 2], gear: 'reed-hat hide-jacket:8 - - hide-boots expedition-pack', held: 'handset' }, needs: [{ item: 'dead-phone', qty: 2 }, { item: 'vacuum-tube', qty: 1 }],
    hello: ['Regardez, touchez, demandez. Regarder est gratuit. Demander, ça dépend quoi.', 'Look, touch, ask. Looking is free. Asking depends what.'],
    again: ['Pour vous, je fais un prix. Le même que les autres, mais je le dis avec chaleur.', 'For you, a special price. Same as for everyone, but I say it warmly.'],
    cold: ['Tout a un prix. Le vôtre vient de monter.', 'Everything has a price. Yours just went up.'],
    thanks: ['Un cadeau ? Voyons. Je n’ai pas de case pour ça. Je vais devoir vous être reconnaissant.', 'A gift? Let me see. I have no shelf for that. I shall have to be grateful.'],
    topics: [
      { k: 'messages', ask: ['On dit que vous vendez des messages.', 'They say you sell messages.'], answer: ['Des vieux. Ceux qui dormaient dans les téléphones. « J’arrive » est le plus courant. Je ne le vends pas, celui-là, je le donne.', 'Old ones. The ones asleep inside phones. “On my way” is the most common. I do not sell that one. I give it away.'] },
      { k: 'family', ask: ['Vous n’avez rien gardé pour vous ?', 'Have you kept nothing for yourself?'], answer: ['Une clé. Elle n’ouvre rien que j’aie trouvé. Je l’essaie partout, c’est toute ma religion.', 'One key. It opens nothing I have found. I try it everywhere, that is all the religion I have.'] },
    ],
    air: [
      ['Bric-à-Brac ! Arrivage : quarante cintres, un violon sans cordes, des cordes sans violon.', 'Odds and Ends! Just in: forty coat hangers, a violin with no strings, strings with no violin.'],
      ['Bric-à-Brac. J’achète vieux téléphones, même noyés. Ne les effacez pas. Surtout, ne les effacez pas.', 'Odds and Ends. I buy old phones, even drowned ones. Do not wipe them. Please do not wipe them.'],
      ['Bric-à-Brac. Trouvé : une alliance, gravée « à demain ». Je la garde à l’étal, elle n’est pas à vendre. On peut passer.', 'Odds and Ends. Found: a wedding ring, engraved “see you tomorrow”. It is on the stall, it is not for sale. Anyone may come by.'],
    ],
  }),
  who(12, 'rafe', 'Rafe', ['Ancien chauffeur de bus. Il fait toujours la ligne, à pied.', 'A former bus driver. He still works the route, on foot.'], {
    faction: 'gleaners', callsign: ['Ligne 42', 'Route 42'], city: 'London', dress: { look: [1, 4, 6, 0, 1, 0], gear: 'leather-cap:2 wool-coat:2 - - leather-boots satchel:2', held: 'watch' }, needs: [{ item: 'canvas-shoes', qty: 1 }, { item: 'biscuit', qty: 6 }],
    hello: ['Montez. Façon de parler. On marche, mais on part à l’heure.', 'Hop on. Figure of speech. We walk, but we leave on time.'],
    again: ['Vous êtes en avance de quatre minutes. Je les ajoute à votre carte.', 'You are four minutes early. I will put them on your pass.'],
    cold: ['Complet. Prenez le suivant.', 'Full up. Take the next one.'],
    thanks: ['Voilà qui fera douze arrêts de plus. Merci bien.', 'That is another twelve stops. Much obliged.'],
    topics: [
      { k: 'route', ask: ['Qui prend encore cette ligne ?', 'Who still takes this route?'], answer: ['Une dame, le mardi. Un chien, tous les jours. Il descend toujours au cimetière.', 'A lady, on Tuesdays. A dog, every day. He always gets off at the cemetery.'] },
      { k: 'day', ask: ['Où étiez-vous, le jour du Silence ?', 'Where were you when the Silence came?'], answer: ['Au terminus, avec cinquante-trois personnes et plus de destination affichée. J’ai dit : « On va faire demi-tour. » C’est tout ce que j’ai dit depuis.', 'At the terminus, with fifty-three people and no destination on the board. I said: “We will turn around.” It is all I have been saying since.'] },
    ],
    air: [
      ['Ligne 42, départ à l’heure. Arrêt facultatif partout.', 'Route 42, leaving on time. All stops on request.'],
      ['Ligne 42. Déviation par le pont : il y a un cerf dessus et il n’a pas l’air pressé.', 'Route 42. Diversion at the bridge: there is a stag on it and he seems in no hurry.'],
      ['Ligne 42. Trouvé à bord : un gant gauche. Troisième cette année. Quelqu’un a froid d’un côté.', 'Route 42. Found on board: one left glove. Third this year. Somebody is cold on one side.'],
    ],
  }),
  who(13, 'ines', 'Inês', ['Elle porte les lettres des autres et n’en reçoit pas.', 'She carries other people’s letters and never gets one.'], {
    faction: 'gleaners', callsign: ['Malle-Poste', 'Mail Coach'], city: 'Lisboa', dress: { look: [0, 2, 5, 1, 5, 2], gear: 'sou-wester oilskin-coat:4 leather-gloves - leather-boots frame-pack', held: 'map-case' }, needs: [{ item: 'leather-boots', qty: 1 }, { item: 'trail-ration', qty: 2 }],
    hello: ['Nom, prénom, et l’endroit où vous serez dans trois semaines. Je plaisante. À moitié.', 'Surname, first name, and where you will be in three weeks. I am joking. Half joking.'],
    again: ['Rien pour vous. Je regarde à chaque fois, vous savez.', 'Nothing for you. I do look every time, you know.'],
    cold: ['Votre courrier s’est perdu. Ça arrive aux gens qui perdent celui des autres.', 'Your post went missing. It happens to people who lose other people’s.'],
    thanks: ['Je marcherai dedans jusqu’à ce qu’on voie le ciel à travers.', 'I shall walk in them until you can see the sky through.'],
    topics: [
      { k: 'open', ask: ['Vous lisez les lettres ?', 'Do you read the letters?'], answer: ['Seulement celles qui n’ont pas d’adresse. Il faut bien que quelqu’un les reçoive.', 'Only the ones with no address. Somebody has to receive them.'] },
      { k: 'oldest', ask: ['Quelle est la plus ancienne ?', 'Which one is the oldest?'], answer: ['Une enveloppe « à ouvrir quand ça ira mieux ». Nous sommes trois à l’avoir portée. Personne n’est sûr du moment.', 'An envelope marked “open when things get better”. Three of us have carried it. Nobody is quite sure when.'] },
    ],
    air: [
      ['Malle-Poste. Vingt-deux lettres, un pot de confiture, une dent de lait. Je passe quand je passe.', 'Mail Coach. Twenty-two letters, one pot of jam, one milk tooth. I get there when I get there.'],
      ['Malle-Poste. Écrivez l’adresse en gros. La pluie lit aussi.', 'Mail Coach. Write the address large. The rain reads too.'],
      ['Malle-Poste. À la personne qui signe « ton idiot » : elle a souri. Je devais le dire.', 'Mail Coach. To whoever signs “your idiot”: she smiled. I thought you should know.'],
    ],
  }),
  who(14, 'ruth', 'Ruth', ['Trappeuse. Six chiens, une opinion par chien.', 'A trapper. Six dogs, and an opinion on each.'], {
    faction: 'gleaners', callsign: ['Traîneau', 'Dog Sled'], city: 'Québec', dress: { look: [1, 1, 3, 5, 3, 1], gear: 'polar-hood polar-parka:4 polar-mitts - polar-boots', held: 'rope' }, needs: [{ item: 'raw-meat', qty: 8 }, { item: 'winter-salve', qty: 1 }],
    hello: ['Ne caressez pas le gris. Il compte les doigts.', 'Do not pet the grey one. He counts fingers.'],
    again: ['Les chiens ont su avant moi que c’était vous. Entrez, du coup.', 'The dogs knew you before I did. In you come, then.'],
    cold: ['Six contre un. Sept si je me lève.', 'Six against one. Seven if I get up.'],
    thanks: ['Ils vous aimeront jusqu’à demain midi. C’est long, pour un chien.', 'They will love you until noon tomorrow. That is long, for a dog.'],
    topics: [
      { k: 'alone', ask: ['Vous vivez loin de tout.', 'You live far from everything.'], answer: ['J’étais loin de tout avant. Le reste du monde m’a rejointe, voilà.', 'I was far from everything before. The rest of the world caught up with me, that is all.'] },
      { k: 'wolves', ask: ['Et les loups ?', 'What about the wolves?'], answer: ['Une vieille grise mène la bande. On s’évite avec beaucoup de respect.', 'An old grey female leads the pack. We avoid each other with great respect.'] },
    ],
    air: [
      ['Traîneau. Moins vingt-deux. Les chiens chantent, moi pas.', 'Dog Sled. Eight below. The dogs are singing. I am not.'],
      ['Traîneau. Si vous voyez un chien gris qui a l’air de réfléchir, il est à moi.', 'Dog Sled. If you see a grey dog who seems to be thinking, he is mine.'],
      ['Traîneau. La neige garde les traces deux jours. Tout le monde lit le journal, ici.', 'Dog Sled. Snow keeps tracks for two days. Everybody up here reads the paper.'],
    ],
  }),
  who(15, 'mirela', 'Mirela', ['Archiviste. Elle range le monde par fiches, et il en manque.', 'An archivist. She files the world on cards, and some are missing.'], {
    faction: 'watchers', callsign: ['Fichier', 'Card Index'], city: 'Wien', dress: { look: [0, 1, 4, 4, 0, 0], gear: '- wool-coat:7 linen-wraps - canvas-shoes', held: 'paper' }, needs: [{ item: 'paper', qty: 12 }, { item: 'iron-black-dye', qty: 1 }],
    hello: ['Fiche neuve. Visiteur, debout, chaussures mouillées. Je complète au fur et à mesure.', 'New card. Visitor, standing, wet shoes. I fill in the rest as we go.'],
    again: ['Votre fiche s’épaissit. C’est bon signe, en général.', 'Your card is getting thicker. That is usually a good sign.'],
    cold: ['Votre fiche est complète. Je ne prévois pas d’y ajouter.', 'Your card is complete. I do not expect to add to it.'],
    thanks: ['Reçu ce jour, en bon état, d’une personne qui n’a rien demandé. C’est noté.', 'Received today, in good condition, from someone who asked for nothing. It is on file.'],
    topics: [
      { k: 'register', ask: ['Qu’est-ce que le Registre ?', 'What is the Register?'], answer: ['Ce qu’on sauve quand on n’a qu’un sac et vingt minutes, multiplié par des centaines de sacs. Il n’est entier nulle part. C’était l’idée.', 'What you save when you have one bag and twenty minutes, times a few hundred bags. It is complete nowhere. That was the idea.'] },
      { k: 'who', ask: ['Qui a eu cette idée ?', 'Whose idea was it?'], answer: ['La fiche est manquante. Ne me regardez pas comme ça, c’est moi qui l’ai retirée.', 'That card is missing. Do not look at me like that. I removed it myself.'], when: reachedRegister() },
    ],
    air: [
      ['Ici Fichier. Recherche : la recette du savon, page deux. J’ai la page une. Elle se termine par « attention ».', 'Card Index here. Wanted: how to make soap, page two. I have page one. It ends with the word “careful”.'],
      ['Ici Fichier. Erratum. Hier j’ai dit « perdu ». Lire : « pas encore retrouvé ».', 'Card Index here. Correction. Yesterday I said “lost”. Please read: “not found yet”.'],
      ['Ici Fichier. Si vous brûlez des livres pour vous chauffer, commencez par les annuaires. Gardez la lettre de votre nom.', 'Card Index here. If you burn books to keep warm, start with the phone directories. Keep the page with your name.'],
    ],
  }),
  who(16, 'abel', 'Abel', ['Veilleur de nuit. Il dit que c’est un métier, pas un titre.', 'A night watchman. He says it is a job, not a title.'], {
    faction: 'watchers', callsign: ['Veilleuse', 'Night Light'], city: 'Liège', dress: { look: [1, 2, 8, 5, 4, 1], gear: 'leather-cap:5 wool-coat:5 leather-gloves:5 - leather-boots', held: 'headlamp' }, needs: [{ item: 'chicory-coffee', qty: 2 }, { item: 'lithium-cell', qty: 1 }],
    hello: ['Halte. Voilà, c’est fait. Café ?', 'Halt. There, that is done. Coffee?'],
    again: ['Rien vu, rien entendu. Une bonne nuit, donc une mauvaise histoire.', 'Saw nothing, heard nothing. A good night, which makes for a poor story.'],
    cold: ['Je ne dors pas. Pensez-y, si vous comptiez repasser.', 'I do not sleep. Bear it in mind, if you were planning to come back.'],
    thanks: ['Vous me sauvez de trois à cinq heures. C’est là que c’est long.', 'You have saved me from three to five. That is the long part.'],
    after: [[done('storm-night'), ['Demandez-moi encore pourquoi on n’a rien fait. Une fois par visite, c’est le tarif.', 'Ask me again why we did nothing. Once per visit, that is the fare.']]],
    topics: [
      { k: 'watch', ask: ['Que surveillez-vous ?', 'What are you guarding?'], answer: ['Une porte. Derrière, il y a un escalier, puis une autre porte. Personne ne m’a dit d’arrêter.', 'A door. Behind it there is a stair, then another door. Nobody told me to stop.'] },
      { k: 'watchers', ask: ['Vous en êtes, des Veilleurs ?', 'Are you one of the Watchers?'], answer: ['Je veille, c’est vrai. La majuscule, je vous la laisse.', 'I keep watch, it is true. I leave the capital letter to you.'] },
    ],
    air: [
      ['Ici Veilleuse. Minuit passé. Tout dort. Je vous dis ça à voix basse, montez le son.', 'Night Light here. Past midnight. All asleep. I am saying this quietly, turn it up.'],
      ['Ici Veilleuse. J’ai entendu des pas. C’étaient les miens, avec un écho en retard.', 'Night Light here. I heard footsteps. They were mine, with a slow echo.'],
      ['Ici Veilleuse. Quatre heures. L’heure où l’on se souvient de la porte du garage. Elle est fermée. Dormez.', 'Night Light here. Four o’clock. The hour when you remember the garage door. It is shut. Go to sleep.'],
    ],
  }),
];
/** Whoever waits at a place of a story: no callsign, no town, and no more to say than people one meets once. */
function passer(n: number, key: string, name: Both, desc: Both, faction: string, dress: Dress, hello: Both, topics: Topic[]): CharacterDef {
  const t = (what: string, text: Both): string => say(`who.${key}.${what}`, text);
  DRESS[key] = dress;
  const choices = topics.map((x): StoryChoice => ({ key: x.k, text: t(`${x.k}.ask`, x.ask), next: x.k }));
  DIALOGUES.push({ id: id(100 + n), key, lines: [{ key: 'hello', text: t('hello', hello), choices }, ...topics.map((x) => ({ key: x.k, text: t(x.k, x.answer), when: NEVER, choices: choices.filter((c) => c.key !== x.k) }))] });
  return { ...def(40 + n, key, name, desc), faction, home: { city: '' }, needs: [], dialogue: key, routine: [] };
}
CHARACTERS.push(
  passer(17, 'villager', ['Quelqu’un d’ici', 'Someone from here'], ['Les deux bras en l’air, depuis un moment déjà.', 'Both arms in the air, and has been for a while.'], 'mutes', { look: [1, 3, 4, 1, 2, 4], gear: 'leather-cap:1 wool-coat:3 - - leather-boots' },
    ['Ah, c’est vous. On nous avait annoncé « quelqu’un ». On s’attendait à plus grand.', 'Oh, it is you. They told us to expect “someone”. We had pictured someone taller.'], [
      { k: 'wait', ask: ['Vous attendez depuis longtemps ?', 'Have you been waiting long?'], answer: ['Depuis que le bus ne passe plus. Avant, on attendait le bus.', 'Since the bus stopped running. Before that we were waiting for the bus.'] },
      { k: 'now', ask: ['Et maintenant ?', 'What now?'], answer: ['Maintenant vous sortez votre carnet, vous décidez, et nous, on dira qu’on aurait fait pareil.', 'Now you take out your notebook and decide, and we will say we would have done the same.'] },
    ]),
  passer(18, 'lison', ['Lison', 'Lison'], ['De la farine jusqu’aux coudes, et pas une antenne sur le toit.', 'Flour up to her elbows, and no aerial on the roof.'], 'mutes', { look: [0, 1, 3, 3, 5, 2], gear: '- - - - leather-boots' },
    ['Vous avez de la farine sur la manche. Ce n’est pas la mienne, la mienne est plus grise.', 'You have flour on your sleeve. It is not mine, mine is greyer.'], [
      { k: 'sister', ask: ['Marthe vous cherche.', 'Marthe is looking for you.'], answer: ['Elle a toujours cherché ce qui était posé devant elle. Je suis à quatre jours de marche, pas sur la lune.', 'She has always hunted for things that were right in front of her. I am four days’ walk away, not on the moon.'] },
      { k: 'quiet', ask: ['Pourquoi pas de radio ?', 'Why no radio?'], answer: ['Le pain lève mieux quand on ne lui parle pas de la fin du monde.', 'Bread rises better when nobody talks to it about the end of the world.'] },
    ]),
);
function reachedRegister(): StoryCondition {
  return { any: [{ chapter: 'register', state: 'open' }, { chapter: 'register', state: 'done' }] };
}
say('who.give', ['Donner : {item}, {qty}', 'Give: {item}, {qty}']);
