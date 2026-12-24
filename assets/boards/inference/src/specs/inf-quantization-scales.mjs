// Scale granularity: per-tensor vs per-channel vs group-wise
const els = [{ type: 'title', text: 'One scale for how many weights?' }];
const panels = [
  { x: 70, t: 'Per-tensor', s: '1 scale for the whole matrix', c: 'pink', mode: 'tensor' },
  { x: 690, t: 'Per-channel', s: '1 scale per output row', c: 'blue', mode: 'row' },
  { x: 1310, t: 'Group-wise (g = 128)', s: '1 scale per 128 weights in a row', c: 'green', mode: 'group' },
];
const rowsN = 6, colsN = 8, cw = 62, ch = 50;
const rowCols = ['blue', 'teal', 'purple', 'orange', 'yellow', 'pink'];
for (const p of panels) {
  els.push({ type: 'text', x: p.x, y: 160, text: p.t, color: p.c, font: 'hand', size: 38 });
  els.push({ type: 'text', x: p.x, y: 205, text: p.s, color: 'white', size: 24 });
  const gy = 250;
  if (p.mode === 'tensor') els.push({ type: 'box', x: p.x - 8, y: gy - 8, w: colsN * cw + 16, h: rowsN * ch + 16, color: 'pink', fill: 'hachure', hachureGap: 16, rounded: false });
  for (let r = 0; r < rowsN; r++) {
    if (p.mode === 'row') els.push({ type: 'box', x: p.x - 4, y: gy + r * ch + 3, w: colsN * cw + 8, h: ch - 6, color: rowCols[r], fill: 'hachure', hachureGap: 14, rounded: false });
    if (p.mode === 'group') for (let g = 0; g < 2; g++) els.push({ type: 'box', x: p.x + g * 4 * cw + 3, y: gy + r * ch + 4, w: 4 * cw - 6, h: ch - 8, color: (r + g) % 2 ? 'green' : 'teal', fill: 'hachure', hachureGap: 14, rounded: false });
  }
  if (p.mode === 'tensor') els.push({ type: 'circle', cx: p.x + 5.5 * cw, cy: gy + 2.5 * ch, d: 70, color: 'red', fill: 'solid', fillColor: '#000', text: '9.7', size: 26, bold: true, textColor: 'red' });
  els.push({ type: 'text', x: p.x, y: gy + rowsN * ch + 50, text: p.mode === 'tensor' ? 'one outlier (9.7) sets the step\nfor everyone: 0.02 rounds to 0' : p.mode === 'row' ? 'an outlier only hurts its own row;\nstandard for INT8 / FP8 weights' : 'each block of 128 gets its own scale;\nstandard for INT4 (GPTQ, AWQ)', color: p.mode === 'tensor' ? 'red' : 'white', size: 24 });
  els.push({ type: 'text', x: p.x, y: gy + rowsN * ch + 130, text: p.mode === 'tensor' ? 'extra memory: ~0' : p.mode === 'row' ? 'extra memory: tiny' : 'extra memory: 16 bits / 128\n= +0.125 bits per weight', color: 'grey', size: 22 });
}
els.push({ type: 'line', x1: 60, y1: 790, x2: 1860, y2: 790, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 840, text: 'stored:  q = round(w / scale) + zero', color: 'yellow', size: 32, bold: true });
els.push({ type: 'text', x: 900, y: 840, text: 'used:  w ≈ scale × (q − zero)', color: 'yellow', size: 32, bold: true });
els.push({ type: 'text', x: 60, y: 900, text: 'scale = the size of one step.  zero-point = which integer means 0.0 (asymmetric INT4 uses 0..15, zero ≈ 8).', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 950, text: 'Smaller groups = smaller steps = less rounding error, but more scales to store and read.', color: 'grey', size: 26 });
export default { height: 1000, elements: els };
