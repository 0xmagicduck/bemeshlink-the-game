import { type AnyCodec, ProtocolError, Reader } from '@bml/shared';

/** A codec read from dice instead of bytes: samples of every shape a message can take, without listing the messages. */
class Dice extends Reader {
  #seed: number;
  constructor(seed: number) {
    super(new Uint8Array());
    this.#seed = seed * 2654435761 + 1;
  }
  #below(n: number): number {
    this.#seed = (Math.imul(this.#seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((this.#seed / 2 ** 32) * n);
  }
  override get left(): number {
    return 1e9;
  }
  /** Small: the index of a variant, a boolean, a length. */
  override u8 = (): number => this.#below(this.#below(3) ? 2 : 20);
  override u16 = (): number => this.#below(500);
  override u32 = (): number => this.#below(1e6);
  override f32 = (): number => this.#below(100);
  override varint = (): number => 1 + this.#below(3);
  override raw = (n: number): Uint8Array => new Uint8Array(n).fill(97);
}
export function samples(codec: AnyCodec, count: number): unknown[] {
  const out: unknown[] = [];
  for (let seed = 1; out.length < count && seed < count * 60; seed++) {
    try {
      out.push(codec.read(new Dice(seed)));
    } catch (e) {
      if (!(e instanceof ProtocolError)) throw e;
    }
  }
  return out;
}
/** One sample of each shape: which variant, which optional fields, each boolean both ways. */
export function shapes(codec: AnyCodec, max: number): unknown[] {
  const found = new Map<string, unknown>();
  for (const s of samples(codec, 200)) {
    const shape = [...leaves('', s)].map(([path, v]) => (typeof v === 'boolean' || path.endsWith('.t') ? `${path}=${String(v)}` : path)).join();
    if (!found.has(shape)) found.set(shape, s);
  }
  return [...found.values()].slice(0, max);
}
/** Each value inside a message with its path: `snapshot.enter.comps.link.to`. */
export function* leaves(path: string, value: unknown): Generator<[path: string, value: unknown]> {
  if (Array.isArray(value)) for (const v of value) yield* leaves(path, v);
  else if (ArrayBuffer.isView(value)) yield [path, value];
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* leaves(`${path}.${k}`, v);
  else if (value !== undefined) yield [path, value];
}

/**
 * Who may learn a place, and why. `own`: his own place, or one he named himself. `view`: what stands in his area of interest. `earned`:
 * a repeater whose advert he received or that carried his message, at zoom 14. `public`: shown to everybody by the rules of the game.
 */
