// Lesson 12: histogram buckets, and why the average hides the slow users.
const els = [{ type: 'title', text: 'Percentiles, buckets, and why the average lies' }];
// Left: bucket ladder
els.push({ type: 'text', x: 60, y: 160, text: 'A histogram keeps counts in fixed buckets, not exact values', size: 28, bold: true, color: 'blue' });
const edges = ['0.25', '0.5', '0.75', '1.0', '2.5', '5.0'];
edges.forEach((e, i) => {
  const x = 80 + i * 140;
  const hit = e === '2.5';
  els.push({ type: 'box', x, y: 230, w: 120, h: 90, text: 'le=' + e, color: hit ? 'orange' : 'blue', fill: 'solid', size: 24, rounded: false });
});
els.push({ type: 'arrow', x1: 690, y1: 420, x2: 650, y2: 330, color: 'orange' });
els.push({ type: 'text', x: 560, y: 450, text: 'true p95 = 1.7 s lies between\nthe 1.0 and 2.5 edges', size: 24, color: 'orange' });
els.push({ type: 'text', x: 80, y: 560, text: 'Prometheus guesses inside the bucket:\nit may report 1.4 s or 2.1 s.\nThere is no 2.0 edge in vLLM\'s TTFT buckets.', size: 25 });
els.push({ type: 'text', x: 80, y: 690, text: 'For a tight SLO, count "share of requests\nunder 1.0 s" on an exact edge.', size: 25, color: 'green', bold: true });
// Divider
els.push({ type: 'line', x1: 990, y1: 150, x2: 990, y2: 780, color: 'grey', dashed: true });
// Right: average vs p95
els.push({ type: 'text', x: 1040, y: 160, text: '100 requests: the average hides 10 users', size: 28, bold: true, color: 'red' });
for (let i = 0; i < 100; i++) {
  const col = i % 20, row = Math.floor(i / 20);
  const slow = i >= 90;
  els.push({ type: 'box', x: 1050 + col * 40, y: 220 + row * 44, w: 32, h: 34, color: slow ? 'red' : 'green', fill: 'solid', rounded: false });
}
els.push({ type: 'text', x: 1050, y: 480, text: '90 requests at 0.3 s (green), 10 requests at 8 s (red)', size: 24 });
els.push({ type: 'box', x: 1050, y: 540, w: 360, h: 110, text: 'average\n1.07 s "fine"', color: 'yellow', fill: 'solid', size: 27 });
els.push({ type: 'box', x: 1450, y: 540, w: 360, h: 110, text: 'p95\n8 s "1 user in 10 suffers"', color: 'red', fill: 'solid', size: 27 });
els.push({ type: 'text', x: 1050, y: 720, text: 'You cannot average two p95 values either.\nSum the bucket rates first, then take the quantile.', size: 25 });
export default { height: 820, elements: els };
