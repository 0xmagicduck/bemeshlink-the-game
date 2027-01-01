# Interface kit

See it all: `npm run dev`, then `/kit` on the client port (absent from the build). Rules: `docs/DESIGN.md`. Code: `kit.tsx`, `style.css`.

```tsx
import { Button, Crease, Empty, Field, List, Progress, Tabs, createSlots } from '../../core/kit.tsx';

ctx.ui.panel({ id: 'd-radio.contacts', title: 'contacts.title', component: Contacts, icon: '<24 x 24 path>', key: 'KeyC' });
```

| Need | Use |
|---|---|
| A sheet with a title and a close button | `ctx.ui.panel`, which wraps your component. Only the content is yours. |
| A second part in the sheet | `<Crease>` |
| An action | `<Button>`: one `primary` per screen, `danger` for what destroys, `quiet` to back out. Disabled: the label says what is missing. |
| A question before a loss | `if (await ctx.ui.confirm({ title, text, confirm: ctx.t('relay.remove'), danger: true })) …` The verb, never "OK". |
| What just happened | `ctx.ui.toast('info', 'seed.taken')` |
| A text to type, a choice | `<Field label hint error><input /></Field>`: one control inside; the label, the hint and the error are tied to it. |
| People, messages, recipes | `<List label rows empty={<Empty … />} />`: `onSelect` makes a button of the row. |
| Sections | `<Tabs label value={signal} tabs />` |
| How much is left | `<Progress label value max reading low />`: `reading` is what one reads, the bar repeats it. |
| Nothing yet | `<Empty title text>` with at most one button: why, then what to do. |
| Objects to move | `createSlots`, once per panel: every `<Slots>` it gives exchanges with the others. |

```tsx
const { Slots } = createSlots({
  paint: (canvas, stack) => ctx.sprites.paint(canvas, `items.${content.items.byId(stack.item)!.key}`),
  name: (stack) => ctx.name(content.items.byId(stack.item)),
  move: (from, to, stack) => ctx.send('inv.move', { from, to, qty: stack.qty }),
});
<Slots container={bag.id} label={ctx.t('bag.main')} slots={bag.slots} />
```

Given by the kit, do not redo it: focus that goes in and comes back, arrows inside lists, tabs and grids, 44 px targets, safe areas, reduced motion, a name for each slot, toasts that keep above the open sheet. Give sizes in `rem`, so that a text twice as large still fits; colours by their variable (`--sheet`, `--ink`, `--lamp`…), and never `--radio` outside the radio.
