// Batch size trade-off: per-user speed falls, system speed rises (Llama-3.1-8B, H100, 2k context, ceilings).
const els = [{ type: 'title', text: 'More guests per pantry trip: the kitchen gets faster, each guest gets slower' }];
const rows = [[1, 205, 205], [8, 184, 1472], [32, 136, 4349], [64, 101, 6450], [128, 66, 8505]];
els.push({ type: 'text', x: 520, y: 165, align: 'center', size: 30, color: 'blue', bold: true, text: 'per-user tokens/s (what one user feels)' });
els.push({ type: 'text', x: 1450, y: 165, align: 'center', size: 30, color: 'green', bold: true, text: 'system tokens/s (what the GPU bill sees)' });
rows.forEach(([b, u, s], i) => {
  const y = 220 + i * 105;
  els.push({ type: 'text', x: 150, y: y + 35, align: 'right', size: 28, text: 'batch ' + b });
  const wu = Math.round(560 * u / 205);
  els.push({ type: 'box', x: 180, y, w: wu, h: 70, color: 'blue', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: 180 + wu + 14, y: y + 35, size: 28, color: 'blue', text: String(u) });
  const ws = Math.max(8, Math.round(640 * s / 8505));
  els.push({ type: 'box', x: 1060, y, w: ws, h: 70, color: 'green', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: 1060 + ws + 14, y: y + 35, size: 28, color: 'green', text: s.toLocaleString('en-US') });
});
els.push({ type: 'line', x1: 960, y1: 200, x2: 960, y2: 740, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 800, align: 'center', size: 28, text: 'From batch 1 to 128: system throughput grows ~40×, per-user speed falls ~3×' });
els.push({ type: 'text', x: 960, y: 845, align: 'center', size: 26, text: '(to batch 256: ~50× and ~5×, but 256 does not fit: ~85 GB > 80 GB).' });
els.push({ type: 'text', x: 960, y: 900, align: 'center', size: 26, color: 'grey', text: 'Llama-3.1-8B BF16 on one H100, 2,048 tokens of context per user. Theoretical ceilings; real engines reach ~50-80%.' });
export default { height: 950, elements: els };
