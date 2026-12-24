// Design 3: agent platform with heavy shared prefixes. Everything serves the prefix-cache hit rate.
const els = [
  { type: 'title', text: 'Design 3: an agent platform lives or dies by its cache hit rate' },
  { type: 'box', x: 60, y: 150, w: 300, h: 130, color: 'blue', text: '5,000 agents\n2,000 req/s\n12k-token prefix', size: 24 },
  { type: 'box', x: 430, y: 150, w: 330, h: 130, color: 'yellow', text: 'Gateway\ntenant budgets,\nMCP tool scoping', size: 24 },
  { type: 'box', x: 830, y: 150, w: 400, h: 130, color: 'teal', text: 'Cache-aware router\nhash(agent_id), bounded load,\nthen session affinity', size: 24 },
  { type: 'arrow', x1: 365, y1: 215, x2: 425, y2: 215, color: 'blue' },
  { type: 'arrow', x1: 765, y1: 215, x2: 825, y2: 215, color: 'yellow' },
  { type: 'box', x: 1300, y: 150, w: 560, h: 130, color: 'purple', text: 'Frontier API fallback\nhard turns or overload\n(pays cache-read prices)', size: 24 },
  { type: 'arrow', x1: 1235, y1: 200, x2: 1295, y2: 200, color: 'grey', dashed: true },
];
for (let i = 0; i < 4; i++) {
  const x = 400 + i * 370;
  els.push({ type: 'box', x, y: 370, w: 330, h: 150, color: 'green', fill: 'solid', text: `replica ${[3, 7, 12, 20][i]}\nSGLang / vLLM\nprefixes of ~25 agents`, size: 23 });
  els.push({ type: 'arrow', x1: 1030, y1: 285, x2: x + 165, y2: 365, color: 'teal' });
}
els.push({ type: 'text', x: 60, y: 440, text: 'HBM: hot set', color: 'green', size: 26, bold: true });
els.push({ type: 'box', x: 400, y: 560, w: 1440, h: 80, color: 'orange', text: 'CPU RAM per node (1-2 TB): warm prefixes, reload over PCIe instead of recompute', size: 24 });
els.push({ type: 'text', x: 60, y: 600, text: 'warm tier', color: 'orange', size: 26, bold: true });
els.push({ type: 'line', x1: 40, y1: 690, x2: 1880, y2: 690, color: 'grey', dashed: true });
els.push({ type: 'box', x: 60, y: 720, w: 880, h: 130, color: 'red', fill: 'solid', text: 'Uncached: 2,000 x 12,000 = 24M prefix tokens/s\n= ~970 H100s, for prefixes alone', size: 25 });
els.push({ type: 'box', x: 980, y: 720, w: 880, h: 130, color: 'green', fill: 'solid', text: 'At a 95% hit rate: ~50 H100s\nAll 5,000 prefixes = ~7.9 TB: cannot all live in HBM', size: 25 });
export default { height: 900, elements: els };
