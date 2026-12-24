// CPU queues kernels; GPU runs them later. Why timing needs synchronize.
const els = [
  { type: 'title', text: 'The CPU only queues work. The GPU runs it later.' },
  { type: 'text', x: 60, y: 160, text: 'CPU (Python)', color: 'blue', size: 32, font: 'hand' },
  { type: 'text', x: 60, y: 330, text: 'GPU\n(1 stream)', color: 'pink', size: 32, font: 'hand' },
];
// CPU launches: short ticks
for (let i = 0; i < 6; i++) els.push({ type: 'box', x: 380 + i * 90, y: 130, w: 70, h: 60, color: 'blue', text: `k${i + 1}`, size: 24, font: 'hand' });
els.push({ type: 'box', x: 930, y: 130, w: 300, h: 60, color: 'green', text: 't1 = time() ... "done?"', size: 22 });
// GPU kernels: long blocks, starting later
const gx = [430, 690, 950, 1210, 1470, 1730 - 30];
for (let i = 0; i < 5; i++) els.push({ type: 'box', x: 430 + i * 250, y: 300, w: 235, h: 70, color: 'pink', textColor: 'white', text: `kernel ${i + 1}`, size: 24 });
els.push({ type: 'box', x: 1680, y: 300, w: 180, h: 70, color: 'pink', textColor: 'white', text: 'kernel 6', size: 24 });
els.push({ type: 'arrow', x1: 415, y1: 195, x2: 470, y2: 295, color: 'grey', dashed: true });
els.push({ type: 'arrow', x1: 505, y1: 195, x2: 720, y2: 295, color: 'grey', dashed: true });
els.push({ type: 'line', x1: 1140, y1: 205, x2: 1140, y2: 400, color: 'green', dashed: true });
els.push({ type: 'text', x: 1155, y: 420, text: 'wrong t1: GPU is only at kernel 3', color: 'green', size: 26 });
els.push({ type: 'line', x1: 1860, y1: 205, x2: 1860, y2: 400, color: 'yellow', dashed: true });
els.push({ type: 'text', x: 1850, y: 465, text: 'torch.cuda.synchronize() waits here: right t1', color: 'yellow', size: 26, align: 'right' });
els.push({ type: 'arrow', x1: 60, y1: 500, x2: 1860, y2: 500, color: 'grey', label: 'time', lx: 960, ly: 530 });
// measured numbers
els.push({ type: 'text', x: 60, y: 600, text: 'Measured on a Mac (MPS), 20 x matmul 4096 x 4096:', color: 'white', size: 30, bold: true });
els.push({ type: 'box', x: 60, y: 640, w: 860, h: 120, color: 'red', text: 'no sync:  0.7 ms\n"3,861 TFLOP/s"  (impossible)', size: 30 });
els.push({ type: 'box', x: 1000, y: 640, w: 860, h: 120, color: 'green', text: 'with sync:  439 ms\n6.3 TFLOP/s  (real)', size: 30 });
els.push({ type: 'text', x: 60, y: 820, text: 'Same on NVIDIA: kernel launches return at once. Always synchronize (or use CUDA events) before you read the clock.', color: 'orange', size: 27 });
els.push({ type: 'text', x: 60, y: 865, text: 'Kitchen: the waiter drops 6 tickets on the rail in 1 second. The food is not cooked yet.', color: 'white', size: 27 });
export default { height: 920, elements: els };
