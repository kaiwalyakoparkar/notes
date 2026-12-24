// Price multipliers relative to normal input, Claude API Dec 2026.
const els = [
  { type: 'title', text: 'Five price tags for the same token' },
  { type: 'text', x: 60, y: 140, text: 'Relative to 1 normal input token (Opus / Sonnet 5.5, Dec 2026). Bar length = price.', color: 'grey', size: 24 },
];
const rows = [
  ['cache read (hit)', 0.05, '0.05x', 'green', 'prefill skipped; KV only kept in memory'],
  ['normal input', 1, '1x', 'blue', 'full prefill, in parallel'],
  ['cache write, 5 min', 1.25, '1.25x', 'yellow', 'full prefill + keep KV on the shelf 5 min'],
  ['cache write, 1 hour', 2, '2x', 'orange', 'full prefill + keep KV on the shelf 1 h'],
  ['output', 5, '5x', 'red', 'one full decode step per token'],
];
rows.forEach(([n, m, t, c, why], i) => {
  const y = 190 + i * 120;
  els.push({ type: 'text', x: 60, y: y + 40, text: n, color: c, size: 26, bold: true });
  const w = Math.max(10, m * 220);
  els.push({ type: 'box', x: 420, y, w, h: 80, color: c, fill: 'solid', text: '', rounded: false });
  els.push({ type: 'text', x: 420 + w + 20, y: y + 22, text: t, color: c, size: 26, bold: true });
  els.push({ type: 'text', x: 420 + w + 20, y: y + 58, text: why, color: 'grey', size: 22 });
});
els.push({ type: 'text', x: 60, y: 830, text: 'A 5-minute cache write pays for itself after one read. Other models price reads at 0.025x or 0.1x.', color: 'green', size: 26 });
els.push({ type: 'text', x: 60, y: 880, text: 'Kitchen: reading a notebook already on the shelf is cheap. Writing it, and holding the shelf for you, costs extra.', color: 'white', size: 25 });
export default { height: 930, elements: els };
