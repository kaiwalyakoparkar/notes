// From $/GPU-hour to $/1M tokens: the same GPU, two batch sizes.
const els = [{ type: 'title', text: 'You rent hours, you sell tokens' }];
els.push({ type: 'box', x: 80, y: 330, w: 360, h: 170, color: 'yellow', text: 'one H100\n$2.50 / hour\n(approx)', textColor: 'yellow', size: 32 });
const rows = [
  { y: 200, color: 'orange', who: '1 user at a time', tps: '120 tokens/s', tph: '0.43 M tokens/h', usd: '≈ $5.79 / 1M' },
  { y: 560, color: 'green', who: '64 users batched', tps: '2,500 tokens/s', tph: '9.0 M tokens/h', usd: '≈ $0.28 / 1M' },
];
for (const r of rows) {
  els.push({ type: 'arrow', x1: 445, y1: 415, x2: 600, y2: r.y + 60, color: r.color });
  els.push({ type: 'box', x: 610, y: r.y, w: 330, h: 120, color: r.color, text: r.who + '\n' + r.tps, textColor: 'white', size: 28 });
  els.push({ type: 'arrow', x1: 945, y1: r.y + 60, x2: 1060, y2: r.y + 60, color: r.color, label: '× 3600' });
  els.push({ type: 'box', x: 1070, y: r.y, w: 300, h: 120, color: r.color, text: r.tph, textColor: 'white', size: 28 });
  els.push({ type: 'arrow', x1: 1375, y1: r.y + 60, x2: 1490, y2: r.y + 60, color: r.color, label: '$2.50 ÷', size: 24, lx: 1435, ly: r.y + 28 });
  els.push({ type: 'box', x: 1500, y: r.y, w: 340, h: 120, color: r.color, stroke: 4, text: r.usd, textColor: r.color, size: 34, bold: true });
}
els.push({ type: 'text', x: 960, y: 420, align: 'center', size: 30, color: 'grey', text: '$ per 1M tokens  =  $ per hour  ÷  (tokens/s × 3600)  ×  1,000,000' });
els.push({ type: 'line', x1: 60, y1: 740, x2: 1860, y2: 740, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 800, align: 'center', size: 32, color: 'blue', text: 'Same GPU, same hour, 20× cheaper tokens. Batching is the cost lever.' });
els.push({ type: 'text', x: 960, y: 860, align: 'center', size: 28, color: 'white', text: 'API price list for scale (Claude Sonnet 5.6, late 2026):  input $2 · cached input $0.10 · output $10  per 1M' });
export default { height: 920, elements: els };
