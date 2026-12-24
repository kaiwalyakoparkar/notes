// Lesson 9: rejection sampling keeps the target distribution exactly (worked 5-token example)
const els = [{ type: 'title', text: 'Why the output is exact: accept min(1, p/q), else sample the leftover' }];
const toks = ['the', 'cat', 'sat', 'on', 'mat'], p = [0.5, 0.2, 0.15, 0.1, 0.05], q = [0.3, 0.4, 0.1, 0.1, 0.1];
const base = 560, S = 640, x0 = 140;
els.push({ type: 'box', x: 1250, y: 170, w: 40, h: 30, color: 'blue', fill: 'solid', text: '' });
els.push({ type: 'text', x: 1305, y: 185, text: 'target p (big model)', color: 'blue', size: 24 });
els.push({ type: 'box', x: 1250, y: 220, w: 40, h: 30, color: 'green', fill: 'solid', text: '' });
els.push({ type: 'text', x: 1305, y: 235, text: 'draft q (small model)', color: 'green', size: 24 });
toks.forEach((t, i) => {
  const x = x0 + i * 220;
  els.push({ type: 'box', x, y: base - p[i] * S, w: 80, h: p[i] * S, color: 'blue', fill: 'solid', text: '', rounded: false });
  els.push({ type: 'box', x: x + 84, y: base - q[i] * S, w: 80, h: q[i] * S, color: 'green', fill: 'solid', text: '', rounded: false });
  els.push({ type: 'text', x: x + 40, y: base - p[i] * S - 20, text: p[i].toFixed(2), color: 'blue', size: 20, align: 'center' });
  els.push({ type: 'text', x: x + 124, y: base - q[i] * S - 20, text: q[i].toFixed(2), color: 'green', size: 20, align: 'center' });
  els.push({ type: 'text', x: x + 82, y: base + 30, text: t, color: 'white', size: 26, align: 'center' });
});
els.push({ type: 'line', x1: x0 - 20, y1: base, x2: x0 + 4 * 220 + 190, y2: base, color: 'grey' });
// right side explanation
const rx = 1250;
els.push({ type: 'text', x: rx, y: 300, text: 'q > p ("cat"): the draft proposes it too often.\nKeep it only part of the time: 0.2 / 0.4 = 0.5.', color: 'green', size: 24 });
els.push({ type: 'text', x: rx, y: 400, text: 'p > q ("the", "sat"): proposed too rarely.\nAlways keep it, and give it the leftover\nwhen a draft is rejected.', color: 'blue', size: 24 });
els.push({ type: 'text', x: rx, y: 515, text: 'leftover = max(0, p − q), normalized:\nthe 0.20 / 0.25 = 0.8,  sat 0.05 / 0.25 = 0.2', color: 'purple', size: 24 });
els.push({ type: 'line', x1: 70, y1: 640, x2: 1850, y2: 640, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 690, text: 'Chance to accept = overlap of the two bars = Σ min(p, q) = 0.30 + 0.20 + 0.10 + 0.10 + 0.05 = α = 0.75', color: 'white', size: 27, bold: true });
els.push({ type: 'text', x: 70, y: 745, text: 'Check "the":  proposed and kept 0.30  +  rejected 0.25 × leftover 0.8 = 0.20  →  0.50 = p("the")', color: 'blue', size: 27 });
els.push({ type: 'text', x: 70, y: 800, text: 'A bad drafter only lowers α (speed). The final tokens always follow p (correctness).', color: 'green', size: 27, bold: true });
export default { height: 850, elements: els };
