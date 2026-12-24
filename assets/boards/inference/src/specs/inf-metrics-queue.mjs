// Queueing: Little's law on the order rail, and how wait explodes near full load (M/M/1).
const els = [{ type: 'title', text: 'The dinner rush: orders wait on the rail before the chef starts' }];
// left: the rail
els.push({ type: 'text', x: 470, y: 160, align: 'center', size: 30, bold: true, text: "Little's law: L = λ × W" });
els.push({ type: 'text', x: 470, y: 215, align: 'center', size: 26, color: 'grey', text: '20 requests/s × 6 s each = 120 requests in flight' });
for (let i = 0; i < 8; i++) {
  els.push({ type: 'box', x: 70 + i * 52, y: 300, w: 44, h: 70, color: 'blue', fill: 'solid', rounded: false });
}
els.push({ type: 'text', x: 280, y: 410, align: 'center', size: 24, color: 'blue', text: '64 slots running (--max-num-seqs 64)' });
for (let i = 0; i < 7; i++) {
  els.push({ type: 'box', x: 520 + i * 52, y: 300, w: 44, h: 70, color: 'orange', rounded: false });
}
els.push({ type: 'text', x: 700, y: 410, align: 'center', size: 24, color: 'orange', text: '56 requests wait on the rail' });
els.push({ type: 'text', x: 470, y: 500, align: 'center', size: 26, text: 'Waiting makes W longer, so L grows,\nso more requests wait. The queue grows\nuntil traffic drops or you add a replica.' });
els.push({ type: 'line', x1: 950, y1: 150, x2: 950, y2: 820, color: 'grey', dashed: true });
// right: utilisation bars
els.push({ type: 'text', x: 1420, y: 160, align: 'center', size: 30, bold: true, text: 'Wait in queue = ρ ÷ (1 − ρ) × service time' });
const bars = [['50%', 1.0], ['70%', 2.3], ['80%', 4.0], ['90%', 9.0], ['95%', 19]];
const base = 760, scale = 26;
bars.forEach(([u, w], i) => {
  const x = 1040 + i * 165, h = Math.round(w * scale);
  els.push({ type: 'box', x, y: base - h, w: 110, h, color: i >= 3 ? 'red' : 'green', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: x + 55, y: base - h - 28, align: 'center', size: 28, bold: true, color: i >= 3 ? 'red' : 'green', text: w.toFixed(w < 10 ? 1 : 0) + '×' });
  els.push({ type: 'text', x: x + 55, y: base + 32, align: 'center', size: 26, text: u });
});
els.push({ type: 'text', x: 1420, y: 840, align: 'center', size: 26, color: 'grey', text: 'utilisation ρ (how busy the server is)' });
els.push({ type: 'text', x: 960, y: 910, align: 'center', size: 28, text: 'The last 10-20% of utilisation costs most of the latency. Teams target ~60-80% of measured capacity.' });
export default { height: 960, elements: els };
