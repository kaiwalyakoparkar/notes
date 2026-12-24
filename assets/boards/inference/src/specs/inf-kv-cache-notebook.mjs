// Why cache K and V: recompute everything each step vs keep a notebook.
const els = [{ type: 'title', text: 'Recompute every step, or keep a notebook?' }];
const tok = (x, y, t, c, fill) => els.push({ type: 'box', x, y, w: 90, h: 64, color: c, fill, text: t, size: 24, rounded: false });
// Without cache
els.push({ type: 'text', x: 60, y: 160, size: 30, bold: true, color: 'red', text: 'Option 1: no cache. Recompute K and V for all earlier tokens.' });
for (let step = 0; step < 3; step++) {
  const y = 210 + step * 85;
  els.push({ type: 'text', x: 60, y: y + 32, size: 24, color: 'grey', text: 'token ' + (5 + step) });
  for (let i = 0; i < 5 + step; i++) tok(220 + i * 100, y, 'K,V', 'red', 'solid');
  els.push({ type: 'text', x: 220 + (5 + step) * 100 + 20, y: y + 32, size: 24, color: 'red', text: (5 + step) + ' tokens of work' });
}
els.push({ type: 'text', x: 1300, y: 300, size: 26, color: 'red', text: 'work for token n grows with n,\ntotal work for an answer\ngrows with n²' });
els.push({ type: 'line', x1: 60, y1: 480, x2: 1860, y2: 480, color: 'grey', dashed: true });
// With cache
els.push({ type: 'text', x: 60, y: 530, size: 30, bold: true, color: 'green', text: 'Option 2: the KV cache. Keep old K and V, compute only the new token.' });
for (let step = 0; step < 3; step++) {
  const y = 580 + step * 85;
  els.push({ type: 'text', x: 60, y: y + 32, size: 24, color: 'grey', text: 'token ' + (5 + step) });
  for (let i = 0; i < 4 + step; i++) tok(220 + i * 100, y, 'kept', 'teal');
  tok(220 + (4 + step) * 100, y, 'new', 'green', 'solid');
  els.push({ type: 'text', x: 220 + (5 + step) * 100 + 20, y: y + 32, size: 24, color: 'green', text: '1 token of work' });
}
els.push({ type: 'text', x: 1300, y: 670, size: 26, color: 'teal', text: 'the price is memory:\nthe notebook grows by one\nline for every token' });
els.push({ type: 'text', x: 960, y: 870, align: 'center', size: 27, text: 'Q is used once, by the newest token. Old tokens only answer with their K and V, so the cache keeps K and V.' });
els.push({ type: 'text', x: 960, y: 920, align: 'center', size: 25, color: 'grey', text: 'Every serving engine picks option 2: it trades memory for compute.' });
export default { height: 970, elements: els };
