// Lesson 9: expected tokens per step as a sum of shrinking chances (alpha = 0.8 and 0.5, k = 4)
const els = [{ type: 'title', text: 'Expected tokens per step: 1 + α + α² + α³ + α⁴' }];
const H = 300;
const row = (y0, a, c, x0) => {
  const terms = [1, a, a * a, a ** 3, a ** 4];
  const names = ['always 1\n(bonus or fix)', 'draft 1\nkept', 'drafts 1-2\nkept', 'drafts 1-3\nkept', 'all 4\nkept'];
  let sum = 0;
  terms.forEach((t, i) => {
    sum += t;
    const h = Math.max(t * H, 6), x = x0 + i * 145;
    els.push({ type: 'box', x, y: y0 + H - h, w: 115, h, color: i ? c : 'grey', fill: 'solid', text: '', rounded: false });
    els.push({ type: 'text', x: x + 57, y: y0 + H - h - 25, text: String(+t.toFixed(3)), color: i ? c : 'grey', size: 24, align: 'center' });
    els.push({ type: 'text', x: x + 57, y: y0 + H + 45, text: names[i], color: 'grey', size: 20, align: 'center' });
  });
  els.push({ type: 'text', x: x0 + 5 * 145 + 5, y: y0 + H / 2, text: '= ' + sum.toFixed(2) + '\ntokens\nper pass', color: c, size: 28, bold: true });
  els.push({ type: 'text', x: x0, y: y0 - 70, text: 'α = ' + a + ', k = 4', color: c, size: 30, bold: true });
};
row(230, 0.8, 'green', 70);
row(230, 0.5, 'orange', 1030);
els.push({ type: 'line', x1: 990, y1: 170, x2: 990, y2: 640, color: 'grey', dashed: true });
els.push({ type: 'line', x1: 70, y1: 690, x2: 1850, y2: 690, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 740, text: 'Each extra token needs ALL drafts before it to be right, so its chance shrinks: α, then α², then α³ ...', color: 'white', size: 27 });
els.push({ type: 'text', x: 70, y: 790, text: 'Closed form: (1 − α^(k+1)) / (1 − α).  At α = 0.5 a longer draft adds almost nothing (k = 8 gives 2.00).', color: 'white', size: 27 });
els.push({ type: 'text', x: 70, y: 840, text: 'Speedup also pays for drafting: divide by (1 + k × c), where c = cost of one draft token / cost of one big pass.', color: 'blue', size: 27 });
export default { height: 890, elements: els };
