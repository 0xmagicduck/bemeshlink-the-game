import type { ClientMessageName, ClientMessages, I18nText, ItemStack, Lot, PartialComponents, Pos, Readout, ServerMessageName, ServerMessages, Vec, Weather, EntityKind } from '@bml/shared';
import type { ReadonlySignal, Signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import type { Container as Layer, Texture } from 'pixi.js';
import type { Question } from './kit.tsx';
import type { Burst } from './particles.ts';
import type { Sound } from './sound.ts';

/** Flat keys, `area.what`. `{name}` is replaced by the parameter. */
export type Dictionary = Record<string, string>;

/** What `features/<lot>/index.ts` exports as `feature`. Loaded automatically; `setup` runs once, before the first connection. */
export type ClientFeature = {
  /** A test checks that both languages have the same keys. A key of a later lot replaces the same key of an earlier one. */
  i18n: { fr: Dictionary; en: Dictionary };
  setup(ctx: ClientContext): void;
};

export type ClientEntity = { readonly id: number; readonly kind: EntityKind; readonly def: number; readonly comps: PartialComponents; /** Interpolated position, what is on screen */ readonly shown: Pos };
export type ClientContainer = { id: number; kind: ServerMessages['inv.container']['container']['kind']; slots: (ItemStack | undefined)[]; /** Entity it belongs to, if it is not the player */ entity?: number };
export type Params = Record<string, string | number>;

/** Places of the HUD. Lot K owns the arrangement; each place stacks its entries by `order`. */
export type HudSlot = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'centre' | /** Full width along the bottom edge: the dial */ 'dock';
export type Action = { /** i18n key */ label: string; run(): void; danger?: boolean; /** Only in the menu of what was touched: never the main button, nor the action key */ aside?: boolean };
export type View = { /** World position at the centre of the visible part of the world */ centre: Pos; /** Pixels per tile */ scale: number; width: number; height: number };

export type ClientContext = {
  readonly lot: Lot;
  /** Server in test mode. */
  readonly test: ReadonlySignal<boolean>;
  send<K extends ClientMessageName>(name: K, data: ClientMessages[K]): void;
  on<K extends ServerMessageName>(name: K, handler: (data: ServerMessages[K]) => void): void;

  /** Translates a key in the current language. Read inside a component, it follows a change of language. */
  t(key: string, params?: Params): string;
  /** Translates a text sent by the server. */
  text(text: I18nText): string;
  /** Name of a definition in the current language. */
  name(def: { name: { fr: string; en: string } } | undefined): string;
  readonly lang: Signal<'fr' | 'en'>;

  readonly state: {
    readonly connection: ReadonlySignal<'connecting' | 'online' | 'offline' | 'outdated' | 'ended'>;
    readonly session: ReadonlySignal<ServerMessages['session.ok'] | undefined>;
    /** The player is in the world. */
    readonly playing: ReadonlySignal<boolean>;
    readonly me: ReadonlySignal<ClientEntity | undefined>;
    readonly entities: ReadonlyMap<number, ClientEntity>;
    /** Changes each time an entity enters, changes or leaves: read it in a component that lists them. */
    readonly revision: ReadonlySignal<number>;
    readonly containers: ReadonlySignal<ReadonlyMap<number, ClientContainer>>;
    /** Hotbar slot in hand. */
    readonly hold: ReadonlySignal<number>;
    readonly weather: ReadonlySignal<Weather | undefined>;
    /** Granted by the objects carried (`ItemDef.readouts`). */
    readonly readouts: ReadonlySignal<ReadonlySet<Readout>>;
    /** Game time, in ms. */
    now(): number;
    /** On the level of the player. */
    tile(x: number, y: number): { ground: number; object: number } | undefined;
    blocked(x: number, y: number): boolean;
  };

  readonly ui: {
    hud(slot: HudSlot, entry: { order: number; component: ComponentType; /** Hidden until the player owns an object that gives it */ needs?: Readout }): void;
    /** A sheet on a phone, a side panel on a computer. One at a time. It gets a button in the bar when it has an icon. */
    panel(panel: { id: string; /** i18n key */ title: string; component: ComponentType; /** SVG path data, 24 x 24 */ icon?: string; order?: number; /** Shown on its button; 0 = nothing */ badge?: ReadonlySignal<number>; /** KeyboardEvent.code */ key?: string; needs?: Readout; /** Shown while this is true, even without what `needs` asks for */ or?: ReadonlySignal<boolean> }): void;
    open(id: string): void;
    close(): void;
    readonly opened: ReadonlySignal<string | undefined>;
    /** Covers everything while `when` is true. The highest `priority` wins. Used for the title, the location, death. */
    screen(screen: { id: string; priority: number; when: ReadonlySignal<boolean>; component: ComponentType }): void;
    /** Asks before something that cannot be undone. Texts already translated. False when the player backs out. */
    confirm(question: Question): Promise<boolean>;
    toast(level: ServerMessages['toast']['level'], key: string, params?: Params): void;
    /** Refusals of the gateway (`error`): return true when a form has shown this one beside the hand, and no toast repeats it. */
    refusal(take: (code: string) => boolean): void;
  };
  /** Adds the actions of a lot to the menu of an entity that is tapped. The first one runs with the action key. */
  actions(provider: (entity: ClientEntity) => Action[]): void;
  /** The same for a tile within reach: door, stair, ore. The nearest action of all is the main button. */
  tileActions(provider: (at: Pos, tile: { ground: number; object: number }) => Action[]): void;
  /** Tap or click on the world. Return true to keep the others from seeing it: placing a building, for example. */
  onTap(priority: number, handler: (at: Pos, entity: ClientEntity | undefined) => boolean | void): void;
  keys: {
    /** `code` is a KeyboardEvent.code, so a physical key: AZERTY and QWERTY behave alike. */
    bind(code: string, label: string, down: () => void, up?: () => void): void;
    readonly list: ReadonlyMap<string, string>;
  };

  readonly scene: {
    /** A Pixi layer relative to the camera, in pixels. Between: ground 0, objects 100, entities 200, roofs 250, sky 300, labels 400. */
    layer(z: number): Layer;
    onFrame(run: (ms: number, view: View) => void): void;
    /** Pixels from the centre of the screen: what to give to a sprite. Never give world coordinates to Pixi. */
    toScreen(at: Vec): Vec;
    /**
     * Light of this frame, in tiles: call it from `onFrame` as long as it burns. What the map and the structures give by
     * their `light` is already there, and the lamp of each player too.
     */
    light(at: Vec, tiles: number, /** 0..1 */ strength?: number): void;
    /** What a player carries to see with. Undefined: as the others say, or the lamp everybody has. The last one to answer wins. */
    lamp(of: (player: ClientEntity) => { tiles: number; /** 0..1 */ strength: number } | undefined): void;
    /** Roofs a lot draws itself, by tile `x,y`: light stops at those that are shut, rain at those that are lifted. Call it when they change. */
    roofed(shut: ReadonlySet<string>, under: readonly Vec[]): void;
    /** Debris, sparks, splashes. Nothing with reduced motion. */
    burst(at: Vec, burst: Burst): void;
    /** Pushes the camera by so many pixels, 3 at most, and lets it come back: the weight of a blow. Nothing with reduced motion. */
    push(x: number, y: number): void;
    /** A body takes a blow: it lights up and stays still for so many ms, 120 at most. Nothing with reduced motion. */
    strike(id: number, ms: number): void;
    /** Place under a point of the page (`clientX`, `clientY`), on the level of the player. */
    toWorld(client: Vec): Pos;
    /** Place under the mouse, or where a finger last touched: aiming, preview of a building. Undefined until then. */
    pointer(): Pos | undefined;
    /**
     * Draws the entities of a kind that `when` accepts, all by default. Return what to put in the entities layer; the scene places it.
     * The last one registered that accepts an entity wins, so several lots share `structure` and `npc`: always give `when`, on
     * what does not change (`def`): it is asked once, when the entity comes into view.
     */
    draw(kind: EntityKind, renderer: { create(entity: ClientEntity): Layer; update?(view: Layer, entity: ClientEntity, ms: number): void }, when?: (entity: ClientEntity) => boolean): void;
  };
  readonly sprites: {
    /**
     * Never fails: an unknown key gives a placeholder. One tile is 32 pixels; a drawing may be larger, it stands on the
     * bottom of its frame. Keys: `<collection>.<key>` of the content; `<key>.top` for a wall that goes on towards the
     * viewer; `player.<down|up|side>.<0-3>`, side looking right, 1 and 3 a foot forward; `fx.roof`, `fx.roof-ridge`,
     * `fx.roof-edge` (left) and `fx.roof-eave` (over the front wall); `<door>.back` and `<door>.side` (left), its porch over the
     * roof; `fx.rain`, `fx.snow`, and `~1` for the far ones; `fx.footprint`, `fx.footprint.side`, light, for they take the
     * colour of the ground.
     */
    get(key: string): Texture;
    /** Lot F gives its atlas here; the last one to answer wins. Call it again with the same function when its drawings change. */
    provide(find: (key: string) => Texture | undefined): void;
    /** Lot F: a player with what he wears and holds, at each image; `step` is one of four, 0 standing. */
    people(draw: (entity: ClientEntity, way: 'down' | 'up' | 'left' | 'right', step: number, ms: number) => Texture): void;
    /** The colour of a ground at this time of the year, from its key and its own colour. Call `provide` again when it changes. */
    grounds(color: (key: string, color: number) => number): void;
    /** The same drawing in the interface: `<canvas ref={(c) => c && ctx.sprites.paint(c, 'items.wood')} />`. */
    paint(canvas: HTMLCanvasElement, key: string): void;
  };
  readonly sound: Sound;
};
