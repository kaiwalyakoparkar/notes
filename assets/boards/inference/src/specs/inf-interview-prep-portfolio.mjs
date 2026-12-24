// Portfolio: each part's project becomes public proof.
const els = [{ type: 'title', text: 'Every lesson project becomes proof on your CV' }];
const rows = [
  ['Part 1 project (Lesson 4)', 'First benchmark: TTFT / TPOT / tokens/s / cost table', 'you measure correctly', 'blue'],
  ['Part 2 project (Lesson 7)', 'vLLM vs SGLang on an agent workload, prefix-cache hits', 'you know engine internals', 'teal'],
  ['Part 3 project (Lessons 8-9)', 'Quantization matrix + speculative acceptance rates', 'you trade quality for speed with evidence', 'green'],
  ['Part 4 capstone (Lesson 14)', 'local0 v2 router: eval-gated, cost dashboard, OTel', 'you build the platform layer', 'yellow'],
  ['Lessons 15-16', 'Kernels lab, TRT-LLM vs vLLM, all-reduce benchmark', 'you go below the engine', 'pink'],
  ['Part 5 project (Lesson 18)', '2 deep blogs + 1 talk proposal', 'you explain and influence', 'purple'],
];
rows.forEach(([l, what, proves, c], i) => {
  const y = 140 + i * 125;
  els.push({ type: 'box', x: 60, y, w: 440, h: 100, color: c, fill: 'solid', text: l, size: 25, bold: true });
  els.push({ type: 'box', x: 530, y, w: 820, h: 100, color: c, text: what, size: 24 });
  els.push({ type: 'arrow', x1: 1355, y1: y + 50, x2: 1405, y2: y + 50, color: 'grey' });
  els.push({ type: 'box', x: 1410, y, w: 450, h: 100, color: 'white', text: proves, size: 23 });
});
els.push({ type: 'text', x: 60, y: 920, text: 'Quality bar for every repo: hardware, versions, date, cost, one command to reproduce, raw CSV, a chart. "Every claim needs a chart."', color: 'yellow', size: 25 });
export default { height: 970, elements: els };
