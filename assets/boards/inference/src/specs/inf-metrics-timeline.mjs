// One request's life: queue -> prefill -> streamed tokens. Where TTFT, ITL, TPOT and E2E come from.
const els = [{ type: 'title', text: 'One request, four numbers' }];
const y = 300, h = 90;
// time axis
els.push({ type: 'arrow', x1: 60, y1: 450, x2: 1860, y2: 450, color: 'grey' });
els.push({ type: 'text', x: 1860, y: 490, align: 'right', size: 26, color: 'grey', text: 'time' });
els.push({ type: 'text', x: 60, y: 160, size: 26, color: 'white', text: 'request arrives' });
els.push({ type: 'line', x1: 80, y1: 185, x2: 80, y2: 450, color: 'white', dashed: true });
// queue
els.push({ type: 'box', x: 90, y, w: 260, h, color: 'orange', text: 'waits in queue', textColor: 'orange', size: 28 });
// prefill
els.push({ type: 'box', x: 360, y, w: 350, h, color: 'blue', text: 'prefill: reads the prompt', textColor: 'blue', size: 28 });
// tokens
const xs = [710, 930, 1040, 1190, 1300, 1410, 1560, 1670];
for (const [i, x] of xs.entries()) {
  els.push({ type: 'box', x, y, w: 70, h, color: 'green', fill: 'hachure', hachureGap: 10, text: 't' + (i + 1), textColor: 'white', size: 24 });
}
els.push({ type: 'text', x: 1770, y: y + 45, size: 34, color: 'green', text: '...' });
// ITL gaps
els.push({ type: 'arrow', x1: 780, y1: 410, x2: 930, y2: 410, color: 'yellow', both: true });
els.push({ type: 'arrow', x1: 1110, y1: 410, x2: 1190, y2: 410, color: 'yellow', both: true });
els.push({ type: 'text', x: 1300, y: 510, align: 'center', size: 28, color: 'yellow', font: 'hand', text: 'ITL = each gap between two tokens' });
// TTFT bracket
els.push({ type: 'arrow', x1: 84, y1: 255, x2: 780, y2: 255, color: 'pink', both: true });
els.push({ type: 'text', x: 430, y: 212, align: 'center', size: 32, color: 'pink', font: 'hand', text: 'TTFT = queue + prefill (prefill emits t1)' });
// E2E bracket
els.push({ type: 'arrow', x1: 80, y1: 640, x2: 1820, y2: 640, color: 'purple', both: true });
els.push({ type: 'text', x: 950, y: 600, align: 'center', size: 32, color: 'purple', font: 'hand', text: 'E2E latency = until the last token' });
// formulas
els.push({ type: 'line', x1: 60, y1: 690, x2: 1860, y2: 690, color: 'grey', dashed: true });
els.push({ type: 'text', x: 80, y: 750, size: 32, color: 'green', text: 'TPOT = (E2E − TTFT) ÷ (output tokens − 1)   =   the mean of that request\'s ITL gaps' });
els.push({ type: 'text', x: 80, y: 815, size: 32, color: 'white', text: 'E2E  ≈  TTFT  +  TPOT × (output tokens − 1)' });
els.push({ type: 'text', x: 80, y: 880, size: 28, color: 'grey', text: 'User feels: TTFT = "is it alive?"   TPOT = "is it fast enough to read?"   E2E = "is the job done?"' });
export default { height: 950, elements: els };
