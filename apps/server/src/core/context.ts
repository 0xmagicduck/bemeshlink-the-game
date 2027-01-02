import { content } from '@bml/content';
import { type Effects, FLAG, LOTS, type Lot, type Mail, clampY, doorInView, reaches, serverProtocol, wrapX } from '@bml/shared';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { type Entity, SHARED_INTENTS, type ServerContext, type ServerModule, type Zone } from './api.ts';
import type { Core } from './core.ts';
import { REACH } from './inventory.ts';
import { Ent, type OwnedZone, PlayerEnt } from './world.ts';

function owned(entity: Entity): Ent {
  if (entity.ghost) throw new Error('this entity belongs to another process: use ctx.effect');
  if (entity.frozen && entity.kind !== 'player') throw new Error('this entity is changing process');
  return entity as Ent;
}
const push = <K, V>(map: Map<K, V[]>, key: K, value: V): void => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};
const once = <K, V>(map: Map<K, V>, key: K, value: V, what: string): void => {
  if (map.has(key)) throw new Error(`${what} ${String(key)} already has a handler`);
  map.set(key, value);
};

/** Tiles. */
const VOICE_RANGE = 20;
/** Control and invisible characters can impersonate or break a line: they go before the filters of the modules. */
const clean = (core: Core, text: string): string => core.hooks.text.reduce((t, filter) => filter(t), text.replace(/[\p{Cc}\p{Cf}]/gu, '').trim());

