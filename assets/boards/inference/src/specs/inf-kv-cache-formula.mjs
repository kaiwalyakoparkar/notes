// The KV cache formula, one factor per box, with Llama-3.1-8B numbers.
const els = [{ type: 'title', text: 'KV cache bytes, one factor at a time' }];
const f = [
  { t: '2', s: 'K and V', c: 'pink' },
  { t: '32', s: 'layers', c: 'blue' },
  { t: '8', s: 'KV heads', c: 'green' },
  { t: '128', s: 'head_dim', c: 'orange' },
  { t: '2 B', s: 'BF16 value', c: 'purple' },
  { t: 'tokens', s: 'context', c: 'teal' },
  { t: 'users', s: 'batch', c: 'yellow' },
];
const W = 200, G = 60, x0 = 75;
f.forEach((e, i) => {
  const x = x0 + i * (W + G);
  els.push({ type: 'box', x, y: 200, w: W, h: 130, color: e.c, text: e.t, textColor: e.c, size: 44, bold: true });
  els.push({ type: 'text', x: x + W / 2, y: 370, align: 'center', size: 28, color: e.c, text: e.s });
  if (i < f.length - 1) els.push({ type: 'text', x: x + W + G / 2, y: 265, align: 'center', size: 44, color: 'white', text: '×' });
});
els.push({ type: 'text', x: 960, y: 460, align: 'center', size: 34, color: 'white', text: '2 × 32 × 8 × 128 × 2 bytes  =  131,072 bytes  =  128 KiB per token' });
els.push({ type: 'line', x1: 60, y1: 520, x2: 1860, y2: 520, color: 'grey', dashed: true });
// growth bars
const bars = [
  { ctx: '4k tokens', gb: 0.5, label: '0.5 GiB' },
  { ctx: '32k tokens', gb: 4, label: '4 GiB' },
  { ctx: '128k tokens', gb: 16, label: '16 GiB  = the weights again' },
];
els.push({ type: 'text', x: 80, y: 575, size: 30, color: 'yellow', font: 'hand', text: 'One user of Llama-3.1-8B (weights are 16 GB):' });
bars.forEach((b, i) => {
  const y = 625 + i * 85;
  els.push({ type: 'text', x: 80, y: y + 30, size: 28, color: 'white', text: b.ctx });
  els.push({ type: 'box', x: 300, y, w: Math.max(30, b.gb * 60), h: 60, color: 'teal', fill: 'hachure', hachureGap: 10, rounded: false });
  els.push({ type: 'text', x: 320 + Math.max(30, b.gb * 60), y: y + 30, size: 28, color: 'teal', text: b.label });
});
els.push({ type: 'text', x: 960, y: 910, align: 'center', size: 28, color: 'grey', text: 'Grows linearly with tokens and with users. FP8 KV cache halves every number.' });
export default { height: 960, elements: els };
