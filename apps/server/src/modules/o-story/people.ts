import { content } from '@bml/content';
import { DRESS } from '@bml/content/o-story/index';
import { type CharacterDef, type I18nText, type Pos, type StoryChoice, type Vec, dayFraction, deltaX, distance, hash, reaches, zoneIdAt } from '@bml/shared';
import type { Entity, Player, ServerContext, Zone } from '../../core/api.ts';
import type { Engine } from './engine.ts';

const REACH = 3.5;
/** Tiles per second: nobody hurries any more. */
const PACE = 1.2;
const LOOK_MS = 100;

/** Characters in the flesh: their day, and what they say to whom. */
export function people(ctx: ServerContext, engine: Engine): { spawn(c: CharacterDef, at: Pos): Entity | undefined } {
  const now = (): number => ctx.clock.now();
  const here = new Map<string, { id: number; home: Pos; to?: Vec; next: number }>();

  function spawn(c: CharacterDef, at: Pos): Entity | undefined {
    const { look: [body, skin, hair, hairTint, top, bottom], gear, held } = DRESS[c.key]!;
    const e = ctx.entities.spawn({
      kind: 'npc', def: c.id, pos: at, persistent: false,
      comps: {
        // A first name is the same everywhere; « somebody from here » is not one, and the client says it in its language.
        dir: 64, ...(c.name.fr === c.name.en && { name: c.name.fr }), mood: 'calm', look: { body, skin, hair, hairTint, top, bottom }, held: held ? content.items.need(held).id : 0,
        gear: gear.split(' ').map((w) => (w === '-' ? { item: 0, tint: 0 } : { item: content.items.need(w.split(':')[0]!).id, tint: Number(w.split(':')[1] ?? 0) })),
      },
    });
    // Whoever stands at the place of a story has nowhere else to go.
    if (e && c.routine.length) here.set(c.key, { id: e.id, home: at, next: 0 });
    return e;
  }
  const settle = (zone: Zone): void => {
    for (const { character, at } of ctx.replica('storyHome').values()) {
      const c = content.characters.get(character);
      const known = here.get(character);
      if (c && zoneIdAt(at.x, at.y) === zone.id && !(known && ctx.entities.get(known.id))) spawn(c, at);
    }
  };
  ctx.zones.onLoad(settle);
  ctx.replica('storyHome').onChange((_key, home) => {
    if (home) for (const z of ctx.zones.list()) if (z.id === zoneIdAt(home.at.x, home.at.y)) settle(z);
  });
  ctx.onReset(() => here.clear());

  // ---- Their day -------------------------------------------------------------------------------------------------------
  // Never out of the zone of his home: his walk is not handed from one process to another, and he would be met twice.
  const free = (p: Pos, home: Pos): boolean => zoneIdAt(p.x, p.y) === zoneIdAt(home.x, home.y) && !ctx.tiles.blocked(Math.floor(p.x), Math.floor(p.y), p.level);
  const straight = (a: Pos, b: Vec, home: Pos): boolean => {
    const n = Math.ceil(distance(a, b) * 2);
    for (let i = 1; i <= n; i++) if (!free({ x: a.x + (deltaX(a.x, b.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n, level: a.level }, home)) return false;
    return true;
  };
  function walk(c: CharacterDef, e: Entity, his: NonNullable<ReturnType<typeof here.get>>, dt: number): void {
    const t = now();
    const talking = ctx.entities.near(e.pos, REACH, 'player').length > 0;
    if (talking) return;
    if (!his.to) {
      if (t < his.next) return;
      his.next = t + 20_000;
      const hour = dayFraction(t, e.pos.x) * 24;
      const part = c.routine.find((r) => (r.from < r.to ? hour >= r.from && hour < r.to : hour >= r.from || hour < r.to));
      if (!part) return;
      const [min, max] = part.place.distance;
      const turn = (hash(c.id, Math.floor(t / (20 * 60_000)), part.from) / 2 ** 32) * 2 * Math.PI;
      const goal = { x: his.home.x + Math.cos(turn) * ((min + max) / 2), y: his.home.y + Math.sin(turn) * ((min + max) / 2) };
      if (distance(e.pos, goal) < 2) return;
      // In straight lines from one corner to the next: the point in view that is the nearest to where he goes.
      const steps = [goal, ...Array.from({ length: 12 }, (_, i) => ({ x: e.pos.x + Math.cos((i * Math.PI) / 6) * 5, y: e.pos.y + Math.sin((i * Math.PI) / 6) * 5 }))].filter((p) => straight(e.pos, p, his.home));
      const to = steps.toSorted((a, b) => distance(a, goal) - distance(b, goal))[0];
      if (!to || distance(to, goal) >= distance(e.pos, goal)) return;
      his.to = to;
      his.next = t;
    }
    const left = distance(e.pos, his.to);
    const step = (PACE * dt) / 1000;
    const k = left <= step ? 1 : step / left;
    const to = { x: e.pos.x + deltaX(e.pos.x, his.to.x) * k, y: e.pos.y + (his.to.y - e.pos.y) * k };
    const dir = Math.round((Math.atan2(to.y - e.pos.y, deltaX(e.pos.x, to.x)) / (2 * Math.PI)) * 256) & 255;
    if (!free({ ...to, level: e.pos.level }, his.home) || !ctx.entities.move(e, to)) {
      delete his.to;
      return;
    }
    if (Math.abs((e.comps.dir ?? 0) - dir) > 2) ctx.entities.set(e, { dir });
    if (k === 1) delete his.to;
  }
  ctx.system(120, (_now, dt) => {
    for (const [key, his] of here) {
      const e = ctx.entities.get(his.id);
      const c = content.characters.get(key);
      if (!e || e.ghost || !c) here.delete(key);
      else walk(c, e, his, Math.min(dt, 10 * LOOK_MS));
    }
  });
  ctx.guard('attack', (_who, target) => (target.kind === 'npc' && content.characters.byId(target.def) ? 'story.spared' : undefined));
  ctx.guard('radio.callsign', (_p, callsign) => (content.characters.list.some((c) => plain(c.callsign ?? '') === plain(callsign) || plain(c.key) === plain(callsign)) ? 'radio.callsign.taken' : undefined));

  // ---- What they say ---------------------------------------------------------------------------------------------------------
  const talks = new Map<number, { npc: number; line: string; text: string }>();
  const near = (p: Player, id: number): CharacterDef | undefined => {
    const e = ctx.entities.get(id);
    return e?.kind === 'npc' && reaches(p.pos, e.pos, REACH) && ctx.canPerceive(p, e) ? content.characters.byId(e.def) : undefined;
  };
  const choicesOf = (p: Player, c: CharacterDef, line: string): StoryChoice[] => {
    const at = content.dialogues.need(c.dialogue).lines.find((l) => l.key === line);
    const offers = line !== 'cold' && line !== 'offer' && engine.offers(p, c.key).length ? [{ key: 'offer', text: 'story.offer.yes' }] : [];
    return [...(at?.choices ?? []).filter((x) => engine.allowed(p, x.when)).slice(0, 6), ...offers, { key: 'leave', text: 'story.leave' }];
  };
  const words = (x: StoryChoice): I18nText => {
    const item = x.effects?.flatMap((e) => ('take' in e ? e.take : []))[0];
    return { key: x.text, params: x.text === 'who.give' && item ? [{ key: 'item', value: { t: 'item', v: content.items.need(item.item).id } }, { key: 'qty', value: { t: 'number', v: item.qty } }] : [] };
  };
  function say(p: Player, npc: number, c: CharacterDef, line: string, asks?: string): void {
    const text = asks ?? content.dialogues.need(c.dialogue).lines.find((l) => l.key === line)?.text;
    if (!text) return end(p);
    talks.set(p.id, { npc, line, text });
    ctx.send(p.id, 'dialogue.line', { npc, character: c.id, line, text: { key: text, params: [] }, choices: choicesOf(p, c, line).map((x) => ({ key: x.key, text: words(x) })) });
  }
  function end(p: Player): void {
    const talk = talks.get(p.id);
    talks.delete(p.id);
    if (talk) ctx.send(p.id, 'dialogue.end', { npc: talk.npc });
  }
  ctx.intent('dialogue.open', (p, { npc }) => {
    const c = near(p, npc);
    if (!c) return;
    const line = content.dialogues.need(c.dialogue).lines.find((l) => engine.allowed(p, l.when));
    if (!line) return;
    say(p, npc, c, line.key);
    engine.apply(p, [{ remember: 'met', of: c.key }]);
  });
  ctx.intent('dialogue.choose', (p, { npc, line, choice }) => {
    const talk = talks.get(p.id);
    const c = near(p, npc);
    if (!c || talk?.npc !== npc) return end(p);
    if (talk.line !== line) return;
    const x = choicesOf(p, c, line).find((o) => o.key === choice);
    // What he could give a moment ago is no longer in his bag: the same line, with what is left.
    if (!x) return say(p, npc, c, line, talk.text);
    if (x.key === 'leave') return end(p);
    if (x.key === 'offer') {
      const story = engine.offers(p, c.key)[0];
      if (!story) return say(p, npc, c, 'again');
      engine.hear(p, story);
      say(p, npc, c, 'offer', `story.${story.key}.said`);
      return;
    }
    if (!engine.pay(p, x.effects ?? [])) return say(p, npc, c, line, talk.text);
    engine.apply(p, x.effects ?? []);
    if (x.next) say(p, npc, c, x.next);
    else end(p);
  });
  ctx.intent('dialogue.close', (p) => void talks.delete(p.id));
  for (const gone of ['player.left', 'player.departed'] as const) ctx.events.on(gone, ({ player }) => void talks.delete(player));
  return { spawn };
}
const plain = (s: string): string => s.normalize('NFD').replaceAll(/[^\p{L}\d]/gu, '').toLowerCase();
