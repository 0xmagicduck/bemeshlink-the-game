import { content } from '@bml/content';
import { FLAG, type ItemStack, type Pos, type Vec, chunkIdAt, CHUNK_TILES, dayFraction, daylight, deltaX, distance, hash, seasonAt } from '@bml/shared';
import { effect } from '@preact/signals';
import type { ClientContext, ClientEntity } from '../../core/api.ts';
import type { CueParams, SoundEngine, Situation } from '../../core/sound.ts';
import { inHand } from '../d-radio/hand.ts';
import { heard } from '../d-radio/heard.ts';
import { type Around, bedsOf, humOf, livesOf, motorOf, placeOf, workOf } from './around.ts';
import { resolve } from './cues.ts';
import type { Engine } from './engine.ts';

const CONTACT = 'bml.contact';
/** Tiles around the player where one looks for water, fires and machines. */
const ROUND = 10;
/** Of one kind, at most: a street of lanterns is one sound. */
const SAME = 2;
/** A sound given by a lot for what just happened takes the place of the one found here: within so many ms, and tiles. */
const YIELD_MS = 90;
/** What a hand does is given by its lot at the press, and found here when the server has answered. */
const PRESSED_MS = 600;
const PRESSED = /^(door|chest|craft)\.|^inv\.(move|use|equip)$/;
const YIELD_TILES = 2;
/** The blows of a body. A lot that has given one gives them all: nothing is found here any more, for him or for the others. */
const BLOWS = new Set(['gather.hit', 'combat.swing', 'combat.shoot']);
/** The tool is in the air until then. Time enough, too, for a lot that waits for the contact. */
const CONTACT_MS = 180;
/** Seconds the receiver stays open after a hand has touched it. */
const OPEN_MS = 9000;
const quality = (snr: number): number => Math.min(Math.max((snr + 10) / 40, 0), 1);

/** What is used of the engine, which does not exist before the first touch. */
export type Ear = Pick<Engine, 'cue' | 'sustain' | 'volumes' | 'situation' | 'once' | 'listen' | 'place' | 'tick'>;

/** Before the first touch there is no engine: what lasts waits for it, all the rest is said to nobody. */
export function untilTouched(): { ear: Ear; touched(engine: Ear): void } {
  let engine: Ear | undefined;
  const early = new Map<string, Parameters<Ear['sustain']>>();
  return {
    ear: {
      cue: (key, params) => engine?.cue(key, params),
      sustain(...asked) {
        const [key, id, params] = asked;
        if (engine) engine.sustain(...asked);
        else if (params) early.set(`${key}#${id}`, asked);
        else early.delete(`${key}#${id}`);
      },
      volumes: (v) => engine?.volumes(v),
      situation: (s) => engine?.situation(s),
      once: (piece, mood) => engine?.once(piece, mood),
      listen: (at) => engine?.listen(at),
      place: (place) => engine?.place(place),
      tick: () => engine?.tick(),
    },
    touched(next) {
      engine = next;
      for (const asked of early.values()) next.sustain(...asked);
      early.clear();
    },
  };
}

/**
 * What nobody has to say: the country, the machines, the creatures, the air of the radio, and what the server tells. Each
 * lot remains free to say it better with a cue of its own at the same moment: this one then keeps quiet.
 */
