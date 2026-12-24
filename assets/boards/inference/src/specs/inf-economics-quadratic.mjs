// Input per turn grows linearly, so total input grows with T squared. T=40 vs T=80.
const els = [
  { type: 'title', text: 'Twice the turns, more than 3.5 times the input' },
  { type: 'text', x: 60, y: 140, text: 'Each bar = input tokens sent at that turn (start 20,000, +3,600 per turn). The whole history rides along every time.', color: 'grey', size: 24 },
];
const X0 = 160, Y0 = 760, H = 520, MAX = 320000;
const py = (v) => Y0 - (v / MAX) * H;
for (let t = 1; t <= 80; t++) {
  const v = 20000 + 3600 * (t - 1);
  els.push({ type: 'box', x: X0 + (t - 1) * 21, y: py(v), w: 17, h: Y0 - py(v), color: t <= 40 ? 'blue' : 'orange', fill: 'solid', text: '', rounded: false });
}
els.push({ type: 'line', x1: X0 - 10, y1: Y0, x2: X0 + 80 * 21 + 10, y2: Y0, color: 'grey' });
[0, 100000, 200000, 300000].forEach(v => {
  els.push({ type: 'text', x: X0 - 20, y: py(v), text: v ? `${v / 1000}k` : '0', color: 'grey', size: 22, align: 'right' });
  if (v) els.push({ type: 'line', x1: X0, y1: py(v), x2: X0 + 80 * 21, y2: py(v), color: 'grey', dashed: true });
});
els.push({ type: 'text', x: X0 + 20 * 21, y: Y0 + 40, text: 'turns 1-40', color: 'blue', size: 24, align: 'center' });
els.push({ type: 'text', x: X0 + 60 * 21, y: Y0 + 40, text: 'turns 41-80', color: 'orange', size: 24, align: 'center' });
els.push({ type: 'box', x: 300, y: 230, w: 560, h: 100, color: 'blue', text: '40 turns: ~3.6M input tokens\n(last turn ~160k context)', size: 24 });
els.push({ type: 'box', x: 300, y: 350, w: 560, h: 100, color: 'orange', text: '80 turns: ~13M input tokens\n(last turn ~300k context)', size: 24 });
els.push({ type: 'box', x: 60, y: 840, w: 1800, h: 90, color: 'yellow', text: 'total input = T x B + d x T x (T - 1) / 2   -> the second term grows with T squared. This is why agents compact context.', size: 25 });
export default { height: 980, elements: els };
