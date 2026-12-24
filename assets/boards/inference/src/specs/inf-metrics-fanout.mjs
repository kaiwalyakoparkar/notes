// Fan-out: an agent task with many calls almost always meets one slow (p99) call.
const els = [{ type: 'title', text: 'One slow call makes the whole agent task slow' }];
const rows = [[1, '1.0%'], [5, '4.9%'], [10, '9.6%'], [20, '18.2%'], [50, '39.5%']];
els.push({ type: 'text', x: 60, y: 160, size: 28, color: 'grey', text: 'Each call has a 1% chance to be slower than p99. The task waits for its slowest call.' });
rows.forEach(([n, p], i) => {
  const y = 220 + i * 120;
  els.push({ type: 'text', x: 60, y: y + 30, size: 28, text: n + (n === 1 ? ' call' : ' calls') });
  const size = n === 50 ? 22 : 40, gap = n === 50 ? 4 : 8;
  for (let k = 0; k < n; k++) {
    const row = n === 50 ? Math.floor(k / 25) : 0, col = n === 50 ? k % 25 : k;
    const slow = k === n - 1 && n >= 10;
    els.push({ type: 'box', x: 230 + col * (size + gap), y: y + 8 + row * (size + gap) - (n === 50 ? 12 : 0), w: size, h: size, rounded: false, color: slow ? 'red' : 'green', fill: 'solid' });
  }
  els.push({ type: 'text', x: 1420, y: y + 30, size: 30, bold: true, color: i >= 3 ? 'red' : 'orange', text: p });
  els.push({ type: 'text', x: 1540, y: y + 30, size: 24, color: 'grey', text: 'of tasks hit a p99 call' });
});
els.push({ type: 'text', x: 960, y: 850, align: 'center', size: 28, text: 'chance = 1 − 0.99^calls.  The p99 of one call becomes the normal experience of a long agent task.' });
els.push({ type: 'text', x: 960, y: 905, align: 'center', size: 26, color: 'grey', text: 'Write SLOs on p95 or p99, never on the mean. ("The Tail at Scale", Dean and Barroso, 2013)' });
export default { height: 960, elements: els };
