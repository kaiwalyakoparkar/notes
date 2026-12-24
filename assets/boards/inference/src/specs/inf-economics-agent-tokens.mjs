// Input tokens per turn in a 40-turn coding-agent session: cached vs new vs output.
const els = [{ type: 'title', text: 'An agent session is mostly re-read input' }];
const X0 = 160, Y0 = 760, H = 560, MAX = 185000, W = 110, GAP = 40;
els.push({ type: 'line', x1: X0 - 20, y1: Y0, x2: 1860, y2: Y0, color: 'grey' });
els.push({ type: 'line', x1: X0 - 20, y1: Y0, x2: X0 - 20, y2: Y0 - H - 20, color: 'grey' });
[0, 50000, 100000, 150000].forEach((v) => {
  const y = Y0 - (v / MAX) * H;
  els.push({ type: 'text', x: X0 - 35, y, text: v ? `${v / 1000}k` : '0', color: 'grey', size: 22, align: 'right' });
  if (v) els.push({ type: 'line', x1: X0 - 20, y1: y, x2: 1860, y2: y, color: '#333', dashed: true });
});
const turns = [1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 40];
turns.forEach((t, i) => {
  const ctx = 20000 + (t - 1) * 3600, nw = t === 1 ? 20000 : 3600;
  const x = X0 + i * (W + GAP);
  const hc = ((ctx - nw) / MAX) * H, hn = (nw / MAX) * H, ho = Math.max(6, (600 / MAX) * H);
  if (hc > 0) els.push({ type: 'box', x, y: Y0 - hc, w: W, h: hc, color: 'green', fill: 'hachure', rounded: false, text: '' });
  els.push({ type: 'box', x, y: Y0 - hc - hn, w: W, h: hn, color: 'orange', fill: 'solid', rounded: false, text: '' });
  els.push({ type: 'box', x, y: Y0 - hc - hn - ho - 4, w: W, h: ho, color: 'pink', fill: 'solid', rounded: false, text: '' });
  els.push({ type: 'text', x: x + W / 2, y: Y0 + 30, text: `${t}`, color: 'white', size: 24, align: 'center' });
});
els.push({ type: 'text', x: 960, y: Y0 + 70, text: 'turn number', color: 'grey', size: 24, align: 'center' });
els.push({ type: 'box', x: 200, y: 120, w: 34, h: 30, color: 'green', fill: 'hachure', rounded: false, text: '' });
els.push({ type: 'text', x: 250, y: 135, text: 'cached input (re-read prefix)', color: 'green', size: 26 });
els.push({ type: 'box', x: 200, y: 165, w: 34, h: 30, color: 'orange', fill: 'solid', rounded: false, text: '' });
els.push({ type: 'text', x: 250, y: 180, text: 'new input (tool results, file reads)', color: 'orange', size: 26 });
els.push({ type: 'box', x: 200, y: 210, w: 34, h: 30, color: 'pink', fill: 'solid', rounded: false, text: '' });
els.push({ type: 'text', x: 250, y: 225, text: 'output (600 tokens per turn)', color: 'pink', size: 26 });
els.push({ type: 'text', x: 60, y: 900, text: '40 turns: 3.6M input tokens vs 24k output = 150 : 1.  Sonnet 5.5 (Dec 2026 prices): $7.46 with no cache, $0.99 with prompt caching.', color: 'yellow', size: 26 });
els.push({ type: 'text', x: 60, y: 945, text: 'Kitchen: every turn the chef re-reads the whole notebook before writing one more line.', color: 'white', size: 26 });
export default { height: 990, elements: els };
