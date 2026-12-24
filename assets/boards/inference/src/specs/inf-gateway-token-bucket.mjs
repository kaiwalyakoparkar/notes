// Lesson 11: token bucket with reserve and refund (numbers from token_bucket.py).
const els = [{ type: 'title', text: 'A token bucket: hold the worst case, give back the change' }];
els.push({ type: 'text', x: 960, y: 140, text: 'Bucket: 20,000 tokens per minute for one API key. Each call reserves input + max_tokens, then refunds what the model did not write.', size: 26, align: 'center', color: 'grey' });
const base = 720, H = 360; // 20,000 tokens = 360 px
const y = (v) => base - (v / 20000) * H;
const bars = [
  ['start', 20000, null, 'green'],
  ['call 1', 18280, 'reserve 2,500\nused 1,720', 'green'],
  ['call 2', 16600, 'reserve 2,500\nused 1,680', 'green'],
  ['call 3', 3700, 'reserve 16,000\nused 12,900', 'orange'],
  ['call 4', 2000, 'reserve 2,500\nused 1,700', 'orange'],
  ['call 5', 2000, 'needs 10,000\nonly 2,000 left', 'red'],
];
bars.forEach(([name, level, note, c], i) => {
  const x = 120 + i * 290;
  els.push({ type: 'box', x, y: y(20000), w: 170, h: H, color: 'grey', rounded: false });
  els.push({ type: 'box', x, y: y(level), w: 170, h: base - y(level), color: c, fill: 'solid', rounded: false });
  els.push({ type: 'text', x: x + 85, y: base + 35, text: name, size: 28, bold: true, align: 'center' });
  els.push({ type: 'text', x: x + 85, y: base + 72, text: level.toLocaleString('en-US') + ' left', size: 24, align: 'center', color: 'grey' });
  if (note) els.push({ type: 'text', x: x + 85, y: 260, text: note, size: 23, align: 'center' });
});
els.push({ type: 'box', x: 1545, y: 470, w: 220, h: 110, text: '429\nRetry-After: 24 s', color: 'red', fill: 'solid', size: 26 });
els.push({ type: 'text', x: 60, y: 890, text: 'Call 3 is one request but uses 65% of the minute. Without the refund, the bucket is already too empty for call 3.', size: 26 });
els.push({ type: 'text', x: 60, y: 940, text: 'Kitchen picture: a deposit. The host holds the price of the biggest meal you could order, then gives back the change.', size: 26, color: 'grey' });
export default { height: 990, elements: els };