export type Audience = 'own' | 'view' | 'earned' | 'public';
/** Every place the server can send. A message that gains one fails the tests until somebody has decided who may read it, here. */
export const PLACES: Readonly<Record<string, Audience>> = {
  'welcome.pos': 'own',
  'snapshot.self.pos': 'own',
  'snapshot.enter.comps.pos': 'view',
  'snapshot.change.comps.pos': 'view',
  'snapshot.enter.comps.dir': 'view',
  'snapshot.change.comps.dir': 'view',
  'comps.pos': 'view',
  'comps.dir': 'view',
  'comps.act.dir': 'view',
  // A speed, in tiles per second.
  'comps.velocity': 'view',
  // A card read on a wall, or a sheet of map: what its author had earned, and hung there.
  'comps.display.cell': 'view',
  'chunk.chunk': 'view',
  'tiles.chunk': 'view',
  'chunk.drop.chunks': 'view',
  'effect.pos': 'view',
  'effect.dir': 'view',
  'gather.state': 'own',
  'death.pos': 'own',
  'mine.warning.pos': 'view',
  'mine.collapse.pos': 'view',
  'lift.state.level': 'view',
  // From where he listened, and a wide angle: direction finding is allowed, approximate.
  'radio.bearing.from': 'own',
  'radio.bearing.dir': 'earned',
  'radio.bearing.spread': 'earned',
  // An ore, never somebody.
  'prospect.result.readings.dir': 'own',
  'prospect.result.readings.spread': 'own',
  // His own antenna, seen from it.
  'radio.nodes.nodes.azimuth': 'own',
  'radio.progress.cell': 'earned',
  'radio.map.repeaters.cell': 'earned',
  // Written in the contract by its author.
  'contract.list.list.terms.cell': 'public',
  'contract.state.terms.cell': 'public',
  'clan.state.clan.territory': 'public',
  'clan.territories.list.cells': 'public',
  'world.event.cell': 'public',
  'city.list.cities.cell': 'public',
  // The sheets of the map he walked, told to him alone.
  'home.memories.sheets': 'own',
  // From the corner of his own plan: nowhere in the world.
  'home.plan.pieces': 'own',
  'home.plan.pieces.level': 'own',
  'home.plan.floors': 'own',
  'home.plan.floors.level': 'own',
  // Where the wind goes.
  'weather.windDir': 'public',
};
/** Every place a browser can send: a tile of the game he clicks, in reach. Only the first one comes from the real world, drawn at random in its cell. */
export const SENT_PLACES: readonly string[] = [
  'spawn.choose.pos', 'climb', 'door.toggle', 'inv.useAt', 'face.dir', 'cart.push.dir', 'rail.switch.dir', 'attack.melee.dir', 'attack.ranged.dir', 'lift.go.level', 'move', 'gather.start', 'dig.start',
  'build.place', 'home.move', 'home.cover.tiles', 'home.build.tiles', 'home.plan.save', 'home.plan.apply', 'radio.configure.azimuth',
  // Cells he names on a contract or on a sheet he hangs.
  'contract.offer.terms.cell', 'home.display.display.cell',
];
/** The names of a place, or of a direction to one. */
const PLACE = /^(?:x|y|z|dx|dy|pos|level|cell|cells|zone|tile|territory|chunk|chunks|dir|windDir|azimuth|bearing|spread|distance|range|lat|lon|lng|latitude|longitude|accuracy|altitude|heading|sheets)$/i;
/** Of a skill, of an effect, of a beast. */
const RANK = /(?:^|\.)(?:skills\.list|buffs\.list|comps)\.level$/;
/**
 * The other numbers of each message, by the path to them: none says where somebody or something is. By message and not by name, for an `at`
 * is a date here and may be a tile there. A message of another lot, or a field it adds, is refused until somebody has read it.
 */
