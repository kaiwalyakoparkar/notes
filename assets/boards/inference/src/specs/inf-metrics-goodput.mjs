// Throughput rises, goodput falls: the same GPU at two concurrency settings.
const els = [{ type: 'title', text: 'Throughput up, goodput down' }];
els.push({ type: 'text', x: 960, y: 130, align: 'center', size: 30, color: 'grey', text: 'SLO for this chat product:  TTFT ≤ 500 ms  and  TPOT ≤ 50 ms' });
els.push({ type: 'text', x: 960, y: 180, align: 'center', size: 24, color: 'grey', text: 'each square ≈ 1 finished request per second   (green = met the SLO, red = missed; squares rounded)' });
const cols = [
  { x: 120, color: 'green', head: 'concurrency 16', thr: '10.0 req/s', okText: '90 % meet SLO', good: '9.0 req/s' },
  { x: 1020, color: 'orange', head: 'concurrency 64', thr: '14.0 req/s', ok: 4.0, okText: '40 % meet SLO', good: '5.6 req/s' },
];
for (const c of cols) {
  els.push({ type: 'text', x: c.x + 380, y: 235, align: 'center', size: 40, font: 'hand', color: c.color, text: c.head });
  // 10 request icons per row, 1 row = 10 requests
  const total = c.head.includes('64') ? 14 : 10;
  const good = c.head.includes('64') ? 6 : 9;
  for (let i = 0; i < total; i++) {
    const col = i % 7, row = Math.floor(i / 7);
    const ok = i < good;
    els.push({ type: 'box', x: c.x + 40 + col * 100, y: 300 + row * 110, w: 80, h: 80, color: ok ? 'green' : 'red', fill: ok ? 'hachure' : undefined, hachureGap: 12, text: ok ? '✓' : '✗', textColor: 'white', size: 34 });
  }
  els.push({ type: 'text', x: c.x + 380, y: 560, align: 'center', size: 32, color: 'white', text: 'throughput  ' + c.thr });
  els.push({ type: 'text', x: c.x + 380, y: 615, align: 'center', size: 32, color: c.color, text: c.okText });
  els.push({ type: 'box', x: c.x + 140, y: 660, w: 480, h: 90, color: 'yellow', text: 'goodput  ' + c.good, textColor: 'yellow', size: 34, bold: true });
}
els.push({ type: 'line', x1: 960, y1: 210, x2: 960, y2: 760, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 830, align: 'center', size: 34, font: 'hand', color: 'pink', text: 'More requests finished, but fewer users were happy. Optimise goodput, not throughput.' });
els.push({ type: 'text', x: 960, y: 885, align: 'center', size: 26, color: 'grey', text: 'goodput = requests per second that meet every SLO target (DistServe, 2024)' });
export default { height: 940, elements: els };
