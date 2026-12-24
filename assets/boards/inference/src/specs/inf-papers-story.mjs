// Lesson 17 story: every problem Kettle met already has a famous paper.
const els = [
  { type: 'title', text: 'Every Kettle problem already has a famous paper' },
  { type: 'text', x: 60, y: 140, text: 'What hurt at Kettle', color: 'red', size: 28, bold: true },
  { type: 'text', x: 800, y: 140, text: 'The paper that fixed it first', color: 'blue', size: 28, bold: true },
  { type: 'text', x: 1440, y: 140, text: 'Its headline number', color: 'green', size: 28, bold: true },
];
const rows = [
  ['Notebooks reserved for the max length:\nshelf full, half of it empty (Lesson 5)', 'PagedAttention / vLLM\nSOSP 2023', '2-4x throughput'],
  ['One long reply holds 7 seats hostage\nin the batch (Lesson 5)', 'Orca\nOSDI 2022', '36.9x throughput'],
  ['Attention walks to the pantry for the\nN x N score table (Lesson 10)', 'FlashAttention 1 + 2\nNeurIPS 2022 + arXiv 2023', 'up to 3x; FA2 ~2x more'],
  ['Chef idle in decode: one token\nper weight read (Lesson 9)', 'Speculative decoding\nICML 2023 + DeepMind 2023', '2-3x, same outputs'],
  ['Long prompts make other users\'\nstreaming text stutter (Lesson 13)', 'DistServe\nOSDI 2024', '7.4x more requests'],
  ['Same 6-8k-token agent prefix\nre-cooked every turn (Lessons 6-7)', 'SGLang / RadixAttention\nNeurIPS 2024', 'up to 6.4x throughput'],
];
rows.forEach(([p, paper, n], i) => {
  const y = 180 + i * 130;
  els.push({ type: 'box', x: 60, y, w: 660, h: 110, color: 'red', text: p, size: 23 });
  els.push({ type: 'arrow', x1: 725, y1: y + 55, x2: 795, y2: y + 55, color: 'grey' });
  els.push({ type: 'box', x: 800, y, w: 560, h: 110, color: 'blue', fill: 'solid', text: paper, size: 24 });
  els.push({ type: 'box', x: 1440, y, w: 420, h: 110, color: 'green', text: n, size: 25, bold: true });
});
els.push({ type: 'text', x: 60, y: 990, text: 'You read them as the history of problems you already solved. Numbers are from the papers, on the hardware and baselines of their time.', color: 'grey', size: 24 });
export default { height: 1040, elements: els };
