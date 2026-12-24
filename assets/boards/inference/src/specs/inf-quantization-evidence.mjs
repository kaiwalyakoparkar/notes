// Lesson 8: three layers of quality evidence, plus what an error bar means
const els = [{ type: 'title', text: 'Three layers of evidence, from cheap to specific' }];
const layers = [
  ['1. Perplexity', 'How surprised is the model by real text?\nCompare the change from BF16, same tool, same settings.', 'cheap, general', 'blue'],
  ['2. Task eval (lm-eval)', 'GSM8K maths and an MMLU subset.\nAlways print the ± standard error.', 'standard, public', 'purple'],
  ['3. Your own eval set', 'local0 checks: answers from the chunks, valid router JSON,\n"I don\'t know" so the gateway can reroute (HTTP 424). Dev + holdout.', 'your product', 'green'],
];
layers.forEach(([t, d, tag, c], i) => {
  const y = 150 + i * 165;
  els.push({ type: 'box', x: 70 + i * 60, y, w: 380, h: 135, color: c, fill: 'solid', text: t, size: 30, bold: true });
  els.push({ type: 'text', x: 500 + i * 60, y: y + 67, text: d, color: 'white', size: 26 });
  els.push({ type: 'text', x: 1850, y: y + 67, text: tag, color: c, size: 26, align: 'right' });
});
els.push({ type: 'line', x1: 70, y1: 665, x2: 1850, y2: 665, color: 'grey', dashed: true });
// error bars
els.push({ type: 'text', x: 70, y: 715, text: 'Is "GSM8K 82.1 -> 81.4" a real drop?  n = 1,319, so ± 2 SE ≈ ± 2.2 points', color: 'white', size: 28, bold: true });
const ax0 = 300, ax1 = 1700, lo = 78, hi = 86, sx = v => ax0 + (v - lo) / (hi - lo) * (ax1 - ax0);
els.push({ type: 'line', x1: ax0, y1: 960, x2: ax1, y2: 960, color: 'grey' });
[78, 80, 82, 84, 86].forEach(v => els.push({ type: 'text', x: sx(v), y: 990, text: String(v), color: 'grey', size: 22, align: 'center' }));
[['BF16', 82.1, 800, 'blue'], ['AWQ INT4', 81.4, 890, 'teal']].forEach(([n, v, y, c]) => {
  els.push({ type: 'text', x: 70, y, text: n + '  ' + v, color: c, size: 28, bold: true });
  els.push({ type: 'line', x1: sx(v - 2.2), y1: y, x2: sx(v + 2.2), y2: y, color: c });
  els.push({ type: 'line', x1: sx(v - 2.2), y1: y - 16, x2: sx(v - 2.2), y2: y + 16, color: c });
  els.push({ type: 'line', x1: sx(v + 2.2), y1: y - 16, x2: sx(v + 2.2), y2: y + 16, color: c });
  els.push({ type: 'circle', cx: sx(v), cy: y, d: 26, color: c, fill: 'solid' });
});
els.push({ type: 'text', x: 1720, y: 845, text: 'the bars\noverlap', color: 'green', size: 24 });
els.push({ type: 'text', x: 70, y: 1050, text: 'Write: "no measurable change (−0.7 ± 2.2)". A difference smaller than 2 standard errors is not a result.', color: 'green', size: 27 });
export default { height: 1100, elements: els };
