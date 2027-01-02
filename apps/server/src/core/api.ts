import type {
  BusMessages, ClientMessageName, ClientMessages, Effects, EntityKind, I18nText, ItemStack, Mail, MailTarget, PartialComponents, Poi, Pos, Questions, Replicas, ReplicaTopic,
  Rng, Role, ServerEvents, ServerMessageName, ServerMessages, ServiceMethods, ServiceName, TileChange, Vec, Weather, ZoneTerrain,
} from '@bml/shared';
import type { Lot } from '@bml/shared/lots';
import type { CONTAINER_KINDS, FLAG } from '@bml/shared';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool, PoolClient } from 'pg';

/** What `modules/<lot>/index.ts` exports as `module`. Everything is registered through the context. */
export type ServerModule = {
  /** Runs in every process, before any zone or socket. Modules are set up in the alphabetical order of the lots. */
  setup(ctx: ServerContext): void | Promise<void>;
};

export type Container = { readonly id: number; readonly kind: (typeof CONTAINER_KINDS)[number]; readonly slots: readonly (ItemStack | undefined)[]; /** Entity that carries it */ readonly owner: number };

export type Entity = {
  readonly id: number;
  readonly kind: EntityKind;
  readonly def: number;
  /** Written by `entities.move`. */
  readonly pos: Pos;
  /** Public state, written by `entities.set`. */
  readonly comps: Readonly<PartialComponents>;
  /** True when another process owns it: read it, never write it. Act on it with `ctx.effect`. */
  readonly ghost: boolean;
  /** Saved with its zone. Structures, items, corpses, vehicles and animals are by default, mobs and projectiles are not. */
  readonly persistent: boolean;
  readonly containers: readonly Container[];
  /** Changing process right now: intents and effects wait, inventories refuse. */
  readonly frozen: boolean;
};
export type Player = Entity & {
  readonly name: string;
  readonly account: number;
  /** False while the avatar stays without a connection. */
  readonly online: boolean;
  /** The avatar is removed after a disconnection once this game time has passed. Combat pushes it. */
  lingerUntil: number;
};

export type Zone = { readonly id: number; readonly pois: readonly Poi[] };

/** A WebSocket, in its gateway process. It may not have a player yet. */
export type Session = {
  readonly id: number;
  readonly account?: number;
  readonly player?: number;
  readonly role: Role;
  /** Address of the client, for rate limits only: never log it with an account. */
  readonly ip: string;
  send<K extends ServerMessageName>(name: K, data: ServerMessages[K]): void;
  /** Binds the socket to an account and replaces any other socket of the same account. */
  login(who: { account: number; role: Role }): void;
  /** Loads the player in the world, or takes his avatar back. Sends `welcome`. */
  enter(player: number): Promise<void>;
  /** Sends an `error` message with a key under `error.`. */
  refuse(code: string): void;
  end(reason: ServerMessages['session.ended']['reason']): void;
};

/** i18n key of the reason, or nothing to let it happen. */
export type Veto = string | undefined;
/** Questions a module may answer no to (`ctx.guard`, `ctx.allowed`). Lots add theirs by merging. */
export interface Guards {
  'container.open': [player: Player, entity: Entity];
  /**
   * By hand, from a container to another or to the ground (no `to`); a swap asks for both. Asked at each move, so that a right
   * withdrawn counts at once. Not for what a player shifts inside his own bag, asked for his gear. Lot G answers for chests,
   * stations and corpses (`chestTake`), lot N for stalls, takings and tax.
   */
  'item.move': [player: Player, from: Container, to: Container | undefined, stack: ItemStack];
  'item.pickup': [player: Player, entity: Entity];
  /** A tile is about to be changed by a player: gathering, building. */
  'tile.change': [player: Player, at: Pos];
  /** Ride, drive, or hitch this vehicle or animal. */
  'ride.mount': [player: Player, carrier: Entity];
  'structure.use': [player: Player, entity: Entity];
  /**
   * Asked by lot G for `build.remove`, after the rights. Lot I answers for a treasury and lot N for a stall: not while goods are
   * kept there. Those are in a service, so the answer comes from a replica.
   */
  'structure.remove': [player: Player, entity: Entity];
  /** Someone wants to hurt an entity, at the process that owns the target. Asked by lot H alone, while it handles `damage`. */
  attack: [attacker: { id: number; player?: number }, target: Entity];
  talk: [player: Player, text: string];
  /** Ids only: the speaker may be anywhere. Used for blocks. */
  hear: [listener: number, speaker: number];
  travel: [player: Player];
  /** Asked at the gateway before a socket is accepted: limits per address. */
  connect: [ip: string];
}

