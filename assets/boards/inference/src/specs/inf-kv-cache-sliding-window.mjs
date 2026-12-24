// Sliding-window attention: each token looks back only W tokens, so the notebook stops growing.
const els = [{ type: 'title', text: 'Sliding window: the notebook keeps only the last W pages' }];
const n = 16, W = 6, w = 92;
for (let i = 0; i < n; i++) {
  const inWin = i >= n - W;
  els.push({ type: 'box', x: 120 + i * (w + 12), y: 230, w, h: 80, rounded: false, color: inWin ? 'teal' : 'grey', fill: inWin ? 'solid' : undefined, dashed: !inWin, text: 't' + (i + 1), size: 24 });
}
els.push({ type: 'arrow', x1: 120 + (n - W) * (w + 12), y1: 360, x2: 120 + n * (w + 12) - 12, y2: 360, color: 'teal', both: true });
els.push({ type: 'text', x: 120 + (n - W / 2) * (w + 12) - 6, y: 400, align: 'center', size: 26, color: 'teal', text: 'window W: kept in the KV cache' });
els.push({ type: 'text', x: 120 + (n - W) * (w + 12) / 2, y: 400, align: 'center', size: 26, color: 'grey', text: 'older than W: the server can drop them' });
els.push({ type: 'text', x: 120, y: 175, size: 26, color: 'grey', text: 'The newest token (t16) attends only to the last W tokens in a windowed layer.' });
els.push({ type: 'line', x1: 60, y1: 470, x2: 1860, y2: 470, color: 'grey', dashed: true });
const cards = [
  ['Mistral 7B v0.1', 'window 4,096 in all layers\nKV per user capped at\n4,096 × 128 KiB = 512 MiB', 'blue'],
  ['Gemma 3', '5 local layers (window 1,024)\nfor every 1 global layer\n≈ 17% of all-global at 128k', 'purple'],
  ['Character.ai', 'global attention in only\n1 of every 6 layers,\nplus MQA and KV sharing', 'orange'],
];
cards.forEach(([t, d, c], i) => {
  const x = 90 + i * 600;
  els.push({ type: 'box', x, y: 520, w: 540, h: 70, color: c, fill: 'solid', text: t, size: 30, bold: true });
  els.push({ type: 'box', x, y: 600, w: 540, h: 180, color: c, text: d, textColor: c, size: 26 });
});
els.push({ type: 'text', x: 960, y: 850, align: 'center', size: 27, text: 'Information from old tokens still flows forward through the layers. Quality on long-range tasks depends on the global layers.' });
export default { height: 910, elements: els };
