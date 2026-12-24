// Mental model of large-scale LLM serving, built only from public patterns.
const els = [
  { type: 'title', text: 'A mental model of serving at frontier scale (public patterns only)' , size: 48},
  { type: 'box', x: 40, y: 330, w: 200, h: 160, color: 'white', text: 'users\napps\nagents', size: 28, font: 'hand' },
  { type: 'box', x: 300, y: 300, w: 290, h: 220, color: 'blue', text: 'API gateway\nauth, quotas,\nrate limits,\nregion pick', size: 26 },
  { type: 'box', x: 650, y: 300, w: 300, h: 220, color: 'yellow', text: 'cache-aware\nrouter\n(prefix hash +\nqueue + KV load)', size: 26 },
  { type: 'arrow', x1: 240, y1: 410, x2: 295, y2: 410, color: 'white' },
  { type: 'arrow', x1: 590, y1: 410, x2: 645, y2: 410, color: 'blue' },
  // prefill pool
  { type: 'box', x: 1030, y: 150, w: 400, h: 250, color: 'orange', text: '' },
  { type: 'text', x: 1050, y: 185, text: 'PREFILL pool (compute-bound)', color: 'orange', size: 25, bold: true },
  // decode pool
  { type: 'box', x: 1030, y: 450, w: 400, h: 250, color: 'green', text: '' },
  { type: 'text', x: 1050, y: 485, text: 'DECODE pool (memory-bound)', color: 'green', size: 25, bold: true },
];
for (let i = 0; i < 3; i++) {
  els.push({ type: 'box', x: 1055 + i * 125, y: 220, w: 110, h: 150, color: 'orange', text: `rep\n${i + 1}`, size: 24 });
  els.push({ type: 'box', x: 1055 + i * 125, y: 520, w: 110, h: 150, color: 'green', text: `rep\n${i + 1}`, size: 24 });
}
els.push({ type: 'arrow', x1: 950, y1: 380, x2: 1025, y2: 290, color: 'yellow' });
els.push({ type: 'arrow', x1: 950, y1: 440, x2: 1025, y2: 580, color: 'yellow', dashed: true });
els.push({ type: 'arrow', x1: 1300, y1: 405, x2: 1300, y2: 445, color: 'pink' });
els.push({ type: 'text', x: 1285, y: 425, text: 'KV transfer (RDMA)', color: 'pink', size: 22, align: 'right' });
// KV tiers
els.push({ type: 'box', x: 1500, y: 150, w: 380, h: 550, color: 'purple', text: '' });
els.push({ type: 'text', x: 1520, y: 185, text: 'KV cache tiers', color: 'purple', size: 27, bold: true });
[['HBM', 'hot, per replica'], ['CPU RAM', 'warm, per node'], ['SSD / distributed\nKV store', 'cold, shared']].forEach(([a, b], i) =>
  els.push({ type: 'box', x: 1525, y: 220 + i * 155, w: 330, h: 130, color: 'purple', text: `${a}\n${b}`, size: 24 }));
els.push({ type: 'arrow', x1: 1430, y1: 300, x2: 1495, y2: 300, color: 'purple', both: true });
els.push({ type: 'arrow', x1: 1430, y1: 600, x2: 1495, y2: 600, color: 'purple', both: true });
// bottom: planner + notes
els.push({ type: 'box', x: 300, y: 580, w: 650, h: 120, color: 'teal', text: 'planner / autoscaler: resize prefill vs decode pools\nfrom TTFT, ITL and queue metrics', size: 24 });
els.push({ type: 'line', x1: 40, y1: 750, x2: 1880, y2: 750, color: 'grey', dashed: true });
els.push({ type: 'text', x: 40, y: 795, text: 'Repeat this per model, per region, plus a separate pool for batch / offline jobs (cheaper, no SLO).', color: 'white', size: 27 });
els.push({ type: 'text', x: 40, y: 845, text: 'DeepSeek (public, Feb 2025): prefill unit = 4 nodes (EP32), decode unit = 18 nodes (EP144), 56.3% of input tokens hit an on-disk KV cache.', color: 'orange', size: 25 });
els.push({ type: 'text', x: 40, y: 890, text: 'Kimi Mooncake: KV-cache-centric disaggregation (FAST 2025).  Character.AI: ~20,000 QPS, KV cache kept between turns in host memory.', color: 'green', size: 25 });
els.push({ type: 'text', x: 40, y: 940, text: 'Kitchen: one host desk, many kitchens; prep cooks (prefill) hand the notebook to line cooks (decode); old notebooks go to the back room.', color: 'yellow', size: 25 });
export default { height: 990, elements: els };