/** Intents several lots answer, each for its own objects: see `ctx.use`. */
export const SHARED_INTENTS = ['inv.use', 'inv.useAt', 'inv.useOn', 'build.toggle'] as const;
export type SharedIntent = (typeof SHARED_INTENTS)[number];

/** Order of the systems in a tick; any number between is fine. Movement runs at 0, snapshots after everything. */
export const PHASE = { ai: 100, combat: 200, survival: 300, world: 400, late: 900 } as const;

export type Persist<T> = {
  /** Synchronous copy of what is dirty, which is then considered saved (see `onReset`). Undefined when there is nothing. */
  copy(): T | undefined;
  /** Writes the copy inside the common transaction. May run again after a failure: make it idempotent. */
  write(tx: PoolClient, copy: T): Promise<void>;
};

export type ServiceHandle = {
  /** Replaces a whole topic; to be called in `start`, for the topics the service owns. */
  reset<T extends ReplicaTopic>(topic: T, entries: Iterable<readonly [string | number, Replicas[T]]>): void;
  /** Publishes one entry to every process, or removes it. */
  publish<T extends ReplicaTopic>(topic: T, key: string | number, value: Replicas[T] | undefined): void;
};
type Method<P> = P extends [infer I, infer O] ? (payload: I) => O | Promise<O> : never;
export type ServiceDefinition<N extends ServiceName> = {
  /** Loads the state from PostgreSQL. Runs when this process wins the lease, at boot or after the death of another. */
  start(handle: ServiceHandle): void | Promise<void>;
  /** The lease is lost or the process stops: drop everything. */
  stop(): void;
  /** Every tick of this process while it holds the lease. */
  tick?(now: number): void;
  methods: { [M in keyof ServiceMethods[N]]: Method<ServiceMethods[N][M]> };
  // oxlint-disable-next-line typescript/no-explicit-any
  persist?: Persist<any>;
};
type Payload<N extends ServiceName, M extends keyof ServiceMethods[N]> = ServiceMethods[N][M] extends [infer I, unknown] ? I : never;
type Result<N extends ServiceName, M extends keyof ServiceMethods[N]> = ServiceMethods[N][M] extends [unknown, infer O] ? O : never;

export type Spawn = {
  kind: Exclude<EntityKind, 'player'>;
  def: number;
  pos: Pos;
  comps?: PartialComponents;
  /** Initial private state of the calling lot, see `ctx.data`. */
  data?: object;
  persistent?: boolean;
  containers?: { kind: Container['kind']; slots: number | (ItemStack | undefined)[] }[];
};

