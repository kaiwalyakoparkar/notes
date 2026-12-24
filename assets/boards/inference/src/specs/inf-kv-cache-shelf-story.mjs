// Lesson 2 story board: 128k context per user, Llama-3.1-8B on one H100. Only 3 notebooks fit.
const els = [{ type: 'title', text: 'Sales promised 128k tokens of context. Only 3 users fit.' }];
const X = 80, S = 21, Y = 230, H = 140; // 21 px per GB
const parts = [
  { gb: 16, c: 'pink', t: 'recipe book\n(weights)\n16 GB' },
  { gb: 3, c: 'orange', t: '' },
  { gb: 17.2, c: 'teal', t: "user 1's\nnotebook\n16 GiB" },
  { gb: 17.2, c: 'teal', t: "user 2's\nnotebook\n16 GiB" },
  { gb: 17.2, c: 'teal', t: "user 3's\nnotebook\n16 GiB" },
  { gb: 1.4, c: 'white', t: '' },
  { gb: 8, c: 'grey', t: 'spare\n8 GB' },
];
let x = X;
for (const p of parts) {
  const w = Math.round(p.gb * S);
  els.push({ type: 'box', x, y: Y, w, h: H, color: p.c, fill: p.c === 'white' ? undefined : 'solid', rounded: false, text: p.t, size: 24 });
  x += w;
}
els.push({ type: 'text', x: X, y: 175, size: 26, color: 'grey', text: 'One H100: the shelf holds 80 GB. Llama-3.1-8B.' });
els.push({ type: 'text', x: X + 16 * S + 32, y: Y + H + 30, align: 'center', size: 22, color: 'orange', text: 'overhead ~3 GB' });
els.push({ type: 'text', x: X + Math.round((16 + 3 + 17.2 * 3) * S) - 10, y: Y + H + 30, align: 'right', size: 22, color: 'red', text: 'free ~1.5 GB: not enough for user 4' });
els.push({ type: 'box', x: 1240, y: 450, w: 380, h: 140, color: 'red', dashed: true, text: "user 4's notebook\n16 GiB: no room", textColor: 'red', size: 26 });
els.push({ type: 'arrow', x1: X + Math.round((16 + 3 + 17.2 * 3 + 0.7) * S), y1: 445, x2: X + Math.round((16 + 3 + 17.2 * 3 + 0.7) * S), y2: Y + H + 10, color: 'red', dashed: true });
els.push({ type: 'text', x: 80, y: 500, size: 28, text: 'KV cache per user at 128k tokens = 131,072 × 128 KiB = 16 GiB,' });
els.push({ type: 'text', x: 80, y: 545, size: 28, text: 'the same size as the whole model.' });
els.push({ type: 'line', x1: 60, y1: 640, x2: 1860, y2: 640, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 700, align: 'center', size: 30, bold: true, text: 'The same 53 GB of free shelf space:' });
const rows = [['4k tokens per user', '~98 users', 'green'], ['32k tokens per user', '~12 users', 'orange'], ['128k tokens per user', '~3 users', 'red']];
rows.forEach(([a, b, c], i) => {
  const xx = 220 + i * 520;
  els.push({ type: 'box', x: xx, y: 750, w: 440, h: 110, color: c, text: a + '\n' + b, textColor: c, size: 28 });
});
els.push({ type: 'text', x: 960, y: 915, align: 'center', size: 26, color: 'grey', text: 'The weights did not change. The notebooks (KV cache) decide how many guests you can seat.' });
export default { height: 970, elements: els };
