// Lesson 8: smaller weights leave more shelf for notebooks (RTX 4090 24 GB, Qwen2.5-7B, util 0.9)
const els = [{ type: 'title', text: 'Smaller weights = more guests fit (24 GB card, Qwen2.5-7B)' }];
const X = 330, PX = 1180 / 21.6;
els.push({ type: 'text', x: 70, y: 150, text: '--gpu-memory-utilization 0.9 gives 21.6 GB. About 1.5 GB goes to activations and CUDA graphs.', color: 'grey', size: 26 });
const rows = [
  ['BF16', 15.2, 4.9, '~85,000', '~171,000', 'blue'],
  ['FP8', 8.7, 11.4, '~199,000', '~398,000', 'purple'],
  ['AWQ INT4', 5.6, 14.5, '~253,000', '~506,000', 'teal'],
];
els.push({ type: 'text', x: 1700, y: 215, text: 'tokens of KV\nBF16 KV  /  FP8 KV', color: 'grey', size: 22, align: 'center' });
rows.forEach(([n, w, kv, t1, t2, c], i) => {
  const y = 260 + i * 140;
  els.push({ type: 'text', x: 70, y: y + 45, text: n + ' weights', color: c, size: 30, bold: true });
  els.push({ type: 'box', x: X, y, w: w * PX, h: 90, color: c, fill: 'solid', text: w + ' GB', size: 26, rounded: false });
  els.push({ type: 'box', x: X + w * PX, y, w: 1.5 * PX, h: 90, color: 'grey', fill: 'solid', text: '1.5', size: 20, rounded: false });
  els.push({ type: 'box', x: X + (w + 1.5) * PX, y, w: kv * PX, h: 90, color: 'green', text: 'KV ' + kv + ' GB', size: 26, rounded: false });
  els.push({ type: 'text', x: 1700, y: y + 45, text: t1 + '  /  ' + t2, color: 'green', size: 26, align: 'center' });
});
els.push({ type: 'line', x1: 70, y1: 720, x2: 1850, y2: 720, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 770, text: 'At 4,000 tokens per request:', color: 'white', size: 28, bold: true });
els.push({ type: 'box', x: 70, y: 810, w: 840, h: 110, color: 'red', text: 'BF16 weights + BF16 KV\nabout 21 requests at once', size: 28 });
els.push({ type: 'box', x: 1010, y: 810, w: 840, h: 110, color: 'green', fill: 'solid', text: 'AWQ INT4 weights + FP8 KV\nabout 126 requests at once', size: 28 });
els.push({ type: 'arrow', x1: 912, y1: 865, x2: 1008, y2: 865, color: 'green' });
els.push({ type: 'text', x: 70, y: 975, text: 'This is the real reason quantization raises throughput at concurrency 16-64: more guests fit, fewer wait in the queue.', color: 'blue', size: 27 });
export default { height: 1030, elements: els };
