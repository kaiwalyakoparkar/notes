// Lesson 14: the routing rules in order. Cheap and certain first; each exit names its reason.
const els = [{ type: 'title', text: 'decide(): cheap, certain rules first. Every exit has a reason.' }];
const rules = [
  ['Local engine failed in the last 30 s?', 'local_circuit_open', 'zero'],
  ['Tenant tier is premium?', 'tenant_tier', 'zero'],
  ['Prompt > 6,000 estimated tokens?', 'prompt_too_long', 'zero'],
  ['Hard keyword ("prove", "legal", ...)?', 'hard_keyword', 'zero'],
  ['Retrieval confidence below threshold?', '(your RAG rule)', 'already computed'],
  ['Local queue too long for the TTFT budget?', 'local_queue_full', 'one metric read'],
];
rules.forEach(([q, reason, cost], i) => {
  const y = 150 + i * 112;
  els.push({ type: 'box', x: 300, y, w: 760, h: 80, text: q, color: 'yellow', fill: 'solid', size: 25 });
  els.push({ type: 'text', x: 60, y: y + 40, text: 'cost: ' + cost, size: 22, color: 'grey' });
  els.push({ type: 'arrow', x1: 1060, y1: y + 40, x2: 1290, y2: y + 40, color: 'red', label: 'yes', lx: 1175, ly: y + 22 });
  els.push({ type: 'box', x: 1300, y: y + 5, w: 560, h: 70, text: 'cloud, reason = ' + reason, color: 'red', fill: 'solid', size: 23 });
  if (i < rules.length - 1) els.push({ type: 'arrow', x1: 680, y1: y + 80, x2: 680, y2: y + 110, label: 'no', lx: 715, ly: y + 95 });
});
els.push({ type: 'arrow', x1: 680, y1: 150 + 5 * 112 + 80, x2: 680, y2: 830 });
els.push({ type: 'box', x: 430, y: 830, w: 500, h: 80, text: 'local, reason = default', color: 'green', fill: 'solid', size: 26 });
els.push({ type: 'text', x: 1300, y: 870, text: 'The last rule makes it an inference router:\nit spills on capacity, not only on difficulty.', size: 24, color: 'grey' });
export default { height: 950, elements: els };