/** The context of one module: the registrations and services of `api.ts`, bound to its lot. */
export function createContext(core: Core, lot: Lot): ServerContext {
  const { world, hooks, bus, services, players, inventory } = core;
  const has = (e: Entity): boolean => world.entities.get(e.id) === e;
  return {
    lot,
    config: { testMode: core.config.testMode, seed: core.config.seed, process: core.config.id, env: core.config.env },
    log: (level, message, fields) => core.log(level, message, { lot, ...fields }),
    rng: core.rng,
    clock: core.clock,
    newId: () => core.ids.next(),

    intent: (name, handler, options) => once(hooks.intents, name, { handler: handler as never, dead: options?.dead ?? false }, 'intent'),
    use: (name, order, handler) => {
      const list = hooks.uses.get(name) ?? [];
      hooks.uses.set(name, [...list, { order, handler: handler as never }].toSorted((a, b) => a.order - b.order));
    },
    session: (name, handler) => once(hooks.sessions, name, handler as never, 'session message'),
    command: (name, options, handler) => once(hooks.commands, name, { ...options, handler }, 'command'),
    route: (method, path, handler) => {
      if (!path.startsWith(`/api/${lot}/`)) throw new Error(`routes of this lot start with /api/${lot}/`);
      once(core.http.routes, `${method} ${path}`, handler, 'route');
    },

    system: (order, run) => void hooks.systems.push({ order, run, name: `${lot} system` }),
    entities: {
      get: (id) => world.entities.get(id),
      near: (pos, radius, kind) => world.near(pos, radius, kind),
      *owned(kind) {
        for (const e of kind === 'player' ? world.players.values() : world.entities.values()) if (!e.ghost && (!e.frozen || e.kind === 'player') && (!kind || e.kind === kind)) yield e;
      },
      spawn: (what) => core.spawn(what, lot, what.data),
      remove: (entity) => {
        const e = owned(entity);
        if (e.kind === 'player') throw new Error('a player is not removed: see players.evict');
        if (has(e)) world.remove(e);
      },
      move: (entity, to) => {
        const e = owned(entity);
        if (e.frozen || !has(e)) return false;
        const t = { x: wrapX(to.x), y: clampY(to.y), level: e.pos.level };
        if (!world.zones.has(core.zoneAt(t))) return players.cross(e, t);
        for (const m of core.riding.group(e)) world.place(m, t);
        return true;
      },
      changeLevel: (entity, level) => players.changeLevel(owned(entity), level),
      speed: (entity, reason, factor) => {
        if (!Number.isFinite(factor) || factor < 0) throw new Error(`${factor} is not a speed factor`);
        const { speeds } = owned(entity);
        if (factor === 1) speeds.delete(`${lot}:${reason}`);
        else speeds.set(`${lot}:${reason}`, factor);
      },
      set: (entity, comps) => {
        if (comps.pos) throw new Error('positions change with entities.move');
        world.set(owned(entity), comps);
      },
      flag: (entity, flag, on) => {
        const before = entity.comps.flags ?? 0;
        const after = on ? before | FLAG[flag] : before & ~FLAG[flag];
        if (after !== before) world.set(owned(entity), { flags: after });
      },
      structureAt: (x, y, level) => world.structureAt(x, y, level),
      structuresAt: (x, y, level) => world.structuresAt(x, y, level),
    },
    canPerceive: (observer, target) => world.canPerceive(observer as Ent, target as Ent),
    roomOf: (at) => world.roomOf(at),
    riding: {
      mount: (player, carrier) => core.riding.mount(owned(player) as PlayerEnt, carrier as Ent),
      dismount: (player) => core.riding.dismount(owned(player)),
      hitch: (player, carrier, cart) => core.riding.hitch(owned(player) as PlayerEnt, carrier as Ent, cart as Ent | undefined),
      carrier: (player) => core.riding.carrierOf(player as PlayerEnt),
    },
    data: (entity, init) => (owned(entity).data[lot] ??= init()) as never,
    touch: (target) => {
      if (target instanceof Ent) world.save(owned(target));
      else (target as OwnedZone).dataDirty = true;
    },
    tiles: {
      get: (x, y, level) => world.tile(x, y, level),
      set: (change) => world.setTile(change),
      restore: (x, y, level) => world.restoreTile(x, y, level),
      blocked: world.blocked,
      sight: (from, to) => world.sight(from, to),
    },
    terrain: { provide: (source) => void (core.terrainSource = source), refine: (shape) => void hooks.terrain.push(shape), read: (zone, level) => core.readTerrain(zone, level) },
    zones: {
      preload: (read) => void hooks.zonePreload.push(read),
      onLoad: (hook) => void hooks.zoneLoad.push(hook),
      onLevel: (hook) => void hooks.level.push(hook),
      onUnload: (hook) => void hooks.zoneUnload.push(hook),
      list: () => world.zones.values(),
      level: (zone, level) => core.zones.level(zone, level),
      data: (zone: Zone, init) => ((zone as OwnedZone).data[lot] ??= init()) as never,
      *entities(zone) {
        for (const e of world.entities.values()) if (!e.ghost && e.zone === zone.id) yield e;
      },
    },
    weather: { at: (pos) => core.weatherNow(pos), adjust: (change) => void hooks.weather.push(change) },
    effect: (target, name, payload) => players.effect(target, name, payload),
    onEffect: <K extends keyof Effects>(name: K, handler: (target: Entity, payload: Effects[K]) => void) => push(hooks.effects, name, handler as never),
    guard: (name, check) => push(hooks.guards, name, check as never),
    allowed: (name, ...args) => core.allowed(name, ...args),
    answer(name, reply) {
      if (hooks.answers.has(name)) throw new Error(`two lots answer ${name}`);
      hooks.answers.set(name, reply as never);
    },
    ask: (name, about) => hooks.answers.get(name)?.(about as never) as never,
    cleanText: (text) => clean(core, text),
    onText: (filter) => void hooks.text.push(filter),

    players: {
      get: (id) => world.players.get(id),
      list: () => world.players.values(),
      teleport: (player, to) => players.teleport(owned(player) as PlayerEnt, to),
      rename: (player, name) => {
        const p = owned(player) as PlayerEnt;
        p.name = name;
        world.set(p, { name });
      },
      evict: (id) => players.evict(id),
      kick: (account, reason) => bus.broadcast('session.kick', { account, reason }),
    },
    send: (player, name, data) => core.send(player, name, data),
    sendNear: (pos, radius, name, data) => {
      for (const e of world.near(pos, radius, 'player')) if (world.canPerceive(e, pos)) core.send(e.id, name, data);
    },
    sendAll: (name, data) => bus.broadcast('gate.all', serverProtocol.encode(name, data)),
    toast: (player, level, key, params) => core.toast(player, level, key, params),

    inventory: inventory.api,
    events: { on: (name, handler, last) => push(last ? hooks.lastEvents : hooks.events, name, handler as never), emit: (name, data) => core.emit(name, data) },
    bus: {
      on: (name, handler) => bus.on(`lot:${name}`, handler as never),
      send: (to, name, data) => {
        if (to === 'all') return bus.broadcast(`lot:${name}`, data);
        const target = 'process' in to ? to.process : hostOf(core, to.owner);
        if (target) bus.send(target, `lot:${name}`, data);
      },
    },
    mail: (to, type, payload) => core.mailbox.send(to, type, payload),
    onMail: (type, handler) => once(hooks.mail, type, handler as never, 'mail'),
    defineService: (name, definition) => services.define(name, definition),
    service: (name) => ({
      call: (method, payload) => services.call(name, String(method), payload) as never,
      cast: (method, payload) => core.detached(`${name}.${String(method)}`, services.call(name, String(method), payload)),
    }),
    replica: (topic) => ({
      get: (key) => services.topic(topic).get(String(key)) as never,
      values: () => services.topic(topic).values() as never,
      onChange: (handler) => push(services.watchers, topic, handler as never),
    }),

    db: core.db,
    persist: (hook) => void core.persistence.hooks.push({ hook, active: () => true }),
    onReset: (hook) => void hooks.reset.push(hook),
    flush: () => core.persistence.flush(),
    gauge: (name, read) => once(hooks.gauges, name, read, 'gauge'),
  };
}

