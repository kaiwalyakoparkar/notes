// Closed loop (--max-concurrency) vs open loop (--request-rate).
const els = [{ type: 'title', text: 'Two ways to send load: closed loop and open loop' }];
// closed
els.push({ type: 'text', x: 480, y: 160, align: 'center', size: 30, bold: true, color: 'blue', text: '--max-concurrency 4 (closed loop)' });
for (let i = 0; i < 4; i++) {
  els.push({ type: 'box', x: 100, y: 210 + i * 100, w: 200, h: 70, color: 'blue', fill: 'solid', text: 'user ' + (i + 1), size: 26 });
  els.push({ type: 'arrow', x1: 305, y1: 235 + i * 100, x2: 600, y2: 235 + i * 100, color: 'blue' });
  els.push({ type: 'arrow', x1: 600, y1: 260 + i * 100, x2: 305, y2: 260 + i * 100, color: 'blue', dashed: true });
}
els.push({ type: 'box', x: 610, y: 210, w: 230, h: 370, color: 'yellow', text: 'server', size: 30 });
els.push({ type: 'text', x: 480, y: 640, align: 'center', size: 26, text: 'Each user sends the next request only\nwhen the previous answer returns.\nAt most 4 in flight. Easy to compare.' });
els.push({ type: 'line', x1: 960, y1: 150, x2: 960, y2: 760, color: 'grey', dashed: true });
// open
els.push({ type: 'text', x: 1440, y: 160, align: 'center', size: 30, bold: true, color: 'red', text: '--request-rate 20 (open loop)' });
for (let i = 0; i < 9; i++) {
  els.push({ type: 'box', x: 1010 + (i % 3) * 70, y: 220 + Math.floor(i / 3) * 70, w: 54, h: 54, color: 'red', fill: 'solid', rounded: false });
}
els.push({ type: 'text', x: 1110, y: 500, align: 'center', size: 24, color: 'red', text: 'requests arrive\n~20 per second\n(Poisson), always' });
els.push({ type: 'arrow', x1: 1230, y1: 320, x2: 1330, y2: 320, color: 'red' });
for (let i = 0; i < 6; i++) els.push({ type: 'box', x: 1340 + i * 40, y: 290, w: 32, h: 60, color: 'orange', rounded: false });
els.push({ type: 'text', x: 1460, y: 390, align: 'center', size: 24, color: 'orange', text: 'queue' });
els.push({ type: 'box', x: 1600, y: 210, w: 230, h: 370, color: 'yellow', text: 'server', size: 30 });
els.push({ type: 'arrow', x1: 1585, y1: 320, x2: 1598, y2: 320, color: 'orange' });
els.push({ type: 'text', x: 1440, y: 640, align: 'center', size: 26, text: 'Arrivals do not wait for answers, like\nreal users on Black Friday. Above capacity,\nthe queue and TTFT grow without limit.' });
els.push({ type: 'text', x: 960, y: 800, align: 'center', size: 27, color: 'grey', text: 'Lesson 4 sweeps the closed loop (concurrency 1 / 4 / 16 / 64). Open-loop tests come back in Lesson 11.' });
export default { height: 850, elements: els };