export type ServerContext = {
  readonly lot: Lot;
  readonly config: { readonly testMode: boolean; readonly seed: number; readonly process: string; readonly env: NodeJS.ProcessEnv };
  log(level: 'info' | 'warn' | 'error', message: string, fields?: Record<string, unknown>): void;
  /**
   * For gameplay draws: nobody can foresee it. `rng(seed, ...)` from shared is reproducible, hence only for what may be
   * known, like terrain: what players see of the ground betrays the seed. A hidden thing (vein, loot) is drawn here and saved.
   */
  readonly rng: Rng;
  /** Game time in ms. Cooldowns, timers and stored dates all use it. */
  readonly clock: { now(): number };
  /** A new id, unique for ever in the whole game. */
  newId(): number;

  // ---- Inputs -------------------------------------------------------------------------------------------------
  /**
   * Handles an intent, in the process that owns the player. Never called for a frozen or offline player; a dead one
   * only reaches handlers registered with `dead: true`. One handler per intent: the lot named in `protocol/client.ts`.
   */
  intent<K extends Exclude<ClientMessageName, SharedIntent>>(name: K, handler: (player: Player, data: ClientMessages[K]) => void | Promise<void>, options?: { dead?: boolean }): void;
  /**
   * Handles one of the shared intents. The handlers are asked by `order`, then in the order of the lots, until one answers true:
   * the use was its own, even if it refused it with a toast of its own. Answer false at once for the objects of others. When nobody
   * takes it, the core tells the player that nothing happens. For `inv.use*`, the slot is one he can handle and is not empty:
   * read it with `inventory.container`. Everything else (range, `canPerceive`, rights, a ghost) is for the handler to check.
   */
  use<K extends SharedIntent>(name: K, order: number, handler: (player: Player, data: ClientMessages[K]) => boolean): void;
  /** Handles a message at the gateway, with or without a player. For accounts and sessions. */
  session<K extends ClientMessageName>(name: K, handler: (session: Session, data: ClientMessages[K]) => void | Promise<void>): void;
  /** Administration command, or test command that exists only in test mode. For administrators, unless `role` opens it to moderators. Returns lines to display. Event `command.run`. */
  command(name: string, options: { test: boolean; role?: 'moderator' }, handler: (session: Session, args: string[]) => string[] | void | Promise<string[] | void>): void;
  /** HTTP endpoint under /api/<lot>/, public. */
  route(method: 'GET' | 'POST', path: string, handler: (req: IncomingMessage, res: ServerResponse, url: URL) => void | Promise<void>): void;

  // ---- Simulation -----------------------------------------------------------------------------------------------
  /** Runs at each tick (10 Hz). `dt` is the game time of a tick in ms. */
  system(order: number, run: (now: number, dt: number) => void): void;
  readonly entities: {
    get(id: number): Entity | undefined;
    /** Everything within `radius` tiles on the same level, ghosts included, behind walls too: see `canPerceive`. */
    near(pos: Pos, radius: number, kind?: EntityKind): Entity[];
    /** Entities this process owns. */
    owned(kind?: EntityKind): Iterable<Entity>;
    /** Undefined when this process does not own the place. */
    spawn(what: Spawn): Entity | undefined;
    /** Its containers must be empty or are lost on purpose. */
    remove(entity: Entity): void;
    /**
     * With its riders and what it tows. Does not test collisions. Towards a neighbouring process, a persistent entity
     * (animal, vehicle) is handed over; a mob stays, and the answer is false.
     */
    move(entity: Entity, to: Vec): boolean;
    /** Same place, other level, with its group: stairs, ladders, lifts. False when nobody can stand there. */
    changeLevel(entity: Entity, level: number): Promise<boolean>;
    /** Multiplies the speed of a player on foot or of a carrier; one value per lot and reason. 1 removes it. */
    speed(entity: Entity, reason: string, factor: number): void;
    /** Merges components. Visible to everyone around at the end of the tick. */
    set(entity: Entity, comps: PartialComponents): void;
    flag(entity: Entity, flag: keyof typeof FLAG, on: boolean): void;
    /** Structure covering a tile: the one that blocks or closes a room first, if several share it. Never a roof. */
    structureAt(x: number, y: number, level: number): Entity | undefined;
    /** Everything built on a tile: walls, furniture, rugs, roofs. */
    structuresAt(x: number, y: number, level: number): Entity[];
  };
  /**
   * May this one know about that? Same level, and the same room or an opening in view. Snapshots obey it; ask it for
   * voice, hands, weapons and anything that would tell somebody what is behind a wall. It says nothing about range.
   */
  canPerceive(observer: Entity | Pos, target: Entity | Pos): boolean;
  /** Number of the closed room around a place, 0 outside. Valid until something is built or dug. */
  roomOf(at: Pos): number;
  readonly riding: {
    /** Seats a player in the first free place, the driver's first. Also the intent `ride.mount`. */
    mount(player: Player, carrier: Entity): Veto;
    dismount(player: Player): void;
    hitch(player: Player, carrier: Entity, cart?: Entity): Veto;
    /** What the player sits on. */
    carrier(player: Player): Entity | undefined;
  };
  /** Private state of this lot on an entity: JSON, saved with it, moves with it between processes. Undefined on a ghost. */
  data<T extends object>(entity: Entity, init: () => T): T;
  /** To call after changing `data` of an entity or a zone, so that it is saved. */
  touch(target: Entity | Zone): void;
  readonly tiles: {
    /** Undefined where nothing is loaded. */
    get(x: number, y: number, level: number): { ground: number; object: number } | undefined;
    /** Permanent change, visible to everyone around. False outside the zones of this process. What was there first: `terrain.read`. */
    set(change: TileChange): boolean;
    /** Gives the tile back to the generator, ground and object: a tree that has grown again. False outside the zones of this process, or while that level is not loaded. */
    restore(x: number, y: number, level: number): boolean;
    /** Ground, object or structure: nobody walks there. */
    blocked(x: number, y: number, level: number): boolean;
    /** Same level, and nothing opaque between two points. */
    sight(from: Pos, to: Pos): boolean;
  };
  readonly terrain: {
    /** Replaces the generator. Called for the ground of each zone, and for its other levels when somebody comes near: cache what is slow. */
    provide(source: (zone: number, level: number) => Promise<ZoneTerrain> | ZoneTerrain): void;
    /**
     * Shapes what the generator gave, in the order of the lots: old mines, interiors. `terrain` is a copy to write in, its `pois`
     * too. It runs before the changes of the players are applied, and in every process that needs the place, so it must give the same
     * bytes everywhere: the zone, the level, the seed and the content, never the clock, `ctx.rng` or what is in memory.
     */
    refine(shape: (zone: number, level: number, terrain: ZoneTerrain) => void | Promise<void>): void;
    /** Terrain of any place, loaded or not, as generated and refined: without the changes of the players. Never write in it. A zone costs tens of ms. */
    read(zone: number, level: number): Promise<ZoneTerrain>;
  };
  readonly zones: {
    /**
     * Before the zone exists, with its other queries: read here the tables of the lot for this zone. The zone waits for it, and is
     * not loaded if it fails. It may run again without an unload between: replace, do not add.
     */
    preload(read: (zone: number) => Promise<void>): void;
    /** `elapsed`: game ms since the zone was last simulated, 0 the first time. Catch up here, by direct computation. */
    onLoad(hook: (zone: Zone, elapsed: number) => void): void;
    /**
     * A level has just been generated, the ground included; its `pois` are now in `zone.pois`. It leaves with the zone. To put
     * entities there, once (`zones.data`): to change its tiles, see `terrain.refine`.
     */
    onLevel(hook: (zone: Zone, level: number, terrain: ZoneTerrain) => void): void;
    /** Just before the last save. Its entities are still there. Not called when the state is dropped: see `onReset`. */
    onUnload(hook: (zone: Zone) => void): void;
    list(): Iterable<Zone>;
    /** Wakes a level nobody is on, for whoever is about to change it: until then `tiles.get` knows nothing of it. */
    level(zone: number, level: number): Promise<void>;
    /** Private state of this lot on the zone; `touch(zone)` after a change. */
    data<T extends object>(zone: Zone, init: () => T): T;
    entities(zone: Zone): Iterable<Entity>;
  };
  readonly weather: {
    /** Underground: no sky, 11 degrees. */
    at(pos: Pos): Weather;
    /** World events change the sky. Must give the same answer in every process: use the clock and replicas only. */
    adjust(change: (weather: Weather, pos: Vec, now: number) => Weather): void;
  };
  /** Acts on an entity wherever it is simulated, in this process or in the neighbour's. A player who changes process gets it on arrival: once, in order, at most 200 of them and 30 s late, unless he leaves. */
  effect<K extends keyof Effects>(target: number, name: K, payload: Effects[K]): void;
  /** Applies an effect to an entity this process owns. `Effects` says which lot; several may listen, each keeps to its own state. */
  onEffect<K extends keyof Effects>(name: K, handler: (target: Entity, payload: Effects[K]) => void): void;
  guard<K extends keyof Guards>(name: K, check: (...args: Guards[K]) => Veto): void;
  /** First veto of the guards, or undefined. */
  allowed<K extends keyof Guards>(name: K, ...args: Guards[K]): Veto;
  /** Answers a question for the other lots. One lot per question. */
  answer<K extends keyof Questions>(name: K, reply: (about: Questions[K][0]) => Questions[K][1]): void;
  ask<K extends keyof Questions>(name: K, about: Questions[K][0]): Questions[K][1] | undefined;
  /** Cleans a text typed by a player. Apply it to everything one player will read from another. */
  cleanText(text: string): string;
  onText(filter: (text: string) => string): void;

  // ---- Players ---------------------------------------------------------------------------------------------------
  readonly players: {
    /** Only if this process owns him. */
    get(id: number): Player | undefined;
    list(): Iterable<Player>;
    /** Respawn, fast travel: anywhere in the world, through a save. */
    teleport(player: Player, to: Pos): Promise<void>;
    /** The name others read above him and when he talks. Lot L alone, which also writes it in PostgreSQL. */
    rename(player: Player, name: string): void;
    /** Saves and removes the avatar at once, wherever it is. Resolves when the state is in PostgreSQL. */
    evict(id: number): Promise<void>;
    /** Closes the sockets of an account, in any process. */
    kick(account: number, reason: 'kicked' | 'banned' | 'deleted' | 'logout'): void;
  };
    /**
     * To one player, wherever he is connected, also while his zone changes process; lost if he is not, and until `player.connected`. Never keep a copy to send it again.
     * False if this process does not know where he is connected.
     */
    send<K extends ServerMessageName>(player: number, name: K, data: ServerMessages[K]): boolean;
  /** To every player within `radius` tiles who can perceive the place; neighbours across a border included. */
  sendNear<K extends ServerMessageName>(pos: Pos, radius: number, name: K, data: ServerMessages[K]): void;
  /** To everyone connected. World events and public chronicle only. */
  sendAll<K extends ServerMessageName>(name: K, data: ServerMessages[K]): void;
  /** `params` values: a number, a string, or a tagged value (`{ t: 'item', v: 12 }`). */
  toast(player: number, level: ServerMessages['toast']['level'], key: string, params?: TextParams): void;

  // ---- Items -----------------------------------------------------------------------------------------------------
  /** The only way to touch a slot. Synchronous, conserving, saved and sent to whoever looks at the container. */
  readonly inventory: {
    container(id: number): Container | undefined;
    of(entity: Entity, kind: Container['kind']): Container | undefined;
    /** Total of an item in the bag and hotbar of a player, or in the containers of an entity. */
    count(entity: Entity, item: number): number;
    /** Returns what did not fit. */
    give(entity: Entity, stack: ItemStack): number;
    /** All or nothing, over several items. Gear is never touched. */
    take(entity: Entity, items: { item: number; qty: number }[]): boolean;
    /** Removes from one precise slot and returns it. What you do with the stack is your responsibility. */
    takeSlot(container: Container, slot: number, qty: number): ItemStack | undefined;
    /** Changes the state of an item in place (wear, load, tint, ref). To break an item, take its slot. */
    patch(container: Container, slot: number, change: Partial<Pick<ItemStack, 'wear' | 'load' | 'tint' | 'ref'>>): void;
    add(container: Container, stack: ItemStack): number;
    /** The guard `item.move` and the event `item.moved` are for the hands of players, not for this. */
    move(from: Container, fromSlot: number, to: Container, toSlot: number, qty: number): boolean;
    /** Item held: the hotbar slot chosen by the player. */
    held(player: Player): { container: Container; slot: number; stack: ItemStack } | undefined;
    /** Gives a container to an entity that has none of this kind, or changes its size (never below its content). */
    resize(entity: Entity, kind: Container['kind'], slots: number): Container;
    /** Puts stacks on the ground; always succeeds near a player. */
    drop(pos: Pos, stacks: ItemStack[]): void;
    /** Shows a container to a player and keeps him informed until he leaves or closes it. */
    open(player: Player, entity: Entity): Veto;
    /** Players looking at a container. */
    viewers(container: Container): number[];
  };

  // ---- Between modules and processes ----------------------------------------------------------------------------------
  readonly events: {
    /** `last`: after everybody else, for the one who removes what the event is about. */
    on<K extends keyof ServerEvents>(name: K, handler: (data: ServerEvents[K]) => void, last?: 'last'): void;
    emit<K extends keyof ServerEvents>(name: K, data: ServerEvents[K]): void;
  };
  readonly bus: {
    on<K extends keyof BusMessages>(name: K, handler: (data: BusMessages[K], from: string) => void): void;
    /** Best effort. `owner` reaches the process that simulates an entity of this area. Do not mutate the payload afterwards. */
    send<K extends keyof BusMessages>(to: { process: string } | { owner: number } | 'all', name: K, data: BusMessages[K]): void;
  };
  mail<K extends keyof Mail>(to: MailTarget, type: K, payload: Mail[K]): void;
  /** One handler per type. Runs in the process that owns the target; its effects must be synchronous. */
  onMail<K extends keyof Mail>(type: K, handler: (to: MailTarget, payload: Mail[K]) => void): void;
  /** Declares a global service: one process runs it, another takes over if it dies. */
  defineService<N extends ServiceName>(name: N, definition: ServiceDefinition<N>): void;
  service<N extends ServiceName>(name: N): {
    /** Rejects after 5 s. Retried only while nobody has received it. */
    call<M extends keyof ServiceMethods[N]>(method: M, payload: Payload<N, M>): Promise<Result<N, M>>;
    /** Without answer; a failure is logged. */
    cast<M extends keyof ServiceMethods[N]>(method: M, payload: Payload<N, M>): void;
  };
  replica<T extends ReplicaTopic>(topic: T): { get(key: string | number): Replicas[T] | undefined; values(): Iterable<Replicas[T]>; onChange(handler: (key: string, value: Replicas[T] | undefined) => void): void };

  // ---- Storage -------------------------------------------------------------------------------------------------------
  /** Reads, and writes that concern neither items nor anything a zone or a service keeps in memory. */
  readonly db: Pool;
  /** Adds the tables of a lot to the common transaction. */
  persist<T>(hook: Persist<T>): void;
  /**
   * The process has dropped its state (a refused save, a lost lease) and loads it again from PostgreSQL. Entities, zones
   * and players are already gone, without `onUnload` nor `player.left`, and what `persist` copied last may not be saved.
   * Synchronous: empty here every map this lot keeps about them, dirty marks included. Services get `stop` instead.
   */
  onReset(hook: () => void): void;
  /** Resolves when everything dirty now is saved. */
  flush(): Promise<void>;
  /** Figure exposed on /metrics as `bml_<name>`. */
  gauge(name: string, read: () => number): void;
};

export type TextParams = Record<string, string | number | I18nText['params'][number]['value']>;
