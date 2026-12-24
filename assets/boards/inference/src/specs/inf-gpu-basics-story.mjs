// Lesson 3 story board: A100 -> H100. 3.2x the FLOPS, only 1.6x the decode speed.
const els = [{ type: 'title', text: '3× the chefs, only 1.6× the writing speed' }];
const rows = [
  ['BF16 compute (TFLOP/s)', 312, 989, '3.2×', 'purple'],
  ['memory bandwidth (GB/s)', 2039, 3350, '1.6×', 'blue'],
  ['decode ceiling, Llama-3.1-8B BF16,\n1 user (tokens/s)', 127, 209, '1.6×', 'green'],
];
els.push({ type: 'text', x: 80, y: 165, size: 26, color: 'grey', text: 'Kettle moves from an A100 80GB to an H100 SXM. Light bar = A100, dark bar = H100.' });
rows.forEach(([label, a, h, r, c], i) => {
  const y = 230 + i * 190;
  els.push({ type: 'text', x: 80, y: y + 55, size: 27, text: label });
  const max = h, W = 900;
  els.push({ type: 'box', x: 600, y, w: Math.round(W * a / max), h: 50, color: c, rounded: false });
  els.push({ type: 'text', x: 600 + Math.round(W * a / max) + 14, y: y + 25, size: 26, color: c, text: a.toLocaleString('en-US') });
  els.push({ type: 'box', x: 600, y: y + 62, w: W, h: 50, color: c, fill: 'solid', rounded: false });
  els.push({ type: 'text', x: 600 + W + 14, y: y + 87, size: 26, color: c, text: h.toLocaleString('en-US') });
  els.push({ type: 'text', x: 1720, y: y + 56, size: 40, bold: true, color: c, text: r });
});
els.push({ type: 'line', x1: 60, y1: 800, x2: 1860, y2: 800, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 855, align: 'center', size: 29, text: 'Writing each token is a walk to the pantry for all 16 GB of weights. The walk, not the chef, sets the pace.' });
els.push({ type: 'text', x: 960, y: 905, align: 'center', size: 26, color: 'grey', text: 'Ceiling = bandwidth ÷ bytes read per step: 2,039 ÷ 16 ≈ 127 and 3,350 ÷ 16 ≈ 209 tokens/s.' });
export default { height: 960, elements: els };
