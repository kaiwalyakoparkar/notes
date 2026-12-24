// Unfused vs fused softmax: trips to HBM.
const els = [
  { type: 'title', text: 'Kernel fusion: fewer walks to the pantry' },
  { type: 'text', x: 60, y: 150, text: 'Unfused softmax in PyTorch eager: 5 kernels', color: 'red', size: 30, bold: true },
];
const steps = ['max', 'x - max', 'exp', 'sum', 'divide'];
steps.forEach((s, i) => {
  const x = 60 + i * 370;
  els.push({ type: 'box', x, y: 190, w: 300, h: 80, color: 'red', text: s, size: 30, font: 'hand' });
  els.push({ type: 'arrow', x1: x + 110, y1: 370, x2: x + 110, y2: 280, color: 'pink' });
  els.push({ type: 'arrow', x1: x + 190, y1: 280, x2: x + 190, y2: 370, color: 'orange' });
});
els.push({ type: 'box', x: 60, y: 380, w: 1780, h: 70, color: 'pink', text: 'HBM: every step reads its input from HBM and writes its result back to HBM', size: 27 });
els.push({ type: 'text', x: 60, y: 490, text: 'Traffic for an M x N matrix: read ~5MN, write ~3MN elements = ~8MN', color: 'red', size: 28 });
els.push({ type: 'line', x1: 60, y1: 540, x2: 1860, y2: 540, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 590, text: 'Fused softmax in Triton: 1 kernel, one program per row', color: 'green', size: 30, bold: true });
els.push({ type: 'box', x: 460, y: 630, w: 1000, h: 110, color: 'green', text: 'load row -> max -> subtract -> exp -> sum -> divide -> store\n(all in registers / shared memory on one SM)', size: 27 });
els.push({ type: 'arrow', x1: 760, y1: 840, x2: 760, y2: 750, color: 'pink', label: 'read once', lx: 640, ly: 795 });
els.push({ type: 'arrow', x1: 1160, y1: 750, x2: 1160, y2: 840, color: 'orange', label: 'write once', lx: 1290, ly: 795 });
els.push({ type: 'box', x: 60, y: 850, w: 1780, h: 70, color: 'pink', text: 'HBM', size: 27 });
els.push({ type: 'text', x: 60, y: 965, text: 'Traffic: read MN, write MN = 2MN.  About 4x less. Softmax is memory-bound, so it runs up to ~4x faster.', color: 'green', size: 28 });
els.push({ type: 'text', x: 60, y: 1010, text: 'FlashAttention is the same idea for attention: the big N x N score matrix never goes to HBM.', color: 'yellow', size: 28 });
export default { height: 1060, elements: els };
