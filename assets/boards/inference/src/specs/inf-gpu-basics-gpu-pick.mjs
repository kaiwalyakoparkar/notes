// Lesson 3 ending: pick the benchmark GPU by bandwidth and price, not by FLOPS.
const els = [{ type: 'title', text: 'Which GPU for the first benchmark? Follow the bandwidth and the price' }];
const rows = [
  ['RTX 4090', '~1,008 GB/s', '~$0.30-0.70/h', '~327 tokens/s', 'best value: fast decode, cheap', 'green'],
  ['L4', '~300 GB/s', '~$0.40-0.80/h', '~97 tokens/s', 'fine: the slow decode makes the knee easy to see', 'yellow'],
  ['A100 80GB', '~2,039 GB/s', '~$1.20-2.00/h', '~662 tokens/s', 'good if you also want 7-8B models', 'blue'],
  ['H100', '~3,350 GB/s', '~$2.00-3.00/h', '~1,088 tokens/s', 'overkill for a 1.5B model', 'grey'],
];
const cols = [[80, 'GPU'], [360, 'bandwidth'], [640, 'rent (late 2026)'], [950, 'decode ceiling'], [1240, 'verdict']];
cols.forEach(([x, t]) => els.push({ type: 'text', x, y: 170, size: 26, color: 'grey', text: t }));
els.push({ type: 'text', x: 950, y: 205, size: 22, color: 'grey', text: 'Qwen2.5-1.5B BF16, 1 user' });
rows.forEach(([g, bw, p, c, v, col], i) => {
  const y = 250 + i * 130;
  els.push({ type: 'box', x: 60, y, w: 1800, h: 105, color: col, rounded: true });
  els.push({ type: 'text', x: 80, y: y + 52, size: 30, bold: true, text: g });
  els.push({ type: 'text', x: 360, y: y + 52, size: 28, text: bw });
  els.push({ type: 'text', x: 640, y: y + 52, size: 28, text: p });
  els.push({ type: 'text', x: 950, y: y + 52, size: 28, text: c });
  els.push({ type: 'text', x: 1240, y: y + 52, size: 24, text: v });
});
els.push({ type: 'text', x: 960, y: 820, align: 'center', size: 28, text: 'Decode speed per user follows bandwidth. What fits follows VRAM. $ per token follows tokens/s ÷ $/h at your SLO.' });
els.push({ type: 'text', x: 960, y: 870, align: 'center', size: 25, color: 'grey', text: 'Prices are approximate on-demand rental rates; check current prices.' });
export default { height: 920, elements: els };