/** Process that simulates an entity we can see, or a player anywhere. */
function hostOf(core: Core, id: number): string | undefined {
  const e = core.world.entities.get(id);
  return e ? (e.ghost ? e.home : core.config.id) : core.players.directory.get(id)?.host;
}

/** What the core itself handles, and the test tools. */
function registerCore(core: Core): void {
  const { hooks, inventory, bus, world, players } = core;
  const intent: ServerContext['intent'] = (name, handler, options) => once(hooks.intents, name, { handler: handler as never, dead: options?.dead ?? false }, 'intent');
  for (const name of SHARED_INTENTS) {
    hooks.intents.set(name, {
      dead: false,
      handler: (p, data: { container?: number; slot?: number }) => {
        const mine = data.container === undefined || inventory.reachable(p as PlayerEnt, data.container)?.slots[data.slot!];
        if (!mine || !hooks.uses.get(name)?.some(({ handler }) => handler(p, data as never))) core.toast(p.id, 'warning', 'error.noUse');
      },
    });
  }
  intent('inv.move', (p, d) => inventory.move(p as PlayerEnt, d));
  intent('inv.drop', (p, d) => inventory.dropSlot(p as PlayerEnt, d));
  intent('inv.pickup', (p, d) => inventory.pickup(p as PlayerEnt, d.entity));
  intent('hold', (p, d) => inventory.hold(p as PlayerEnt, d.slot));
  intent('container.close', (p, d) => inventory.close(p as PlayerEnt, d.container));
  intent('container.open', (p, d) => {
    const entity = players.seen(p as PlayerEnt, d.entity);
    const veto = entity ? inventory.open(p as PlayerEnt, entity) : 'error.gone';
    if (veto) core.toast(p.id, 'warning', veto);
  });
  // Voice range is the only chat that needs no radio.
  intent('talk', (p, d) => {
    const text = clean(core, d.text);
    const veto = core.allowed('talk', p, text);
    if (veto) return core.toast(p.id, 'warning', veto);
    if (!text) return;
    for (const e of world.near(p.pos, VOICE_RANGE, 'player')) if (e.id === p.id || (world.canPerceive(e, p as PlayerEnt) && !core.allowed('hear', e.id, p.id))) core.send(e.id, 'talk', { from: p.id, name: p.name, text });
  });
  const ride = (run: (p: PlayerEnt, e: Ent) => string | undefined) => (p: Entity, entity: number) => {
    const e = players.seen(p as PlayerEnt, entity);
    const veto = e ? run(p as PlayerEnt, e) : 'error.gone';
    if (veto) core.toast(p.id, 'warning', veto);
  };
  const mount = ride((p, e) => core.riding.mount(p, e));
  intent('ride.mount', (p, d) => mount(p, d.entity));
  intent('ride.dismount', (p) => core.riding.dismount(p as PlayerEnt), { dead: true });
  intent('ride.hitch', (p, d) => ride((who, carrier) => {
    const cart = d.cart === undefined ? undefined : players.seen(who, d.cart);
    return d.cart !== undefined && !cart ? 'error.gone' : core.riding.hitch(who, carrier, cart);
  })(p, d.carrier));
  // Stairs and doors of the generator, and those players build: one rule each, whoever draws them.
  intent('climb', async (p, d) => {
    const at = { x: d.x + 0.5, y: d.y + 0.5, level: p.pos.level };
    const object = content.objects.byId(world.tile(d.x, d.y, at.level)?.object ?? 0);
    const structure = object ? undefined : world.structureAt(d.x, d.y, at.level);
    const def = object ?? content.structures.byId(structure?.def ?? 0);
    const way = def?.leads && (def.leads === 'down' ? -1 : 1);
    // The body goes there, so nothing solid may stand in between: seeing the stair through a window is not enough.
    if (!way || !reaches(p.pos, at, REACH) || !world.canPerceive(p as PlayerEnt, at) || !world.sight(p.pos, at, 'blocked')) return core.toast(p.id, 'warning', 'error.tooFar');
    const veto = structure && core.allowed('structure.use', p, structure);
    if (veto) return core.toast(p.id, 'warning', veto);
    if (p.comps.ride && !def.ramp) return core.toast(p.id, 'warning', 'error.notRiding');
    if (!(await core.players.changeLevel(p as PlayerEnt, at.level + way, at))) core.toast(p.id, 'warning', 'error.wayBlocked');
  });
  intent('door.toggle', (p, d) => {
    const at = { x: d.x + 0.5, y: d.y + 0.5, level: p.pos.level };
    const door = content.objects.byId(world.tile(d.x, d.y, at.level)?.object ?? 0);
    if (!door?.toggles) return;
    // A door counts as outside: `canPerceive` would say yes from behind any wall.
    if (!reaches(p.pos, at, REACH) || !doorInView(p.pos, at, (x, y, level) => world.opaque(x, y, level))) return core.toast(p.id, 'warning', 'error.tooFar');
    const other = content.objects.need(door.toggles);
    // Nobody is shut inside a door.
    if (other.solid && world.near(at, 1).some((e) => e.kind !== 'item' && Math.abs(e.pos.x - at.x) < 0.8 && Math.abs(e.pos.y - at.y) < 0.8)) return core.toast(p.id, 'warning', 'error.wayBlocked');
    if (!world.setTile({ x: d.x, y: d.y, level: at.level, object: other.id })) core.toast(p.id, 'warning', 'error.acrossBorder');
  });
  intent('face', (p, d) => world.set(p as PlayerEnt, { dir: d.dir }));
  hooks.mail.set('items', ((to: { player: number }, { stacks, reason }: { stacks: never[]; reason: { key: string } }) => {
    const p = world.players.get(to.player)!;
    for (const stack of stacks as { item: number; qty: number }[]) {
      const left = inventory.api.give(p, stack);
      if (left) inventory.drop(p.pos, [{ ...stack, qty: left }]);
    }
    core.send(p.id, 'toast', { level: 'success', text: reason as never });
  }) as never);
  hooks.mail.set('spill', ((_to: unknown, { at, stacks }: Mail['spill']) => inventory.drop(at, stacks)) as never);

  hooks.sessions.set('admin.command', async (session, { name, args }: { name: string; args: string[] }) => {
    const command = hooks.commands.get(name);
    if (!command || (command.test ? !core.config.testMode : session.role !== 'admin' && session.role !== command.role)) return session.send('admin.result', { ok: false, lines: ['unknown command'] });
    if (!command.test) core.emit('command.run', { account: session.account!, command: name, args });
    try {
      session.send('admin.result', { ok: true, lines: (await command.handler(session, args)) ?? [] });
    } catch (e) {
      session.send('admin.result', { ok: false, lines: [(e as Error).message.slice(0, 400)] });
    }
  });
  if (!core.config.testMode) return;

  // Test tools. Those about a player travel to his process.
  bus.on<[number, string, string[]]>('test.player', async ([id, name, args]) => {
    const p = world.players.get(id);
    if (!p) throw new Error('player not here');
    if (name === 'give') {
      const left = inventory.api.give(p, { item: Number(args[0]), qty: Number(args[1] ?? 1) });
      if (left) throw new Error(`${left} did not fit`);
    } else if (name === 'mail') {
      const stack = { item: Number(args[1]), qty: Number(args[2]) };
      if (!inventory.api.take(p, [stack])) throw new Error('not in the bag');
      core.mailbox.send({ player: Number(args[0]) }, 'items', { stacks: [stack], reason: { key: 'test.mail', params: [] } });
    } else if (name === 'trade') {
      const other = world.players.get(Number(args[0]));
      const stack = { item: Number(args[1]), qty: Number(args[2]) };
      if (!other || other.frozen || p.frozen || !inventory.api.take(p, [stack])) throw new Error('no trade');
      const left = inventory.api.give(other, stack);
      if (left) inventory.api.give(p, { ...stack, qty: left });
    } else if (name === 'die') {
      // What lot G will do: everything he carries stays there, in one piece with his empty bag.
      const slots = p.containers.filter((c) => c.kind === 'bag' || c.kind === 'hotbar').flatMap((c) => c.slots.flatMap((s, i) => (s ? [inventory.api.takeSlot(c, i, s.qty)!] : [])));
      if (slots.length) core.spawn({ kind: 'corpse', def: 0, pos: p.pos, containers: [{ kind: 'corpse', slots }] }, 'core');
    } else await core.players.teleport(p, { x: Number(args[0]), y: Number(args[1]), level: Number(args[2] ?? 0) });
  });
  /** `give <item> [<qty>]`, `mail <player> <item> <qty>`, `trade <player> <item> <qty>` with somebody of the same process, `die`, `tp <x> <y> [<level>]` */
  for (const name of ['give', 'mail', 'trade', 'die', 'tp']) {
    hooks.commands.set(name, {
      test: true,
      async handler(session, args) {
        const host = (): string | undefined => (session.player === undefined ? undefined : hostOf(core, session.player));
        // Between two processes, nobody has him for a moment.
        for (let i = 0; i < 40 && session.player !== undefined && !host(); i++) await new Promise((r) => void setTimeout(r, 50));
        if (!host()) throw new Error('no player');
        await bus.call(host()!, 'test.player', [session.player, name, args]);
      },
    });
  }
  /** `clock <scale> [<minutes to skip>]` */
  hooks.commands.set('clock', {
    test: true,
    async handler(_session, [scale = '1', skip = '0']) {
      const setting = { game: core.clock.now() + Number(skip) * 60_000, real: Date.now(), scale: Number(scale) };
      // At once: a second jump may come before this one has gone round, and would start from the same hour.
      core.clock.set(setting);
      await bus.valkey.set(bus.key('clock'), JSON.stringify(setting));
      bus.broadcast('clock', setting);
    },
  });
  /** `weather <kind> <intensity>`, or `weather` to give it back. */
  hooks.commands.set('weather', {
    test: true,
    handler(_session, [kind, intensity = '128']) {
      bus.broadcast('core.weather', kind ? { kind, intensity: Number(intensity), wind: 5, windDir: 0, celsius: 10 } : null);
    },
  });
}

/** Loads the module of every lot, in order. */
export async function loadModules(core: Core): Promise<void> {
  registerCore(core);
  const folder = join(import.meta.dirname, '../modules');
  const present = await readdir(folder);
  for (const name of present) if (!(LOTS as readonly string[]).includes(name)) throw new Error(`unknown module folder ${name}`);
  for (const lot of LOTS) {
    if (!present.includes(lot)) continue;
    const { module } = (await import(join(folder, lot, 'index.ts'))) as { module: ServerModule };
    await module.setup(createContext(core, lot));
  }
}
