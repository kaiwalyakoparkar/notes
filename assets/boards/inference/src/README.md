# Inference boards: source

Each `specs/<name>.mjs` renders to `../<name>.png` (hand-drawn style, black background, 1920 px wide).

```sh
cd assets/boards/inference/src
node render.mjs specs/inf-kv-cache.mjs   # one board
node render.mjs                          # all boards
```

Needs Google Chrome in `/Applications` (or set `CHROME=/path/to/chrome`). No npm install: `vendor/` holds rough.js, Virgil and Nunito.

## Spec format

```js
// specs/inf-example.mjs  (plain JS: loops and helper functions are fine)
export default {
  height: 900,               // width is 1920 unless you set it
  elements: [
    { type: 'title', text: 'Prefill vs decode' },                         // yellow, hand font, centred at y=70
    { type: 'text', x: 60, y: 180, text: 'Line one\nLine two', color: 'blue', size: 32 },
    { type: 'box', x: 60, y: 220, w: 300, h: 140, text: 'GPU', color: 'pink', fill: 'hachure' },
    { type: 'circle', cx: 900, cy: 300, d: 160, text: 'KV', color: 'green' },
    { type: 'arrow', x1: 360, y1: 290, x2: 820, y2: 290, color: 'pink', label: 'reads weights' },
    { type: 'arrow', x1: 360, y1: 330, x2: 820, y2: 330, via: [590, 420], dashed: true, both: true },
    { type: 'line', x1: 40, y1: 500, x2: 1880, y2: 500, color: 'grey', dashed: true },
  ],
};
```

| Field | Meaning |
|---|---|
| `color` | `yellow` `blue` `green` `pink` `white` `orange` `purple` `red` `grey` `teal`, or any CSS colour |
| `text` | `\n` makes a new line. Text is centred inside boxes and circles |
| `font` | `clean` (default, for sentences) or `hand` (titles, short labels, arrow labels default to hand) |
| `size`, `bold`, `textColor` | text size in px (default 30), bold weight, text colour different from the stroke |
| `fill` | `hachure` (sketchy diagonal lines) or `solid`; `fillColor` to change it |
| `align` | for `text`: `left` (default, x is the left edge), `center`, `right` |
| `rounded: false` | square box corners |
| `via: [x, y]` | curve an arrow through this point |
| `lx`, `ly` | move an arrow label |

House style (same as `assets/boards/ai`): yellow title, one colour per idea, short labels in the hand font, sentences in the clean font, lots of black space.
