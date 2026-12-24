// Lesson 11 story board: Black Friday at Kettle Help, three problems at the same time.
const els = [{ type: 'title', text: 'Black Friday at Kettle Help: three problems at once' }];
const cols = [60, 680, 1300];
const W = 560;
cols.forEach((x) => els.push({ type: 'box', x, y: 140, w: W, h: 640, color: 'grey' }));

// 1. The rush is faster than new GPUs
let x = cols[0];
els.push({ type: 'text', x: x + 30, y: 190, text: '1. The rush beats new GPUs', size: 30, bold: true, color: 'red' });
els.push({ type: 'line', x1: x + 60, y1: 560, x2: x + 530, y2: 560, color: 'grey' });
els.push({ type: 'line', x1: x + 60, y1: 560, x2: x + 60, y2: 250, color: 'grey' });
els.push({ type: 'line', x1: x + 60, y1: 540, x2: x + 250, y2: 540, color: 'pink' });
els.push({ type: 'line', x1: x + 250, y1: 540, x2: x + 280, y2: 300, color: 'pink' });
els.push({ type: 'line', x1: x + 280, y1: 300, x2: x + 530, y2: 300, color: 'pink' });
els.push({ type: 'line', x1: x + 60, y1: 390, x2: x + 460, y2: 390, color: 'green' });
els.push({ type: 'line', x1: x + 460, y1: 390, x2: x + 460, y2: 290, color: 'green' });
els.push({ type: 'line', x1: x + 460, y1: 290, x2: x + 530, y2: 290, color: 'green' });
els.push({ type: 'text', x: x + 75, y: 268, text: 'guests: 5 -> 85 req/s in 90 s', color: 'pink', size: 24 });
els.push({ type: 'text', x: x + 75, y: 420, text: 'capacity', color: 'green', size: 24 });
els.push({ type: 'box', x: x + 285, y: 305, w: 170, h: 80, text: 'not enough\nchefs', color: 'red', fill: 'solid', size: 22, rounded: false });
els.push({ type: 'text', x: x + 400, y: 470, text: 'new GPU replica\nready after 5-15 min', color: 'green', size: 23, align: 'center' });
els.push({ type: 'text', x: x + 30, y: 680, text: 'The spike peaks in 1-2 minutes.\nA cold start takes minutes.', size: 25 });

// 2. One big tenant eats the kitchen
x = cols[1];
els.push({ type: 'text', x: x + 30, y: 190, text: '2. One big order eats the kitchen', size: 30, bold: true, color: 'red' });
els.push({ type: 'text', x: x + 30, y: 260, text: 'A: "Where is my order?"', size: 25, color: 'blue' });
els.push({ type: 'box', x: x + 30, y: 285, w: 14, h: 50, color: 'blue', fill: 'solid', rounded: false });
els.push({ type: 'text', x: x + 60, y: 310, text: '2,700 units of GPU work', size: 23, color: 'grey' });
els.push({ type: 'text', x: x + 30, y: 390, text: 'B: "Summarise this 80-page contract"', size: 25, color: 'orange' });
els.push({ type: 'box', x: x + 30, y: 415, w: 500, h: 50, text: '115,000 units of GPU work', color: 'orange', fill: 'solid', size: 24, rounded: false });
els.push({ type: 'text', x: x + 30, y: 540, text: 'A request limit counts A and B\nas "1 request" each.\nB costs approx 43x more GPU work\n(67x more input).', size: 25 });
els.push({ type: 'text', x: x + 30, y: 680, text: 'Count tokens, not requests.', size: 25, color: 'green', bold: true });

// 3. Round-robin scatters the notebooks
x = cols[2];
els.push({ type: 'text', x: x + 30, y: 190, text: '3. Round-robin scatters notebooks', size: 30, bold: true, color: 'red' });
const tc = ['blue', 'yellow', 'purple', 'teal', 'pink', 'orange'];
[[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([cx, cy], i) => {
  const bx = x + 40 + cx * 250, by = 240 + cy * 170;
  els.push({ type: 'box', x: bx, y: by, w: 230, h: 150, color: 'white' });
  els.push({ type: 'text', x: bx + 115, y: by + 28, text: 'GPU replica ' + (i + 1), size: 22, align: 'center' });
  for (let k = 0; k < 5; k++) els.push({ type: 'box', x: bx + 15 + k * 42, y: by + 70, w: 34, h: 50, color: tc[(i + k) % 6], fill: 'solid', rounded: false });
});
els.push({ type: 'text', x: x + 30, y: 620, text: 'Every replica must keep every tenant\'s\nprompt notebook. The shelf is too small.', size: 24 });
els.push({ type: 'text', x: x + 30, y: 700, text: 'cache hits: 61% round-robin\n88% cache-aware with a load limit', size: 25, color: 'green' });

els.push({ type: 'text', x: 960, y: 850, text: 'The gateway is the host at the kitchen door: it decides which order goes to which kitchen, which order waits, and which order is refused.', size: 26, align: 'center', color: 'grey' });
export default { height: 910, elements: els };
