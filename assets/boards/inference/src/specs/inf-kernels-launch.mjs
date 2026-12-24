// Kernel launches: eager gaps vs one CUDA graph replay
const els = [{ type: 'title', text: 'Small-batch decode: the gaps cost more than the work' }];
const row = (y, label, c, items) => {
  els.push({ type: 'text', x: 60, y: y + 35, text: label, color: c, font: 'hand', size: 30 });
  for (const [x, w, t, col, fill] of items) els.push({ type: 'box', x, y, w, h: 70, text: t, color: col, size: 18, fill, hachureGap: 10, textColor: 'white', rounded: false });
};
// eager CPU row
const ks = ['norm', 'qkv', 'rope', 'attn', 'o-proj', 'add', 'norm', 'mlp-up', 'act', 'mlp-down'];
row(170, 'CPU (Python)', 'blue', ks.map((k, i) => [330 + i * 150, 60, '', 'blue', 'solid']));
els.push({ type: 'text', x: 330, y: 270, text: 'each launch: Python + PyTorch + CUDA driver ≈ 5-10 µs', color: 'blue', size: 24 });
row(310, 'GPU (eager)', 'pink', ks.map((k, i) => [380 + i * 150, 100, k, 'pink', 'hachure']));
els.push({ type: 'text', x: 380, y: 415, text: 'kernel runs ~2-20 µs, then the GPU WAITS for the next launch (gaps)', color: 'pink', size: 24 });
els.push({ type: 'text', x: 505, y: 345, text: 'idle', color: 'grey', font: 'hand', size: 20, align: 'center' });
els.push({ type: 'line', x1: 60, y1: 470, x2: 1860, y2: 470, color: 'grey', dashed: true });
// graph row
els.push({ type: 'text', x: 60, y: 545, text: 'CPU (graph)', color: 'blue', font: 'hand', size: 30 });
els.push({ type: 'box', x: 330, y: 510, w: 60, h: 70, text: '', color: 'blue', fill: 'solid', rounded: false });
els.push({ type: 'text', x: 410, y: 545, text: '1 launch: replay the whole recorded step', color: 'blue', size: 24 });
row(620, 'GPU (graph)', 'green', ks.map((k, i) => [380 + i * 100, 100, k, 'green', 'hachure']));
els.push({ type: 'text', x: 1420, y: 655, text: 'back to back,\nno gaps', color: 'green', size: 26 });
els.push({ type: 'line', x1: 60, y1: 740, x2: 1860, y2: 740, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 790, text: 'Qwen2.5-0.5B on an H100, batch 1: weights read ≈ 0.3 ms, but ~300 kernels × ~5 µs ≈ 1.5 ms of launches.', color: 'white', size: 27 });
els.push({ type: 'text', x: 60, y: 840, text: 'CUDA graph = record the launches once, replay them with one call. Cost: memory per captured batch size + startup time.', color: 'yellow', size: 27 });
els.push({ type: 'text', x: 60, y: 890, text: 'Kitchen: the head chef stops shouting one step at a time and hands over the whole recipe card.', color: 'grey', size: 25 });
export default { height: 940, elements: els };
