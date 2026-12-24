// GPU memory hierarchy as a kitchen, H100 SXM numbers (approx).
const els = [{ type: 'title', text: 'Inside an H100: fast and tiny, or big and slow' }];
const lv = [
  { name: 'registers', kit: "chef's hands", size: '256 KB per SM\n(~33 MB total)', speed: 'fastest, 1 clock', c: 'pink', w: 230 },
  { name: 'shared memory / L1\n(SRAM)', kit: 'cutting board', size: 'up to 228 KB\nper SM', speed: 'tens of TB/s\n(all SMs together)', c: 'orange', w: 300 },
  { name: 'L2 cache', kit: 'shared counter', size: '50 MB', speed: 'several TB/s', c: 'yellow', w: 300 },
  { name: 'HBM3 (VRAM)', kit: 'pantry shelf', size: '80 GB', speed: '3.35 TB/s', c: 'blue', w: 330 },
  { name: 'CPU RAM', kit: 'warehouse across\nthe street (PCIe)', size: 'hundreds of GB', speed: '~64 GB/s per\ndirection (PCIe 5)', c: 'grey', w: 330 },
];
let x = 60;
const xs = [];
for (const l of lv) { xs.push(x); x += l.w + 50; }
lv.forEach((l, i) => {
  const x = xs[i];
  els.push({ type: 'text', x: x + l.w / 2, y: 175, align: 'center', size: 26, font: 'hand', color: l.c, text: l.kit });
  els.push({ type: 'box', x, y: 230, w: l.w, h: 130, color: l.c, text: l.name, textColor: l.c, size: 28, bold: true });
  els.push({ type: 'text', x: x + l.w / 2, y: 430, align: 'center', size: 26, color: 'white', text: l.size });
  els.push({ type: 'text', x: x + l.w / 2, y: 520, align: 'center', size: 26, color: l.c, text: l.speed });
  if (i < lv.length - 1) els.push({ type: 'arrow', x1: x + l.w + 4, y1: 295, x2: xs[i + 1] - 6, y2: 295, color: 'grey', both: true });
});
els.push({ type: 'arrow', x1: 120, y1: 610, x2: 1800, y2: 610, color: 'white' });
els.push({ type: 'text', x: 120, y: 650, size: 26, color: 'white', text: 'faster, smaller, closer to the cores' });
els.push({ type: 'text', x: 1800, y: 650, align: 'right', size: 26, color: 'white', text: 'bigger, slower, further away' });
els.push({ type: 'line', x1: 60, y1: 710, x2: 1860, y2: 710, color: 'grey', dashed: true });
els.push({ type: 'box', x: 60, y: 750, w: 560, h: 150, color: 'green', text: '132 SMs (the chefs)\neach: 4 tensor cores\n+ 128 CUDA cores', textColor: 'green', size: 28 });
els.push({ type: 'text', x: 680, y: 790, size: 30, color: 'white', text: 'Tensor cores: ~989 TFLOP/s BF16 (matrix maths). CUDA cores: ~67 TFLOP/s FP32.' });
els.push({ type: 'text', x: 680, y: 860, size: 30, color: 'yellow', text: 'The weights live in HBM. Every decode step walks to the pantry for all of them.' });
export default { height: 950, elements: els };
