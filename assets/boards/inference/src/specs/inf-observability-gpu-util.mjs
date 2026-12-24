// Two GPUs, both "100%" in nvidia-smi.
const els = [{ type: 'title', text: 'Both GPUs show 100% in nvidia-smi' }];
function gpu(x0, busy, color, label, facts) {
  els.push({ type: 'box', x: x0, y: 150, w: 820, h: 520, color: 'white' });
  els.push({ type: 'text', x: x0 + 410, y: 195, text: label, color, align: 'center', size: 34, font: 'hand' });
  const cols = 12, rows = 6, s = 52, gap = 10;
  const gx = x0 + (820 - (cols * s + (cols - 1) * gap)) / 2;
  let n = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const on = busy(n++);
    els.push({ type: 'box', x: gx + c * (s + gap), y: 240 + r * (s + gap), w: s, h: s, color: on ? color : 'grey', fill: on ? 'solid' : undefined, rounded: false, stroke: on ? 2 : 1.2, roughness: 0.8 });
  }
  els.push({ type: 'text', x: x0 + 410, y: 640, text: 'nvidia-smi GPU-Util: 100%', color: 'yellow', align: 'center', size: 30, bold: true });
  facts.forEach((f, i) => els.push({ type: 'text', x: x0 + 20, y: 730 + i * 44, text: f, color: 'white', size: 27 }));
}
gpu(60, (n) => n < 3, 'pink', '1 user, small kernels', [
  'a kernel ran all the time -> "100%"',
  'SM activity: low',
  'tokens/s: approx 1 user worth',
]);
gpu(1040, (n) => n % 9 !== 0, 'green', '32 users, big batched kernels', [
  'same "100%"',
  'SM, tensor, DRAM activity: high, power: high',
  'tokens/s: many times more',
]);
els.push({ type: 'text', x: 60, y: 900, text: 'Illustration. Squares = SMs (an H100 SXM has 132). GPU-Util counts time with any kernel running, not how much of the GPU works.', color: 'grey', size: 24 });
els.push({ type: 'text', x: 60, y: 945, text: 'Use engine metrics + DCGM SM / tensor / DRAM activity + power instead.', color: 'yellow', size: 28 });
export default { height: 1000, elements: els };
