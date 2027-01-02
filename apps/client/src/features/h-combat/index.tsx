import { content } from '@bml/content';
import { FLAG, type ServerMessages, type Vec, distance } from '@bml/shared';
import { THROWN, ahead, dirOf, weaponOf } from '@bml/shared/rules/h-combat/index';
import { signal } from '@preact/signals';
import type { ClientFeature } from '../../core/api.ts';
import { Icon } from '../../core/kit.tsx';
import { type Body, aim } from './aim.ts';
import { effects, mobOf, radiusOf } from './fx.ts';
import { shop } from './shop.tsx';
import { en, fr } from './texts.ts';
import './style.css';

const FIST = 'M5 11V8.5h3.5M8.5 11V6.5H12V11M12 7h3.5v4M15.5 8.5H19V15l-3 5H9l-4-5v-4h9';
const GUARD = 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z';
const LOAD = 'M5 12a7 7 0 1 0 2-5M7 3v4h4';
const LOW = 'M4 20h16M7 16l2-5 6-1 2 6M15 6.5a2 2 0 1 0 .1 0';
/** A press that comes a little early is not lost. */
const EARLY_MS = 260;
const WORD_MS = 2600;
/** Further than the hand: below that, a tap on the ground is for doors and plants. */
const HAND_TILES = 2.5;

