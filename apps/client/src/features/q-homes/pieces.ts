import { content } from '@bml/content';
import { distance } from '@bml/shared';
import { Container, Sprite, Text, Texture } from 'pixi.js';
import type { ClientContext, ClientEntity } from '../../core/api.ts';
import { defOf } from './model.ts';
import { contours } from './relief.ts';

const ART = 32;
/** From there one reads what is written on a wall. */
const READ_TILES = 3.5;

/** What hangs in the frames, and what furniture is heard doing. */
export function pieces(ctx: ClientContext): void {
  const { sprites, scene, state } = ctx;
  const pictureOf = (e: ClientEntity): string | undefined => {
    const d = e.comps.display;
    if (!d) return undefined;
    if (d.t === 'trophy') return `${content.bosses.byId(d.boss) ? 'bosses' : 'mobs'}.${(content.bosses.byId(d.boss) ?? content.mobs.byId(d.boss))?.key}`;
    if (d.t === 'card') return content.items.byId(d.card.equipment) ? `items.${content.items.byId(d.card.equipment)!.key}` : `structures.${content.structures.byId(d.card.equipment)?.key}`;
    // A line is read on the map itself.
    return d.t === 'text' ? undefined : 'items.paper';
  };
  const reliefs = new Map<number, Texture>();
  function reliefOf(cell: number): Texture {
    let found = reliefs.get(cell);
    if (!found) {
      found = Texture.from(contours(cell, 15, 12));
      found.source.scaleMode = 'nearest';
      reliefs.set(cell, found);
    }
    return found;
  }
  // Same place as the other structures; the picture is pinned in the middle.
  scene.draw('structure', {
    create: () => {
      const body = new Sprite({ anchor: { x: 0.5, y: 1 } });
      body.position.set(0, ART / 2);
      const pinned = new Sprite({ anchor: 0.5 });
      pinned.position.set(0, -ART * 0.2);
      return new Container({ children: [body, pinned] });
    },
    update: (view, e) => {
      const [body, pinned] = view.children as [Sprite, Sprite];
      const { paint } = e.comps;
      const texture = sprites.get(`structures.${defOf(e)!.key}${paint?.tint ? `.paint.${paint.tint}.0` : ''}`);
      if (body.texture !== texture) body.texture = texture;
      const d = e.comps.display;
      const key = pictureOf(e);
      pinned.visible = !!key;
      if (!key) return;
      const picture = d?.t === 'sheet' ? reliefOf(d.cell) : sprites.get(key);
      if (pinned.texture === picture) return;
      pinned.texture = picture;
      pinned.scale.set(Math.min(1, 15 / Math.max(picture.width, picture.height)));
    },
  }, (e) => defOf(e)?.category === 'decor' && defOf(e)?.furniture?.use === 'display');

  // What is written on a wall is read in front of it, as the names of places are on a map.
  const words = new Text({ text: '', resolution: devicePixelRatio, style: { fontFamily: 'Alegreya, Georgia, serif', fontStyle: 'italic', fontSize: 20, fill: '#e0eee6', stroke: { color: '#08212a', width: 4, join: 'round' }, align: 'center', wordWrap: true, wordWrapWidth: 240, breakWords: true } });
  scene.layer(400).addChild(words);
  const playing = new Set<number>();
  scene.onFrame((_ms, view) => {
    let best: ClientEntity | undefined;
    let near = READ_TILES;
    for (const e of state.entities.values()) {
      if (e.kind !== 'structure') continue;
      if (e.comps.display?.t === 'text') {
        const far = distance(e.shown, view.centre);
        if (far < near) [best, near] = [e, far];
      }
      const def = defOf(e);
      if (def?.furniture?.use !== 'play') continue;
      const on = !!e.comps.power?.on && e.comps.power.supplied;
      if (on) {
        playing.add(e.id);
        ctx.sound.sustain(`home.play.${def.key}`, e.id, { at: e.shown });
      } else if (playing.delete(e.id)) ctx.sound.sustain(`home.play.${def.key}`, e.id, undefined);
    }
    for (const id of playing) if (!state.entities.has(id)) playing.delete(id);
    words.visible = !!best;
    if (!best || best.comps.display?.t !== 'text') return;
    if (words.text !== best.comps.display.v) words.text = best.comps.display.v;
    const at = scene.toScreen(best.shown);
    words.position.set(Math.round(at.x - words.width / 2), Math.round(at.y - view.scale * 0.9 - words.height));
  });
}