export function listen(ctx: ClientContext, engine: Ear): SoundEngine {
  /** Hooves that their own lot gives are not given twice. */
  let hooves = true;
  /** What the lots have just said by themselves. */
  const given = new Set<string>();
  let spoke: { key: string; known: boolean; at: Vec | undefined; when: number }[] = [];
  const area = (key: string): string => key.slice(0, key.indexOf('.'));
  /** The same thing, at the same place. A name that nobody has made stands for all its family. */
  const spoken = (key: string, at: Vec | undefined): boolean =>
    spoke.some((s) => performance.now() - s.when <= (s.known && PRESSED.test(key) ? PRESSED_MS : YIELD_MS) && (s.key === key || (!s.known && area(s.key) === area(key))) && (!s.at || !at || distance(s.at, at) <= YIELD_TILES));
  const say = {
    cue(key: string, params: CueParams = {}, wait = 0): void {
      // The lots that come after this one in the same message must have had their say.
      setTimeout(() => spoken(resolve(key).key, params.at) || engine.cue(key, params), wait);
    },
    /** `as`: the blow by which a lot gives it. */
    blow(key: string, params: CueParams & { at: Vec }, as = key, wait = 0): void {
      setTimeout(() => given.has(whose(as, params.at)) || spoken(as, params.at) || say.cue(key, params), wait);
    },
  };
  const entity = (id: number): ClientEntity | undefined => ctx.state.entities.get(id);
  const me = (): ClientEntity | undefined => entity(ctx.state.me.peek()?.id ?? -1);
  const here = (): Vec => me()?.shown ?? { x: 0, y: 0 };
  const whose = (key: string, at: Vec): string => `${key} ${distance(here(), at) <= YIELD_TILES ? 'his' : 'theirs'}`;
  const level = (): number => me()?.comps.pos?.level ?? 0;
  const itemKey = (id: number | undefined): string => content.items.byId(id ?? 0)?.key ?? '';
  const creature = (e: ClientEntity): string => (content.mobs.byId(e.def) ?? content.bosses.byId(e.def) ?? content.animals.byId(e.def))?.key ?? '';
  /** A lot may name the blow, or nothing: the throat is that of the beast that stands there. */
  const throated = (params: CueParams): CueParams => {
    const named = String(params.variant ?? '');
    if (!params.at || content.mobs.get(named) || content.bosses.get(named) || content.animals.get(named)) return params;
    const beast = [...ctx.state.entities.values()].filter((e) => creature(e) && distance(e.shown, params.at!) < 6).toSorted((a, b) => distance(a.shown, params.at!) - distance(b.shown, params.at!))[0];
    return beast ? { ...params, variant: creature(beast) } : params;
  };
  const boss = (e: ClientEntity): boolean => e.kind === 'mob' && !!content.bosses.byId(e.def);

  // ---- The ears
  let chest = 0;
  setInterval(() => {
    engine.listen(here());
    engine.tick();
  }, 100);

  // ---- The country
  const around = (): Around => {
    const at = here();
    const now = ctx.state.now();
    const [light, hour] = [daylight(now, at.x), dayFraction(now, at.x)];
    const ground = ctx.state.tile(Math.floor(at.x), Math.floor(at.y))?.ground ?? 0;
    return {
      biome: ctx.sound.situation.peek().biome as Around['biome'],
      time: light === 1 ? 'day' : light === 0 ? 'night' : hour < 0.5 ? 'dawn' : 'dusk',
      season: seasonAt(now, at.y),
      weather: ctx.state.weather.peek() ?? { kind: 'clear', intensity: 0, wind: 4, celsius: 12 },
      below: level() < 0,
      indoors: content.grounds.byId(ground)?.cover === true,
    };
  };
  const on = new Map<string, number>();
  /** Starts, follows and stops a group of lasting sounds: what is no longer in the list ends. */
  const keep = (group: string, wanted: Map<string, { key: string; params: CueParams }>): void => {
    for (const [slot] of on) if (slot.startsWith(group) && !wanted.has(slot)) {
      engine.sustain(slot.slice(group.length, slot.lastIndexOf('/')), slot, undefined);
      on.delete(slot);
    }
    for (const [slot, { key, params }] of wanted) {
      on.set(slot, 1);
      engine.sustain(key, slot, params);
    }
  };
  const lasting = (group: string, list: readonly { key: string; id: string | number; params: CueParams }[]): void => keep(`${group}:`, new Map(list.map((l) => [`${group}:${l.key}/${l.id}`, l])));

  const moved = new Map<number, { at: Vec; when: number; pace: number; hoof: number }>();
  setInterval(() => {
    if (!ctx.state.playing.peek()) {
      lifts.clear();
      for (const group of ['air', 'near', 'road', 'radio', 'gas', 'lift']) lasting(group, []);
      return;
    }
    const now = around();
    engine.place(placeOf(now));
    lasting('air', Object.entries(bedsOf(now)).map(([key, intensity]) => ({ key, id: 0, params: { intensity } })));
    for (const [cue, chance] of livesOf(now)) {
      if (Math.random() > chance) continue;
      const [turn, far] = [Math.random() * 2 * Math.PI, now.indoors ? 2 + Math.random() * 3 : 7 + Math.random() * 15];
      engine.cue(cue, { at: { x: here().x + Math.cos(turn) * far, y: here().y + Math.sin(turn) * far } });
    }
    near(now);
    hoists();
  }, 1000);

  /** Water, fires and machines within reach of the ear. */
  const near = (now: Around): void => {
    const at = here();
    const found: { key: string; at: Vec; intensity: number }[] = [];
    let water = { far: ROUND + 1, count: 0, at };
    for (let y = -ROUND; y <= ROUND; y++) for (let x = -ROUND; x <= ROUND; x++) {
      const tile = ctx.state.tile(Math.floor(at.x) + x, Math.floor(at.y) + y);
      if (!tile) continue;
      const far = Math.hypot(x, y);
      if (content.grounds.byId(tile.ground)?.water === 'fresh') water = { far: Math.min(far, water.far), count: water.count + 1, at: far < water.far ? { x: at.x + x, y: at.y + y } : water.at };
      const object = tile.object && content.objects.byId(tile.object)?.key;
      if (object === 'wind-turbine') found.push({ key: 'machine.turbine', at: { x: at.x + x, y: at.y + y }, intensity: Math.min(now.weather.wind / 14, 1) });
    }
    if (water.count) found.push({ key: 'air.stream', at: water.at, intensity: Math.min(0.35 + water.count / 60, 1) });
    for (const e of ctx.state.entities.values()) {
      if (e.kind !== 'structure' || distance(at, e.shown) > 26) continue;
      const key = content.structures.byId(e.def)?.key ?? '';
      if (e.comps.work) found.push({ key: workOf(key), at: e.shown, intensity: 1 });
      const hum = e.comps.power?.on === false || e.comps.stage === 0 ? undefined : humOf(key);
      // A motor is not said to run until the server says so; a fire that one sees is lit.
      if (hum && (e.comps.power || /fire|stove|turbine|wheel/.test(hum))) found.push({ key: hum, at: e.shown, intensity: hum === 'machine.turbine' ? Math.min(now.weather.wind / 14, 1) : 1 });
    }
    const list = Object.values(Object.groupBy(found, (f) => f.key)).flatMap((same) => same!.toSorted((a, b) => distance(at, a.at) - distance(at, b.at)).slice(0, SAME).map((f, id) => ({ key: f.key, id, params: { at: f.at, intensity: f.intensity } })));
    lasting('near', list);
  };

  /** When each lift on its way arrives. */
  const lifts = new Map<number, number>();
  /** Nobody tells the end to who has walked away: out of sight, or arrived, it stops. */
  const hoists = (): void => {
    for (const [id, arrives] of lifts) if (!entity(id) || arrives < ctx.state.now()) lifts.delete(id);
    lasting('lift', [...lifts.keys()].map((id) => ({ key: 'mine.lift', id, params: { at: entity(id)!.shown } })));
  };

  /** Carriers that move, and the feet of animals. */
  setInterval(() => {
    const when = performance.now();
    const rolling: { key: string; id: number; params: CueParams }[] = [];
    for (const e of ctx.state.entities.values()) {
      if (e.kind !== 'vehicle' && e.kind !== 'animal') continue;
      const last = moved.get(e.id);
      const way = last ? distance(last.at, e.shown) : 0;
      const pace = last ? last.pace * 0.6 + (Math.min(way / Math.max((when - last.when) / 1000, 0.05), 20)) * 0.4 : 0;
      let hoof = (last?.hoof ?? 0) + way;
      if (e.kind === 'animal' && hoof > 1.1) {
        if (hooves && /horse|donkey|mule|cow|ox|deer|sheep|goat|pig/.test(creature(e))) engine.cue('step.hoof', { at: e.shown });
        hoof = 0;
      }
      moved.set(e.id, { at: { x: e.shown.x, y: e.shown.y }, when, pace, hoof });
      const key = content.vehicles.byId(e.def)?.key;
      if (key && (pace > 0.4 || (motorOf(key) === 'machine.engine-car' && e.comps.carrier?.riders[0]))) rolling.push({ key: motorOf(key), id: e.id, params: { at: e.shown, intensity: Math.min(pace / 12, 1) } });
    }
    for (const id of moved.keys()) if (!entity(id)) moved.delete(id);
    lasting('road', rolling.slice(0, 4));
  }, 200);

  // ---- Bodies: what each one does, once
  const seen = new Map<number, { act: number | undefined; mood: string | undefined; hp: number | undefined; open: boolean | undefined; call: number }>();
  const ACTS: Partial<Record<string, (e: ClientEntity) => void>> = {
    swing: (e) => say.blow('combat.swing', { at: e.shown, variant: itemKey(e.comps.held) }),
    shoot: (e) => say.blow('combat.shoot', { at: e.shown, variant: itemKey(e.comps.held) }),
    reload: (e) => say.cue('combat.reload', { at: e.shown }),
    hurt: (e) => (e.kind === 'player' ? say.cue('combat.hurt', { at: e.shown }) : say.cue('mob.cry', { at: e.shown, variant: creature(e) })),
    gather: (e) => {
      const turn = ((e.comps.act?.dir ?? 0) / 128) * Math.PI;
      const tile = ctx.state.tile(Math.floor(e.shown.x + Math.cos(turn)), Math.floor(e.shown.y + Math.sin(turn)));
      say.blow('gather.hit', { at: e.shown, variant: itemKey(e.comps.held), material: content.objects.byId(tile?.object ?? 0)?.key ?? 'plant', intensity: 0.6 }, 'gather.hit', CONTACT_MS);
    },
    craft: (e) => say.blow('craft.start', { at: e.shown }, 'gather.hit', CONTACT_MS),
    use: (e) => say.cue('inv.use', { at: e.shown }),
    eat: (e) => (e === me() && drinks ? say.cue('body.drink', { at: e.shown }) : say.cue('body.eat', { at: e.shown })),
    build: (e) => say.blow('build.repair', { at: e.shown }, 'gather.hit', CONTACT_MS),
    roar: (e) => say.cue('mob.threat', { at: e.shown, variant: creature(e) }),
    charge: (e) => say.cue('mob.threat', { at: e.shown, variant: creature(e) }),
    transmit: (e) => say.cue('radio.squelch', { at: e.shown }),
  };
  /** What his hand has just taken to his mouth is to be drunk. */
  let drinks = false;
  let stood: Pos | undefined;
  let arrived = 0;
  const lying = new Set<number>();
  /** What appears at the feet of somebody was put down; what one comes upon was there. */
  const dropped = (): void => {
    const at = me()?.shown;
    if (!at || !stood || at.level !== stood.level || distance(at, stood) > 2) arrived = performance.now();
    stood = at && { ...at };
    for (const e of ctx.state.entities.values()) {
      if (e.kind !== 'item' || lying.has(e.id)) continue;
      lying.add(e.id);
      // A second for the place to come in, after a stair, a border or a long fall.
      if (at && performance.now() - arrived > 1000 && distance(at, e.shown) < 4) say.cue('inv.drop', { at: e.shown, material: itemKey(e.def) });
    }
    for (const id of lying) if (!entity(id)) lying.delete(id);
  };
  const ANGRY = new Set(['chasing', 'attacking', 'winding', 'enraged']);
  effect(() => {
    void ctx.state.revision.value;
    dropped();
    const now = performance.now();
    for (const e of ctx.state.entities.values()) {
      if (e.kind === 'item' || e.kind === 'projectile') continue;
      const { act, mood, hp, open } = e.comps;
      const before = seen.get(e.id);
      seen.set(e.id, { act: act?.seq, mood, hp: hp?.now, open, call: before?.call ?? now + 4000 + Math.random() * 20_000 });
      // What was already so when it came into view makes no noise.
      if (!before) continue;
      if (act && act.seq !== before.act) ACTS[act.kind]?.(e);
      if (mood && mood !== before.mood && ANGRY.has(mood) && !ANGRY.has(before.mood ?? '')) say.cue('mob.threat', { at: e.shown, variant: creature(e) });
      if (open !== undefined && before.open !== undefined && open !== before.open) {
        const def = content.structures.byId(e.def);
        if (def?.category === 'trap') {
          if (!open) say.cue('trap.snap', { at: e.shown });
        } else if (def?.category === 'storage') say.cue('chest.open', { at: e.shown });
        else if (open) say.cue('door.open', { at: e.shown, material: def?.key ?? 'wood' });
        else say.cue('door.close', { at: e.shown, material: def?.key ?? 'wood' });
      }
    }
    for (const id of seen.keys()) if (!entity(id)) seen.delete(id);
  });
  /** Creatures speak now and then, rarely two together. */
  setInterval(() => {
    const now = performance.now();
    for (const [id, s] of seen) {
      const e = entity(id);
      if (s.call > now || !e || (e.kind !== 'mob' && e.kind !== 'animal')) continue;
      s.call = now + (e.kind === 'animal' ? 30_000 : 14_000) + Math.random() * 30_000;
      if (e.comps.mood !== 'sleeping' && !((e.comps.flags ?? 0) & FLAG.dead)) engine.cue('mob.call', { at: e.shown, variant: creature(e) });
      break;
    }
    // His own heart, when little is left; then it lets him be.
    const hp = me()?.comps.hp;
    const weak = !!hp && hp.now > 0 && hp.now < hp.max * 0.25;
    chest = weak ? chest + 1 : 0;
    if (weak && chest < 30) engine.cue('body.heart', {});
  }, 1100);

  ctx.on('tiles', ({ chunk, changes }) => {
    for (const { at, object } of changes) {
      const def = content.objects.byId(object);
      if (!def?.toggles) continue;
      const me = here();
      // The chunk is one of those around: its place is found from where he stands.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const [x, y] = [me.x + dx * CHUNK_TILES, me.y + dy * CHUNK_TILES];
        if (chunkIdAt(x, y, level()) !== chunk) continue;
        const place = { x: Math.floor(x / CHUNK_TILES) * CHUNK_TILES + (at % CHUNK_TILES) + 0.5, y: Math.floor(y / CHUNK_TILES) * CHUNK_TILES + Math.floor(at / CHUNK_TILES) + 0.5 };
        if (def.solid) say.cue('door.close', { at: place, material: 'wood' });
        else say.cue('door.open', { at: place, material: 'wood' });
      }
    }
  });
  // An effect that is not the name of a sound is for its lot, which draws it and gives it one.
  ctx.on('effect', (m) => resolve(m.key).known && say.cue(m.key, { at: m.pos, intensity: m.power / 255 }));
  ctx.on('combat.hit', (m) => {
    const e = entity(m.target);
    if (!e) return;
    const material = e.kind === 'structure' ? (content.structures.byId(e.def)?.key ?? 'wood') : e.kind === 'vehicle' ? 'metal' : (content.mobs.byId(e.def) ?? content.bosses.byId(e.def))?.faction === 'machine' ? 'metal' : 'flesh';
    say.cue('combat.hit', { at: e.shown, material, intensity: Math.min(0.35 + m.amount / 80, 1) });
    if (m.lethal) say.cue('combat.kill', { at: e.shown });
  });

  // ---- Hands and sheets
  const held = new Map<number, (ItemStack | undefined)[]>();
  ctx.on('inv.container', ({ container }) => void held.set(container.id, [...container.slots]));
  ctx.on('inv.close', ({ container }) => void held.delete(container));
  ctx.on('inv.slots', ({ container, slots }) => {
    const bag = ctx.state.containers.peek().get(container);
    const had = held.get(container) ?? [];
    held.set(container, had);
    const changed = slots.filter(({ slot, stack }) => had[slot]?.item !== stack?.item || had[slot]?.qty !== stack?.qty);
    const more = changed.find(({ slot, stack }) => stack && (had[slot]?.item !== stack.item || had[slot].qty < stack.qty))?.stack;
    const thing = more ?? changed.find((s) => s.stack)?.stack;
    for (const { slot, stack } of slots) had[slot] = stack;
    // A tool that wears is not a tool that moves.
    if (!changed.length) return;
    if (!bag || (bag.entity !== undefined && bag.entity !== ctx.state.me.peek()?.id)) return;
    if (bag.kind === 'gear') say.cue('inv.equip', { material: itemKey(thing?.item) });
    else if (ctx.ui.opened.peek()) say.cue('inv.move', { material: itemKey(thing?.item) });
    else if (more) say.cue('inv.pick', { material: itemKey(more.item) });
  });
  const done = new Map<number, number>();
  ctx.on('craft.state', (m) => {
    const id = m.station ?? 0;
    const ready = m.done.reduce((n, s) => n + s.qty, 0);
    if (done.has(id) && ready > done.get(id)!) say.cue('craft.done', { ...(entity(id) && { at: entity(id)!.shown }) });
    done.set(id, ready);
  });
  ctx.on('trade.end', (m) => m.done && say.cue('trade.done'));
  ctx.on('notebook.entry', () => say.cue('ui.mark'));
  let letters: Set<number> | undefined;
  ctx.on('letter.list', (m) => {
    // The first list tells what came while he was away.
    if (letters && m.letters.some((l) => !l.mine && l.outcome === 'arrived' && !letters!.has(l.id))) say.cue('life.letter');
    letters = new Set([...(letters ?? []), ...m.letters.filter((l) => l.outcome === 'arrived').map((l) => l.id)]);
  });
  const marches = new Set<number>();
  // Told again to who comes back: a siren is for the beginning.
  ctx.on('world.event', (m) => {
    if (!marches.has(m.id) && content.events.byId(m.event)?.key.startsWith('march-') && ctx.state.now() - m.startsAt < 60_000) say.cue('world.siren');
    marches.add(m.id);
  });
  const needs = new Map<string, boolean>();
  ctx.on('vitals', (m) => {
    for (const [what, low] of [['hunger', m.hunger < 20], ['thirst', m.thirst < 20], ['cold', m.warmth < 20]] as const) {
      if (low && needs.get(what) === false) say.cue('body.need', { variant: what });
      needs.set(what, low);
    }
  });
  ctx.on('toast', ({ level: l }) => {
    if (l === 'success') say.cue('ui.success');
    else if (l === 'warning') say.cue('ui.warning');
    else if (l === 'error') say.cue('ui.error');
    else say.cue('ui.info');
  });
  ctx.on('error', () => say.cue('ui.error'));
  let sheet = ctx.ui.opened.peek();
  let folded = 0;
  effect(() => {
    const next = ctx.ui.opened.value;
    if (next === sheet) return;
    if (next) engine.cue('ui.open', {});
    else engine.cue('ui.close', {});
    folded = performance.now();
    sheet = next;
  });
  addEventListener('click', (e) => {
    const control = e.target instanceof Element && e.target.closest('button, summary, select, [role="tab"], input[type="checkbox"]');
    // A sheet that unfolds, and the main action, have their own sound.
    if (control && !control.matches('.main-action') && performance.now() - folded > 60) say.cue('ui.press');
  });

  // ---- Under the ground
  const SIGNS = { dust: 'mine.dust', creak: 'mine.creak', cracks: 'mine.cracks' } as const;
  ctx.on('mine.warning', (m) => say.cue(SIGNS[m.sign], { at: m.pos }));
  ctx.on('mine.collapse', (m) => say.cue('mine.collapse', { at: m.pos, intensity: Math.min(m.radius / 6, 1) }));
  ctx.on('mine.air', (m) => lasting('gas', m.gas > 15 ? [{ key: 'mine.gas', id: 0, params: { intensity: Math.min(m.gas / 60, 1) } }] : []));
  ctx.on('lift.state', (m) => {
    if (m.to === undefined) lifts.delete(m.entity);
    else lifts.set(m.entity, m.arrivesAt);
    hoists();
  });

  // ---- The air
  type Node = { id: number; band: string; freq: number; on: boolean; txPower: number };
  let nodes: readonly Node[] = [];
  let touched = -OPEN_MS;
  let storm = { level: 0, until: 0 };
  let open = false;
  let locked = false;
  const air = new Map<number, { snr: number | undefined; jammed: boolean }>();
  const words = (text: Parameters<typeof heard>[0], id: number, snr: number): string => {
    const marks = heard(text, ctx.text, id, snr).flatMap((p) => (p.t === 'said' ? p.v.split(/\s+/).filter(Boolean).map(() => '1') : Array<string>(p.words).fill('0')));
    // A long speech is heard in short: one word in so many, with its share of holes.
    const step = Math.max(marks.length / 13, 1);
    return Array.from({ length: Math.min(marks.length, 13) }, (_, i) => marks[Math.floor(i * step)]!).join('');
  };
  /** Somebody speaks in this set. In another than the one in hand, his voice comes alone: the breath would be that of the wrong one. */
  const opens = (by: Node | undefined): void => void (by && by === inHand(nodes) && (touched = performance.now()));
  const who = (name: string): number => hash(...[...name].map((c) => c.charCodeAt(0))) % 9973;
  ctx.on('radio.nodes', (m) => {
    const hand = inHand(m.nodes);
    for (const n of m.nodes) {
      const before = nodes.find((b) => b.id === n.id);
      if (n === hand && before && (before.freq !== n.freq || before.on !== n.on)) touched = performance.now();
      if (before && before.on !== n.on) engine.cue('radio.squelch', { variant: n.on ? 'open' : 'close' });
    }
    nodes = m.nodes;
  });
  ctx.on('radio.signal', (m) => void air.set(m.node, { snr: m.signal?.snr, jammed: m.jammed }));
  ctx.on('radio.weather', (m) => (storm = { level: m.storm / 255, until: m.until }));
  ctx.on('radio.heard', (m) => {
    const signal = quality(m.signal.snr);
    if (m.kind === 'packet' || m.kind === 'advert') engine.cue('radio.packet', { signal });
    else if (m.kind === 'jam') engine.cue('radio.jammed', { signal });
    else if (m.text) {
      opens(nodes.filter((n) => n.on && n.band === m.band).toSorted((a, b) => Math.abs(a.freq - m.freq) - Math.abs(b.freq - m.freq))[0]);
      const said = words(m.text, m.id, m.signal.snr);
      // A station gives its sign first, in morse; then it speaks. The chime of the message has passed.
      if (m.kind === 'beacon') engine.cue('radio.ident', { signal, variant: 'DE' });
      setTimeout(() => engine.cue('radio.voice', { signal, variant: `${who(String(m.freq))}:${said}` }), m.kind === 'beacon' ? 900 : 350);
    }
  });
  ctx.on('radio.message', (m) => {
    const signal = quality(m.signal.snr);
    if (nodes.find((n) => n.id === m.node)?.band === 'lora') return engine.cue('radio.packet', { signal });
    opens(nodes.find((n) => n.id === m.node));
    const said = words(m.text, m.id, m.signal.snr);
    setTimeout(() => engine.cue('radio.voice', { signal, variant: `${who(m.from)}:${said}` }), 350);
  });
  addEventListener('pointerdown', (e) => e.target instanceof Element && e.target.closest('.dial canvas') && (touched = performance.now()));
  addEventListener('keydown', (e) => e.target instanceof Element && e.target.closest('.dial canvas') && (touched = performance.now()));
  setInterval(() => {
    const hand = inHand(nodes);
    const set = hand?.on && hand.band !== 'lora' ? hand : undefined;
    const now = set && air.get(set.id);
    // A receiver is silent until somebody speaks or turns the dial: nobody could live with its breath.
    const listening = !!set && ctx.state.playing.peek() && (ctx.ui.opened.peek() === 'radio' || performance.now() - touched < OPEN_MS);
    if (listening !== open) engine.cue('radio.squelch', { variant: listening ? 'open' : 'close' });
    open = listening;
    if (!set || !listening) return lasting('radio', []);
    const signal = now?.snr === undefined ? 0 : quality(now.snr);
    const clear = signal >= 0.55;
    if (clear && !locked) engine.cue('radio.lock', {});
    locked = clear;
    const bottom = content.items.list.some((i) => i.radio?.band === set.band && Math.abs(set.freq - i.radio.freq[0]) < 10);
    const stormy = storm.until > ctx.state.now() ? storm.level : 0;
    if (stormy > 0.25 && Math.random() < 0.02) engine.cue('radio.whistler', {});
    lasting('radio', [
      { key: 'radio.hiss', id: 0, params: { signal, intensity: set.band === 'crystal' ? 0.35 : 0.8 } },
      ...(set.band === 'hf' ? [{ key: 'radio.fading', id: 0, params: { signal, intensity: 0.8 } }] : []),
      ...(stormy > 0.1 ? [{ key: 'radio.storm', id: 0, params: { intensity: stormy } }] : []),
      ...(now?.jammed ? [{ key: 'radio.jam', id: 0, params: { intensity: 1 } }] : []),
      ...(bottom && signal > 0.9 ? [{ key: 'radio.carrier', id: 0, params: { signal } }] : []),
    ]);
  }, 200);

  // ---- The music: what the lots describe, and what can be seen without them
  const homes = new Map<number, number>();
  ctx.on('claim.info', (m) => void (m.mine ? homes.set(m.entity, m.radius) : homes.delete(m.entity)));
  // Nobody tells that a base was razed: one sees that it is no longer there.
  const home = (): boolean => [...homes].some(([id, radius]) => entity(id) && distance(here(), entity(id)!.shown) <= radius);
  const scene = (shared: Situation): Situation & { title: boolean } => {
    const flags = me()?.comps.flags ?? 0;
    let [danger, fought] = [shared.danger, shared.boss];
    for (const e of ctx.state.entities.values()) {
      if (e.kind !== 'mob' || !ANGRY.has(e.comps.mood ?? '')) continue;
      const far = distance(here(), e.shown);
      danger = Math.max(danger, 1 - far / 24);
      if (boss(e) && far < 30) fought ??= creature(e);
    }
    const base = shared.base || home();
    return { ...shared, danger, base, boss: fought, combat: shared.combat || !!(flags & FLAG.inCombat), dead: shared.dead || !!(flags & FLAG.dead), title: !ctx.state.playing.peek() };
  };
  setInterval(() => engine.situation(scene(ctx.sound.situation.peek())), 400);
  let player = 0;
  ctx.on('welcome', (m) => {
    if (m.player === player) return;
    player = m.player;
    // Another life on the same page: nothing of the one before.
    for (const known of [homes, held, done, needs, air]) known.clear();
    nodes = [];
    letters = undefined;
  });
  ctx.on('radio.card', () => {
    const key = `${CONTACT}.${player}`;
    const first = localStorage.getItem(key) === null;
    localStorage.setItem(key, '1');
    engine.once('contact', { first });
  });
  const linked = new Map<number, boolean>();
  ctx.on('city.list', ({ cities }) => {
    for (const c of cities) {
      if (linked.get(c.id) === false && c.connected) engine.once('city');
      linked.set(c.id, c.connected);
    }
  });

  return {
    cue(name, params) {
      // A door that is open is being closed.
      const key = name === 'door.move' && params.at && [...ctx.state.entities.values()].some((e) => e.comps.open && distance(e.shown, params.at!) < 0.5) ? 'door.close' : name;
      const { key: sound, known } = resolve(key);
      const eaten = name === 'item.use' && content.items.get(String(params.material))?.consume;
      if (eaten) drinks = (eaten.thirst ?? 0) > (eaten.hunger ?? 0);
      const when = performance.now();
      spoke = [...spoke.filter((s) => when - s.when <= PRESSED_MS), { key: sound, known, at: params.at, when }];
      if (sound === 'step.hoof') hooves = false;
      if (BLOWS.has(name) && params.at) given.add(whose(name, params.at));
      if (key === 'radio.tune') touched = performance.now();
      if (!known && ctx.test.peek()) console.warn(`m-audio: nobody has made "${key}" yet`);
      engine.cue(key, sound.startsWith('mob.') ? throated(params) : params);
    },
    sustain: (key, id, params) => engine.sustain(key, id, params),
    volumes: (volumes) => engine.volumes(volumes),
    situation: (situation) => engine.situation(scene(situation)),
  };
}
/** Where a sound comes from, as one sees the screen: none of the eight when it is right here. */
export const sideOf = (from: Vec, at: Vec): number | undefined => {
  const [dx, dy] = [deltaX(from.x, at.x), at.y - from.y];
  return Math.hypot(dx, dy) < 1.5 ? undefined : Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) & 7;
};
