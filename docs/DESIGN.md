# Design direction

Binding for every lot with something visible or playable. Reference: [design/reference.html](design/reference.html) (`?s=play`, `?s=radio`, `?s=bag`) and its captures at 390 and 1440. Match its level; do not copy its code, which is a picture.

## Point of view

A staff map read at night by lamplight. The player holds a map, not a dashboard. **The interface is earned too**: a readout exists because the character owns the object that gives it.

| Object | What it adds to the screen |
|---|---|
| nothing | vital signs, hands, the ground around you |
| watch | the time |
| thermometer, barometer | temperature, weather to come |
| compass, map case | direction, then the sheets you walked |
| receiver | the dial |
| mesh companion | contacts, routes drawn on the map |

Vital signs, warnings, settings, help and safety tools are never gated. A vital sign shows only when it is not full, and always in the character screen.

## The one bold element: the dial

A graduated ruler along the bottom edge, tuned with the thumb, where signals rise in red. It is absent before the first receiver: its arrival is a moment. Everything else stays quiet. Arrow keys tune it; it is a labelled slider for a screen reader.

## Colour

| Token | Value | Use |
|---|---|---|
| `deep` | `#08212a` | dial, wells, text shadow |
| `ink` | `#0c2b33` | page, controls on the map |
| `sheet` | `#123b42` | panels |
| `raise` | `#1f565b` | selection |
| `contour` | `#4f8f88` | contours, field edge |
| `muted` | `#9dbdb4` | secondary text |
| `text` | `#e0eee6` | text |
| `lamp` | `#f2b65c` | warm light, primary action, selection mark |
| `radio` | `#e11d48` | radio only |
| `hurt` | `#e9805a` | damage, shortage, destructive action |

Red on these inks reaches about 3:1: marks and lines only, never small text. White on red is fine. State is never carried by colour alone.

World light: night is a cool multiply, light is warm and added, quantised with an ordered dither. No smooth radial glow, no concentric rings. Contours must stay readable at the darkest hour.

## Type

- **B612** (drawn for cockpit displays): interface and figures. 15 px base, 13 px minimum, 20 to 22 px readings, bold for names and actions.
- **Alegreya**: names of places, sheets and objects. Italic for water and relief, roman for settlements, as on printed maps. 25 px titles.
- Self-hosted. No monospace, no capitals for labels, no third family.

## Surfaces

- A panel is an unfolded map sheet: from the bottom on a phone, full height on the left on a computer, flush with the edges. Parts are separated by a **crease** (short shading), not by lines or cards in cards. The world stays visible and alive.
- HUD sits on the map without a box; only controls have a ground.
- Corners: 0 on sheets, 2 to 3 px on controls. Shadows only under a sheet.
- One lamp-coloured action per screen. Transmitting is red. Anything else is plain.
- Touch targets 44 px minimum, 48 to 76 px for play actions, in thumb reach. Nothing overlaps the HUD corners.
- Never: pills, gradients as decoration, glass, glow, emoji, dot-joined metadata, arrows after labels, generic icon fonts.

## Words

Say what happens, in the player's terms: "Émettre", "Miner", "Il manque un cristal de galène". Give the next step with a refusal ("Dans les roches sombres des versants"). Sentence case. No lore in a button, no exclamation marks, no congratulating.

## Motion and feel

- An action answers within 50 ms locally (pose, sound, mark), then the server confirms. A refusal is shown where the thumb is.
- Sheets open in 180 ms, close in 120 ms. Gathering and hits have weight: 2 to 3 frames of anticipation, a held frame on contact, debris, a small camera push. No screen shake beyond 3 px, none with reduced motion.
- The message that travels hop by hop is the only orchestrated animation of the game. It deserves the time it takes.

## Game design

1. **Loop.** Minute: read the ground, gather, take shelter. Hour: reach the next thing to hear. Week: become a link others depend on.
2. **Silence is content.** Loneliness must be felt before the first voice. Do not fill it with notifications, quest markers or daily rewards.
3. **Every radio step changes what you can do with people**, not a number: hear, answer, be relayed, relay others, leave messages, cross a continent.
4. **Degradation is legible.** Voice loses words as the signal weakens; mesh packets arrive whole or fail, and the player sees at which hop and why (relief, power, distance, airtime).
5. **The ground matters.** A hill is a better antenna site, a valley a better hideout. The best site is visible and risky. Contours are information, never wallpaper.
6. **Transmitting is a decision**: reach against exposure and energy.
7. **Contact cards.** The first two-way contact with someone gives each a card (fictional callsign, date, distance band, signal, art from their equipment), kept in a logbook. This is the collection of the game: people, not loot. It never reveals a position.
8. **Loss with a story.** Death costs time and a walk, not a week. The cause is always understandable.
9. **Teach by need.** No tutorial text before the player has the problem it solves. One sentence, then the action.
10. **Trade is earned like communication.** Money is an object, the charged cell: energy is the wealth of this world. No global auction house: stalls stand somewhere, offers travel by radio, goods travel by road. A good trader knows the relays and the roads.
11. **No dark patterns.** No real money, no artificial waiting, no streak, no fear of missing out.
12. **A quest is heard, found or asked, never marked.** The story of [STORY.md](STORY.md) advances with the network players build, for everybody at once. The notebook keeps what the character heard; finding the place is the game.

## Quality gate

A lot with an interface is not merged until the orchestrator has looked at its captures at 390×844 and 1440×900, with real content, long French text, empty and error states, and answers yes to all:

1. Could this screen belong only to this game?
2. Is the first thing seen the thing the player needs?
3. Can it be done with one thumb, and with the keyboard alone?
4. Is each word, mark and colour useful? Remove one thing, then look again.
5. Does it hold next to the reference captures?
6. Was it played, not only photographed?