const HARMLESS: Readonly<Record<string, string>> = {
  'hello': 'version',
  'ping': 't',
  'block.set': 'who.player',
  'report.send': 'message who.player',
  'move': 'seq',
  'look.set': 'look.body look.skin look.hair look.hairTint look.top look.bottom',
  'inv.move': 'from.container from.slot to.container to.slot qty',
  'inv.drop': 'container slot qty',
  'inv.pickup': 'entity',
  'inv.use': 'container slot',
  'inv.useAt': 'container slot',
  'inv.useOn': 'container slot entity',
  'container.open': 'entity',
  'container.close': 'container',
  'hold': 'slot',
  'home.move': 'entity rot',
  'home.paint': 'entity paint.tint paint.pattern',
  'home.cover': 'item',
  'home.display': 'entity display.card.id display.card.at display.card.signal.snr display.card.signal.rssi display.card.equipment display.fragment display.boss',
  'home.build': 'structure rot',
  'home.plan.look': 'plan',
  'home.plan.save': 'w h',
  'home.plan.apply': 'plan rot',
  'home.plan.delete': 'plan',
  'home.rights': 'claim who.id rights list.who.id list.rights',
  'home.note': 'entity',
  'home.notes': 'entity notes.id notes.at',
  'cart.push': 'entity',
  'rail.switch': 'entity',
  'lift.go': 'entity',
  'craft.queue': 'recipe times station',
  'craft.cancel': 'index station',
  'craft.collect': 'station',
  'build.place': 'structure rot',
  'build.remove': 'entity',
  'build.repair': 'entity',
  'build.upgrade': 'entity',
  'build.toggle': 'entity',
  'build.access': 'entity',
  'build.label': 'entity',
  'claim.info': 'entity radius upkeepUntil shared.id',
  'claim.share': 'entity player',
  'power.link': 'from to',
  'power.info': 'entity supplyW drawW chargeWh capacityWh autonomy links',
  'power.crank': 'entity',
  'home.set': 'entity',
  'rest': 'entity',
  'ride.mount': 'entity',
  'ride.hitch': 'carrier cart',
  'animal.info': 'entity trust needs.food needs.water needs.warmth needs.health traits.hardiness traits.yield traits.temper bornAt dueAt harvest.item harvest.readyAt',
  'animal.feed': 'entity',
  'animal.breed': 'a b',
  'animal.harvest': 'entity',
  'animal.slaughter': 'entity',
  'animal.name': 'entity',
  'animal.lead': 'entity',
  'animal.gear': 'entity',
  'letter.send': 'pigeon',
  'letter.list': 'before letters.id letters.at',
  'travel.go': 'base',
  'respawn': 'base',
  'shop.open': 'npc merchant revision offers.offer offers.give.item offers.give.qty offers.give.load offers.give.tint offers.give.ref offers.price.item offers.price.qty offers.stock buys.item buys.price.item buys.price.qty buys.each offers.give.wear',
  'shop.buy': 'npc offer times revision',
  'shop.sell': 'npc container slot qty revision',
  'trade.ask': 'player',
  'trade.answer': 'player',
  'trade.offer': 'items.container items.slot items.qty',
  'trade.lock': 'revision',
  'stall.open': 'entity',
  'stall.offer': 'entity sale.give.item sale.give.qty sale.price.item sale.price.qty offer',
  'stall.access': 'entity',
  'stall.buy': 'entity offer times revision',
  'stall.log': 'entity before sales.id sales.at sales.give.item sales.give.qty sales.price.item sales.price.qty sales.tax.item sales.tax.qty',
  'notice.publish': 'node goods.item goods.qty price.item price.qty place.city hours place.clan to.channel to.room to.contact',
  'notice.withdraw': 'notice',
  'contract.offer': 'entity terms.goods.item terms.goods.qty terms.to.city pay.item pay.qty deposit.item deposit.qty hours terms.wh terms.to.clan to.player terms.hours terms.from.city terms.from.clan',
  'contract.sign': 'contract',
  'contract.prove': 'contract entity',
  'contract.collect': 'contract',
  'contract.cancel': 'contract',
  'radio.power': 'node',
  'radio.tune': 'node freq',
  'radio.configure': 'node txPower',
  'radio.send': 'node ref to.channel to.room to.contact',
  'radio.advert': 'node',
  'radio.channel.leave': 'channel',
  'radio.contact.forget': 'contact',
  'radio.route.reset': 'contact',
  'radio.room.login': 'node room',
  'radio.room.history': 'node room after',
  'radio.room.configure': 'room',
  'radio.listen': 'node',
  'radio.jam': 'node',
  'radio.bearing': 'node heard',
  'radio.cards': 'before cards.id cards.at cards.signal.snr cards.signal.rssi cards.equipment',
  'clan.create': 'color',
  'clan.settings': 'color',
  'clan.invite': 'who.player',
  'clan.answer': 'clan',
  'clan.kick': 'player',
  'clan.role.save': 'role permissions rank',
  'clan.role.delete': 'role',
  'clan.role.assign': 'player role',
  'clan.leader': 'player',
  'clan.deposit': 'container slot qty',
  'clan.withdraw': 'item qty',
  'clan.tax': 'percent',
  'clan.share': 'player weight',
  'clan.payout': 'goods.item goods.qty',
  'clan.log': 'before entries.id entries.at entries.text.params.value.v',
  'clan.territory': 'claim',
  'diplomacy.propose': 'clan days',
  'diplomacy.answer': 'proposal',
  'diplomacy.break': 'clan',
  'diplomacy.log': 'before entries.id entries.at entries.text.params.value.v',
  'war.declare': 'clan slot.startMinute slot.minutes tribute.item tribute.qty',
  'war.surrender': 'war',
  'chronicle.read': 'before',
  'city.contribute': 'city container slot qty',
  'dialogue.open': 'npc',
  'dialogue.choose': 'npc',
  'story.choose': 'story',
  'notebook.read': 'before',
  'fragment.share': 'fragment to.player to.node',
  'fragment.combine': 'player mine theirs',
  'fragment.answer': 'player',
  'chapter.vote': 'chapter node',
  'pong': 't',
  'session.ok': 'account',
  'account.export': 'part data',
  'session.suspended': 'until',
  'welcome': 'player now scale',
  'clock': 'now scale',
  'weather': 'intensity wind celsius',
  'snapshot': 'tick enter.id enter.def change.id leave self.seq self.speed',
  'chunk': 'biome ground objects',
  'tiles': 'changes.at changes.ground changes.object',
  'talk': 'from',
  'toast': 'text.params.value.v',
  'effect': 'power',
  'inv.container': 'container.id container.slots.item container.slots.qty container.slots.load container.slots.tint entity container.slots.wear container.slots.ref',
  'inv.slots': 'container slots.slot slots.stack.item slots.stack.qty slots.stack.wear slots.stack.load slots.stack.tint slots.stack.ref',
  'inv.close': 'container',
  'vitals': 'hunger thirst fatigue warmth wetness',
  'buffs': 'list.until list.level',
  'skills': 'list.skill list.level list.progress',
  'recipes': 'known',
  'gather.state': 'startedAt endsAt',
  'craft.state': 'station jobs.recipe jobs.times jobs.startedAt jobs.endsAt done.item done.qty done.wear done.ref done.load done.tint',
  'home.state': 'bases.id chosen',
  'travel.list': 'bases.id bases.cost.item bases.cost.qty',
  'travel.state': 'to arrivesAt',
  'combat.hit': 'target amount',
  'combat.refused': 'target text.params.value.v',
  'combat.ammo': 'loaded capacity reserve reloadUntil',
  'death': 'cause.params.value.v respawnAt bases.id',
  'protection': 'beginnerUntil invulnerableUntil combatUntil',
  'trade.asked': 'player',
  'trade.state': 'player revision mine.item mine.qty mine.wear mine.tint theirs.item theirs.qty theirs.wear theirs.tint theirs.ref theirs.load mine.load mine.ref',
  'trade.end': 'text.params.value.v',
  'stall.state': 'entity revision offers.id offers.give.item offers.give.qty offers.price.item offers.price.qty offers.left',
  'notice.list': 'list.id list.goods.item list.goods.qty list.price.item list.price.qty list.place.city list.heardAt list.until list.place.clan',
  'notice.heard': 'notice.id notice.goods.item notice.goods.qty notice.price.item notice.price.qty notice.place.clan notice.heardAt notice.until signal.snr signal.rssi notice.place.city',
  'notice.end': 'notice',
  'contract.list': 'list.progress.done.item list.progress.done.qty list.progress.wh list.progress.hours list.id list.terms.wh list.terms.to.city list.pay.item list.pay.qty list.deposit.item list.deposit.qty list.at.city list.until list.terms.goods.item list.terms.goods.qty list.terms.to.clan list.at.clan list.terms.hours list.terms.from.city list.terms.from.clan',
  'contract.state': 'progress.done.item progress.done.qty progress.wh progress.hours id terms.goods.item terms.goods.qty terms.to.city pay.item pay.qty deposit.item deposit.qty at.clan until at.city terms.to.clan terms.wh terms.hours terms.from.clan terms.from.city',
  'radio.nodes': 'nodes.id nodes.freq nodes.txPower nodes.height nodes.battery nodes.duty',
  'radio.channels': 'list.id',
  'radio.contacts': 'list.id list.lastHeard list.signal.snr list.signal.rssi list.unread list.hops',
  'radio.message': 'id at node to.channel text.words signal.snr signal.rssi hops contact to.contact to.room text.text.params.value.v',
  'radio.progress': 'ref hop at signal.snr signal.rssi of',
  'radio.heard': 'id at freq signal.snr signal.rssi text.words text.text.params.value.v',
  'radio.signal': 'node noise signal.snr signal.rssi',
  'radio.room': 'room messages.id messages.at',
  'radio.map': 'repeaters.id repeaters.lastHeard links.a links.b links.snr',
  'radio.card': 'id at signal.snr signal.rssi equipment',
  'radio.weather': 'storm until',
  'clan.state': 'clan.id clan.color clan.leader clan.role clan.permissions clan.roles.id clan.roles.permissions clan.roles.rank clan.members.id clan.members.role clan.members.share clan.treasury.item clan.treasury.qty clan.treasury.wear clan.owed.item clan.owed.qty clan.owed.wear clan.owed.tint clan.owed.ref clan.tax clan.treasury.load clan.treasury.tint clan.treasury.ref clan.owed.load',
  'clan.invited': 'clan',
  'clan.territories': 'list.clan.id list.clan.color',
  'diplomacy.state': 'proposals.days dues.clan.id dues.clan.color dues.goods.item dues.goods.qty dues.ready.item dues.ready.qty dues.until relations.clan.id relations.clan.color relations.until proposals.id proposals.clan.id proposals.clan.color wars.id wars.clan.id wars.clan.color wars.tribute.item wars.tribute.qty wars.startsAt wars.endsAt wars.slot.startMinute wars.slot.minutes wars.ourScore wars.theirScore wars.target',
  'chronicle': 'entries.id entries.at entries.text.params.value.v',
  'world.event': 'id event startsAt endsAt power radius',
  'world.event.end': 'id',
  'city.list': 'cities.id cities.progress cities.needs.item cities.needs.done cities.needs.total',
  'dialogue.line': 'npc character text.params.value.v choices.text.params.value.v',
  'dialogue.end': 'npc',
  'story.choices': 'list.story list.choices.text.params.value.v',
  'notebook': 'entries.id entries.at entries.text.params.value.v entries.story',
  'notebook.entry': 'id at story text.params.value.v',
  'faction.standing': 'list.faction list.standing',
  'fragment.list': 'list.fragment',
  'fragment.asked': 'player mine theirs',
  'chapter.state': 'chapters.chapter chapters.progress chapters.vote.until chapters.vote.stations chapters.vote.shares.percent',
  'home.room': 'rights room.tiles room.comfort room.shelter room.celsius',
  'home.edit': 'undo',
  'home.memories': 'bosses',
  'home.plan': 'plan pieces.def pieces.rot floors.item',
  'home.plans': 'list.id list.w list.h list.cost.item list.cost.qty',
  'prospect.result': 'at readings.ore readings.richness',
  'mine.air': 'oxygen gas water',
  'mine.warning': 'radius',
  'mine.collapse': 'radius',
  'mine.drill': 'entity ore startedAt stored capacity wear nextAt',
  'lift.state': 'entity arrivesAt to',
  'block.list': 'list.who.player',
  'comps.flags': '',
  'comps.clan': 'id color',
  'comps.look': 'body skin hair hairTint top bottom',
  'comps.hp': 'now max',
  'comps.gear': 'item tint',
  'comps.held': '',
  'comps.act': 'seq',
  'comps.stack': 'item qty tint',
  'comps.build': 'rot tier decay owner',
  'comps.power': 'charge',
  'comps.work': 'recipe until',
  'comps.stage': '',
  'comps.node': 'id height',
  'comps.ride': 'carrier seat',
  'comps.carrier': 'riders energy tows towedBy',
  'comps.animal': 'coat led keeper',
  'comps.level': '',
  'comps.paint': 'tint pattern',
  'comps.display': 'card.id card.at card.signal.snr card.signal.rssi card.equipment boss fragment',
};
const READ = new Set(Object.entries(HARMLESS).flatMap(([message, fields]) => fields.split(' ').map((f) => (f ? `${message}.${f}` : message))));
/** `undefined`: no place. Otherwise its path in the lists above, or the field nobody has read yet. */
export function placeIn(path: string): { at: string } | { unknown: string } | undefined {
  const name = path.slice(path.lastIndexOf('.') + 1);
  if (!PLACE.test(name) || RANK.test(path)) return READ.has(path.replace(/^snapshot\.(?:enter|change)\.comps\./, 'comps.')) ? undefined : { unknown: path };
  return { at: /^(?:x|y|z|dx|dy)$/.test(name) || (name === 'level' && /\.(?:pos|from)\.level$/.test(path)) ? path.slice(0, path.lastIndexOf('.')) : path };
}
