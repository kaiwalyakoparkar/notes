// Number formats: sign / exponent / mantissa widths and ranges
const U = 34; // px per bit
const X0 = 380;
const rows = [
  { n: 'FP32', f: [['s', 1], ['e', 8], ['m', 23]], r: 'max ~3.4e38\n~7 digits' },
  { n: 'BF16', f: [['s', 1], ['e', 8], ['m', 7]], r: 'same range as FP32\n~2-3 digits' },
  { n: 'FP16', f: [['s', 1], ['e', 5], ['m', 10]], r: 'max 65,504\n~3 digits' },
  { n: 'FP8 E4M3', f: [['s', 1], ['e', 4], ['m', 3]], r: 'max 448\n(weights, activations)' },
  { n: 'FP8 E5M2', f: [['s', 1], ['e', 5], ['m', 2]], r: 'max 57,344\n(gradients, some KV)' },
  { n: 'INT8', f: [['i', 8]], r: '-128 .. 127\n256 even steps' },
  { n: 'INT4', f: [['i', 4]], r: '-8 .. 7\n16 even steps' },
  { n: 'FP4 E2M1', f: [['s', 1], ['e', 2], ['m', 1]], r: '0, 0.5, 1, 1.5, 2, 3, 4, 6\n(MXFP4 / NVFP4)' },
];
const C = { s: 'pink', e: 'blue', m: 'green', i: 'orange' };
const L = { s: 's', e: 'exp', m: 'mantissa', i: 'integer' };
const els = [{ type: 'title', text: 'Number formats: fewer bits = smaller, but coarser' }];
els.push({ type: 'text', x: 60, y: 150, text: 'sign', color: 'pink', font: 'hand', size: 30 });
els.push({ type: 'text', x: 150, y: 150, text: 'exponent = RANGE', color: 'blue', font: 'hand', size: 30 });
els.push({ type: 'text', x: 520, y: 150, text: 'mantissa = PRECISION (how fine)', color: 'green', font: 'hand', size: 30 });
els.push({ type: 'text', x: 1130, y: 150, text: 'integer = even steps + a scale', color: 'orange', font: 'hand', size: 30 });
rows.forEach((r, i) => {
  const y = 205 + i * 98;
  const bits = r.f.reduce((a, [, b]) => a + b, 0);
  els.push({ type: 'text', x: 60, y: y + 32, text: r.n, color: 'white', font: 'hand', size: 32 });
  els.push({ type: 'text', x: 60, y: y + 66, text: bits + ' bits = ' + bits / 8 + ' byte' + (bits / 8 === 1 ? '' : 's'), color: 'grey', size: 22 });
  let x = X0;
  for (const [k, b] of r.f) {
    const w = b * U;
    els.push({ type: 'box', x, y, w, h: 66, color: C[k], fill: 'hachure', hachureGap: 12, text: b >= 3 || k === 'i' ? (b + ' ' + (b >= 4 || k === 'i' ? L[k] : '')).trim() : String(b), textColor: 'white', size: 22, rounded: false });
    x += w;
  }
  els.push({ type: 'text', x: Math.max(x + 30, 1000), y: y + 33, text: r.r, color: i < 3 ? 'white' : 'yellow', size: 24 });
});
els.push({ type: 'line', x1: 60, y1: 1000, x2: 1860, y2: 1000, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 1045, text: 'A 7.6B model: FP32 30 GB  ->  BF16 15 GB  ->  FP8 / INT8 ~8 GB  ->  INT4 ~4-5.5 GB  ->  FP4 ~4 GB', color: 'white', size: 28 });
els.push({ type: 'text', x: 60, y: 1092, text: 'Fewer bits = fewer trips to the pantry per token. The price: each value is rounded to the nearest step.', color: 'grey', size: 26 });
export default { height: 1140, elements: els };