export const feature: ClientFeature = {
  i18n: { fr, en },
  setup(ctx) {
    const { t, state, sound } = ctx;
    const fx = effects(ctx);
    shop(ctx);
    const ammo = signal<ServerMessages['combat.ammo']>({ loaded: 0, capacity: 0, reserve: 0, reloadUntil: 0 });
    const shield = signal<ServerMessages['protection']>({ beginnerUntil: 0, invulnerableUntil: 0, combatUntil: 0 });
    /** A refusal, next to the thumb. `n`: the same words twice are two refusals. */
    const word = signal<{ text: string; n: number } | undefined>(undefined);
    /** The last blow: it empties the button, which fills again. */
    const blow = signal({ n: 0, ms: 0 });
    const held = signal(0);
    /** Shown at once, then as the server says: both outlive a page, and a blow lowers a guard. */
    const low = signal(false);
    const guarding = signal(false);
    let told = 0;
    const boss = signal<{ id: number; def: number; share: number; phase: number } | undefined>(undefined);
    /** Once a second. */
    const clock = signal(0);
    const crowd = signal(false);
    const hurt = signal(0);

    const weapon = () => {
      // A flask in hand leaves the fists.
      const some = content.items.byId(held.value);
      const item = some?.weapon || some?.tool ? some : undefined;
      const thrown = item && THROWN[item.key];
      const ranged = item?.weapon?.ranged;
      return { item, kind: thrown ? ('throw' as const) : ranged ? ('shoot' as const) : ('strike' as const), use: thrown || ranged ? item!.weapon! : weaponOf(item) };
    };
    const { me } = fx;
    const able = (): boolean => {
      const e = me();
      return !!e && state.playing.peek() && e.comps.hp?.now !== 0 && !((e.comps.flags ?? 0) & (FLAG.dead | FLAG.stunned | FLAG.sleeping)) && e.comps.ride?.seat !== 0;
    };

    // ---- Aiming ---------------------------------------------------------------------------------------------------------
    /** Walks that way, or looked there last. */
    let facing = 64;
    let last: Vec | undefined;
    /** The mouse points; a finger does not stay. */
    let mouse = false;
    addEventListener('pointermove', (e) => (mouse = e.pointerType === 'mouse'));
    addEventListener('pointerdown', (e) => (mouse = e.pointerType === 'mouse'));
    const bodies = (): Body[] => [...state.entities.values()].flatMap((e) => {
      if (e.id === me()?.id || e.comps.hp?.now === 0 || (e.comps.flags ?? 0) & FLAG.dead) return [];
      if (e.kind === 'mob') return [{ id: e.id, at: e.shown, radius: radiusOf(e) }];
      return e.kind === 'player' || e.kind === 'animal' ? [{ id: e.id, at: e.shown, radius: 0.35, spared: true }] : [];
    });
    function sight(): ReturnType<typeof aim> & { range: number } {
      const { kind, use } = weapon();
      const here = me()!.shown;
      const point = kind !== 'strike' && mouse ? ctx.scene.pointer() : undefined;
      const range = use.range;
      const found = aim(here, point ? dirOf(here, point) : facing, range, bodies(), { pointed: !!point, ...(use.ranged && { speed: use.ranged.speed }) });
      return { ...found, range, ...(!found.at && point && { at: point }) };
    }

    // ---- Striking -------------------------------------------------------------------------------------------------------
    let ready = 0;
    let pressed = false;
    let wanted = 0;
    function strike(at?: Vec): void {
      if (!able()) return;
      const t0 = performance.now();
      if (t0 < ready) return void (wanted = t0);
      wanted = 0;
      const { item, kind, use } = weapon();
      const here = me()!.shown;
      const seen = at ? { dir: dirOf(here, at), at } : sight();
      const { dir } = seen;
      if (kind === 'shoot') {
        if (state.now() < ammo.peek().reloadUntil) return;
        // Nothing to fire: the hand learns it at once, the server says why.
        if (ammo.peek().capacity && !ammo.peek().loaded) {
          ready = t0 + 400;
          sound.cue('combat.empty');
          return ctx.send('attack.ranged', { dir });
        }
      }
      if (kind === 'throw') {
        const box = [...state.containers.peek().values()].find((c) => c.kind === 'hotbar' && c.entity === undefined);
        const slot = state.hold.peek();
        if (!box || box.slots[slot]?.item !== item!.id) return;
        const far = seen.at ? Math.min(distance(here, seen.at), use.range) : Math.min(5, use.range);
        const to = ahead(here, dir, far);
        ctx.send('inv.useAt', { container: box.id, slot, x: Math.floor(to.x), y: Math.floor(to.y) });
      } else ctx.send(kind === 'shoot' ? 'attack.ranged' : 'attack.melee', { dir });
      ready = t0 + use.cooldownMs;
      guarding.value = false;
      blow.value = { n: blow.peek().n + 1, ms: use.cooldownMs };
      // The arm goes up before the server has answered: it will give the same number to this blow.
      const e = me()!;
      e.comps.act = { kind: kind === 'shoot' ? 'shoot' : kind === 'throw' ? 'cast' : 'swing', seq: ((e.comps.act?.seq ?? 0) + 1) & 255, dir };
      if (kind === 'strike') {
        fx.swing(e, dir);
        sound.cue('combat.swing', { at: here, material: item?.key ?? 'hand' });
      } else ctx.scene.push(-Math.cos((dir / 128) * Math.PI) * 1.5, -Math.sin((dir / 128) * Math.PI) * 1.5);
    }
    const press = (): void => {
      pressed = true;
      strike();
    };
    const release = (): void => void (pressed = false);
    function guard(on: boolean): void {
      if (on === guarding.peek() || (on && (!able() || weapon().kind !== 'strike' || !weapon().item))) return;
      guarding.value = on;
      ctx.send('attack.block', { on });
      if (on) sound.cue('combat.guard');
    }
    const sneak = (): void => void (able() && ctx.send('sneak', { on: (low.value = !low.peek()) }));
    const reload = (): void => void (able() && ctx.send('reload', {}));

    ctx.keys.bind('Space', 'fight.keys.strike', press, release);
    ctx.keys.bind('KeyV', 'fight.keys.block', () => guard(true), () => guard(false));
    ctx.keys.bind('KeyC', 'fight.keys.sneak', sneak);
    ctx.keys.bind('KeyX', 'fight.keys.reload', reload);
    addEventListener('blur', () => (release(), guard(false)));
    // After a click the button would keep the space bar for itself. The Tab key still gives it back.
    addEventListener('click', (e) => void (e.detail && e.target instanceof Element && e.target.closest<HTMLElement>('.hud-play button')?.blur()));

    ctx.onTap(20, (at, entity) => {
      const { kind } = weapon();
      if (!able()) return false;
      if (entity?.kind === 'mob') return strike(entity.shown), true;
      // What is thrown goes where one points; an arrow too, but not at the door one wants to open.
      if (kind === 'throw' || (kind === 'shoot' && mouse && !entity && distance(me()!.shown, at) > HAND_TILES)) return strike(at), true;
      return false;
    });
    ctx.actions((e) => (e.kind === 'corpse' && (content.mobs.byId(e.def) || content.bosses.byId(e.def)) ? [{ label: 'corpse.search', run: () => (ctx.send('container.open', { entity: e.id }), ctx.ui.open('bag')) }] : []));

    // ---- What the server says --------------------------------------------------------------------------------------------
    ctx.on('combat.ammo', (m) => {
      if (m.reloadUntil > state.now()) sound.cue('combat.reload', { material: content.items.byId(held.peek())?.weapon?.ranged?.ammo ?? 'battery' });
      ammo.value = m;
    });
    ctx.on('protection', (m) => void (shield.value = m));
    ctx.on('combat.hit', ({ target, amount, kind, critical, lethal }) => {
      if (target !== me()?.id) return fx.landed(target, amount, critical, lethal);
      fx.suffered(amount, kind);
      if (amount >= 4) hurt.value++;
    });
    ctx.on('combat.refused', ({ text }) => {
      const mine = { text: ctx.text(text), n: (word.peek()?.n ?? 0) + 1 };
      word.value = mine;
      sound.cue('combat.refused');
      setTimeout(() => word.peek() === mine && (word.value = undefined), WORD_MS);
    });

    // ---- Each image: what one holds, where one looks, who is there --------------------------------------------------------
    let looked = 0;
    ctx.scene.onFrame(() => {
      const e = me();
      const at = performance.now();
      if (!e) return;
      const flags = (e.comps.flags ?? 0) & (FLAG.sneaking | FLAG.guarding);
      if (flags !== told) [told, low.value, guarding.value] = [flags, !!(flags & FLAG.sneaking), !!(flags & FLAG.guarding)];
      if (held.peek() !== (e.comps.held ?? 0)) {
        held.value = e.comps.held ?? 0;
        ready = Math.min(ready, at + 250);
        guard(false);
        if (weapon().kind !== 'shoot') ammo.value = { loaded: 0, capacity: 0, reserve: 0, reloadUntil: 0 };
      }
      if (last && distance(last, e.shown) > 0.02) facing = dirOf(last, e.shown);
      if (!last || distance(last, e.shown) > 0.02) last = { ...e.shown };
      if ((pressed || (wanted && at - wanted < EARLY_MS)) && at >= ready) strike();
      if (at - looked < 100) return;
      looked = at;

      const mobs = [...state.entities.values()].filter((x) => x.kind === 'mob' && x.comps.pos?.level === e.comps.pos?.level);
      const range = weapon().use.range;
      // Who would take the blow is named before it is given: with something in hand, or close enough to touch.
      const found = able() ? sight() : undefined;
      fx.aimAt(found?.id !== undefined && distance(e.shown, state.entities.get(found.id)?.shown ?? e.shown) <= Math.max(range, 2) + 0.8 ? found.id : undefined);
      const big = mobs.find((x) => content.bosses.byId(x.def) && x.comps.mood !== 'sleeping' && distance(x.shown, e.shown) < content.bosses.byId(x.def)!.arena.radius + 6);
      const now = big && { id: big.id, def: big.def, share: (big.comps.hp?.now ?? 0) / (big.comps.hp?.max || 1), phase: big.comps.level ?? 0 };
      if (JSON.stringify(now) !== JSON.stringify(boss.peek())) boss.value = now;
      const near = Math.min(...mobs.filter((x) => ['chasing', 'attacking', 'winding', 'enraged', 'alert'].includes(x.comps.mood ?? '') && mobOf(x)).map((x) => distance(x.shown, e.shown)));
      sound.describe({ danger: Math.round(Math.max(1 - near / 16, 0) * 10) / 10, combat: !!((e.comps.flags ?? 0) & FLAG.inCombat), boss: now && content.bosses.byId(now.def)?.key });
      const others = [...state.entities.values()].some((x) => x.kind === 'player' && x.id !== e.id && distance(x.shown, e.shown) < 14);
      if (crowd.peek() !== others) crowd.value = others;
      if (Math.floor(at / 1000) !== clock.peek()) clock.value = Math.floor(at / 1000);
    });

    // ---- On the screen ---------------------------------------------------------------------------------------------------
    const Hands = () => {
      const { item, kind } = weapon();
      const { loaded, capacity, reserve, reloadUntil } = ammo.value;
      const { n, ms } = blow.value;
      void clock.value;
      const loading = Math.max(reloadUntil - state.now(), 0);
      const left = capacity ? t('fight.ammo', { loaded, reserve }) : reserve ? t('fight.reserve', { reserve }) : undefined;
      const hold = (down: () => void, up: () => void) => ({
        onPointerDown: (e: PointerEvent) => {
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
          down();
        },
        onPointerUp: up,
        onPointerCancel: up,
        onContextMenu: (e: Event) => e.preventDefault(),
      });
      return (
        <div class="fight" role="group" aria-label={t('fight.title')}>
          <p class="fight-word" role="status">{word.value && <span key={word.value.n}>{word.value.text}</span>}</p>
          <div class="fight-side">
            {loaded < capacity && !loading && (reserve > 0 || kind === 'strike') && (
              <button type="button" class="fight-button" onClick={reload}>
                <Icon path={LOAD} />
                <span>{t('fight.reload')}</span>
              </button>
            )}
            {kind === 'strike' && item && (
              <button type="button" class="fight-button" aria-pressed={guarding.value} {...hold(() => guard(true), () => guard(false))}>
                <Icon path={GUARD} />
                <span>{t('fight.block')}</span>
              </button>
            )}
            <button type="button" class="fight-button" aria-pressed={low.value} onClick={sneak}>
              <Icon path={LOW} />
              <span>{t('fight.sneak')}</span>
            </button>
          </div>
          <button
            type="button"
            class="fight-button fight-main"
            aria-description={left}
            {...hold(press, release)}
            // From the keyboard, or a voice: one press, one blow.
            onClick={(e) => e.detail === 0 && strike()}
          >
            {loading > 0 ? <i class="fight-wait" key={`r${reloadUntil}`} style={{ animationDuration: `${loading}ms` }} /> : ms > 0 && <i class="fight-wait" key={n} style={{ animationDuration: `${ms}ms` }} />}
            {item ? <canvas key={item.id} aria-hidden="true" ref={(c) => void (c && ctx.sprites.paint(c, item.sprite ?? `items.${item.key}`))} /> : <Icon path={FIST} />}
            <span>{t(loading > 0 ? 'fight.reloading' : `fight.${kind}`)}</span>
            {left && <b aria-hidden="true">{capacity ? `${loaded}/${reserve}` : reserve}</b>}
          </button>
        </div>
      );
    };
    const Shield = () => {
      void clock.value;
      const now = state.now();
      const { beginnerUntil, invulnerableUntil, combatUntil } = shield.value;
      const seconds = (until: number): number => Math.ceil((until - now) / 1000);
      // Said when it matters: somebody is there.
      const line = now < invulnerableUntil ? t('fight.untouchable', { seconds: seconds(invulnerableUntil) }) : now < combatUntil && state.me.value && (state.me.value.comps.flags ?? 0) & FLAG.inCombat ? t('fight.busy', { seconds: seconds(combatUntil) }) : now < beginnerUntil && crowd.value ? t('fight.beginner', { hours: Math.ceil((beginnerUntil - now) / 3_600_000) }) : '';
      return line ? <p class="fight-shield">{line}</p> : null;
    };
    const Boss = () => {
      const b = boss.value;
      const def = b && content.bosses.byId(b.def);
      if (!b || !def) return null;
      const cuts = def.phases.map((p) => p.below).filter((x) => x < 1);
      return (
        <div class="boss">
          <p>{ctx.name(def)}</p>
          <div class="boss-rule" role="meter" aria-label={t('boss.health', { boss: ctx.name(def) })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.ceil(b.share * 100)} aria-valuetext={`${Math.ceil(b.share * 100)} %, ${t('fight.phase', { n: b.phase + 1, all: def.phases.length })}`}>
            <i style={{ width: `${b.share * 100}%` }} />
            {cuts.map((c) => (
              <b key={c} style={{ left: `${c * 100}%` }} />
            ))}
          </div>
        </div>
      );
    };
    const Hurt = () => (hurt.value ? <i class="fight-hurt" key={hurt.value} aria-hidden="true" /> : null);
    ctx.ui.hud('bottomRight', { order: 90, component: Hands });
    ctx.ui.hud('topLeft', { order: 60, component: Shield });
    ctx.ui.hud('centre', { order: 10, component: Boss });
    ctx.ui.hud('centre', { order: 90, component: Hurt });
  },
};
