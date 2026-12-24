// The sweep: 3 workload shapes x 4 concurrency levels = 12 runs.
const els = [{ type: 'title', text: 'The sweep: 3 workload shapes × 4 concurrency levels = 12 runs' }];
const shapes = [
  ['chat', '512 in / 256 out', 'Kettle Help, a Claude.ai-style chat turn', 'blue'],
  ['rag', '4,096 in / 256 out', 'answer from retrieved chunks (prefill-heavy)', 'purple'],
  ['longout', '256 in / 1,024 out', '"write the report / the code file" (decode-heavy)', 'green'],
];
const conc = [1, 4, 16, 64];
els.push({ type: 'text', x: 1180, y: 165, align: 'center', size: 26, color: 'grey', text: 'concurrency (requests in flight)  ·  prompts per run = max(32, 8 × concurrency)' });
conc.forEach((c, j) => els.push({ type: 'text', x: 820 + j * 250 + 110, y: 215, align: 'center', size: 30, bold: true, text: String(c) }));
shapes.forEach(([n, len, ex, col], i) => {
  const y = 250 + i * 170;
  els.push({ type: 'box', x: 60, y, w: 720, h: 140, color: col, text: n + ': ' + len + '\n' + ex, textColor: col, size: 26 });
  conc.forEach((c, j) => {
    els.push({ type: 'box', x: 820 + j * 250, y, w: 220, h: 140, color: col, fill: 'solid', text: n + '_c' + c + '.json\n' + Math.max(32, 8 * c) + ' prompts', size: 24 });
  });
});
els.push({ type: 'line', x1: 60, y1: 790, x2: 1860, y2: 790, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 845, align: 'center', size: 28, text: 'Every run: --dataset-name random, fixed lengths, --ignore-eos, --seed 42, warm-up, --goodput ttft:500 tpot:50' });
els.push({ type: 'text', x: 960, y: 895, align: 'center', size: 26, color: 'grey', text: '12 JSON files → collect.py → summary.csv (with $ per 1M tokens) → plot.py → charts.png' });
export default { height: 950, elements: els };
