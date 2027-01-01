# The atlas

Every drawing of the game is made by code in this folder. No image is edited by hand, none comes from outside.

```
node tools/f-art/atlas.ts                                   writes atlas.png and atlas.json into apps/client/src/features/f-art (commit both)
node tools/f-art/sheets.ts <folder> [pattern] [scale] [bg]  contact sheets, to look at what you draw
npx vitest run --project unit tools/f-art                   every key has a drawing, no two alike, the committed atlas is up to date
```

After a merge conflict in the two generated files: take either side, run the first command, commit.

## Add yours (lots P, Q, R and after)

Write `tools/<lot>/sprites.ts`. The script finds it by itself.

```ts
import { type Sprites } from '../f-art/book.ts';
import { piece } from '../f-art/scenery.ts';

export const SPRITES: Sprites = {
  'items.pit-prop': piece(32, 32, (g) => void g.over((g) => g.b(12, 3, 7, 26, 'wood', 3)).f(14, 5, 1, 22, 'wood', 5), false),
  'structures.mine-cart': piece(40, 30, (g) => void g.b(4, 8, 32, 14, 'steel', 3).e(11, 24, 4, 4, 'coal', 2, 4).e(29, 24, 4, 4, 'coal', 2, 4)),
};
```

`piece(width, height, paint, shadow)`: the drawing stands on the bottom of its frame, its outline and its shadow are added; `false` for an item or a flat thing. A mark on a ground (`grounds.*`) gets neither outline nor shadow. `{ ...piece(...), vent: [x, y] }` is the mouth of its chimney, in pixels of the drawing: it smokes from there when it works. Colours are a ramp of the palette (`RAMPS` in `@bml/shared/rules/f-art/index`) and a tone from 0, the outline, to 5, the glint. Light comes from the top left. The tools of the pencil are the methods of `Pic` in `draw.ts`.

One tile is 32 pixels, a person about 40 high. An item fills a 32 x 32 slot. A key already drawn stops the script.

## Keys

`<collection>.<key>` of the content. The client adds what it knows, and falls back on the plain key:

| After the key | For |
|---|---|
| `@spring`, `@autumn`, `@winter` | season; the plain key is summer |
| `~1`, `~2`... | other drawings of the same thing, chosen by place (objects, grounds, roofs) or by coat (animals) |
| `.top` | a wall or a fence that goes on towards the viewer |
| `.r` | a structure turned by a quarter |
| `.open` | a door, a window, an armed trap |
| `.back`, `.side` | a door on the far or the left side of a house: its porch, laid over the roof |
| `.rare` | a ground: one tile in 300, like a manhole |
| `.on.0`, `.on.1`... | a machine that works, a fire that burns: the frames turn |
| `.0`, `.1`... | stages of a crop; the plain key is ripe |
| `.rest`, `.walk.1` to `.3`, `.attack.0`, `.attack.1`, `.dead`, then `.l` | creatures; `.l` looks left, drawn apart so that the light stays where it is. `turned()` in `creatures.ts` makes them all |
| `grounds.<key>`, or `.h` and `.v` | small marks scattered on a ground, or a tile that follows its line |

`small.<key>` (an item on the ground or in a hand) is made from `items.<key>`. People are put together in the client from the parts `p.*`, and `held.*`. What is worn is drawn in `people.ts` of this folder, not in `SPRITES`, for every pose and way: a bag is an entry of `BAGS` (`p.back.<key>.<way>`), an armour set is one of each of `COATS`, `LEGS`, `FEET`, `GLOVES` and `HEADS` under the key of the set, and its ramp in `SET_CLOTH` (`packages/shared/src/rules/f-art`). A tool seen in a hand is in `TOOLS` of `gear.ts`; without it, the small icon is carried. Ask lot F, or add the entry and say so; somebody the server only names is dressed in `features/f-art/cast.ts`.

In a slot, `ctx.sprites.paint(canvas, 'items.<key>.<tint>')` shows a dyed piece; `small.<key>.<tint>` is the same on the ground. `fx.roof-thing` and its variants stand on wide roofs. Signs for the interface: `ui.*`, `skills.*`, `tiers.*`, 24 x 24, shown with the same function.

Smoke, sparks, rain, snow, splashes and footprints are `fx.*`. The colour of a ground by season is in `features/f-art/seasons.ts`.

## When something is missing

The test names the key. In the game, a purple tile with a question mark stands in its place.
