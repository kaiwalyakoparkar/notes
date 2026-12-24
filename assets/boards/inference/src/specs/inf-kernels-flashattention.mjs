// Standard attention vs FlashAttention: where the N x N matrix lives
const els = [{ type: 'title', text: 'FlashAttention: never write the N × N matrix to HBM' }];
// left: standard
els.push({ type: 'text', x: 70, y: 150, text: 'Standard attention: 4 trips to the pantry', color: 'pink', font: 'hand', size: 34 });
const L = [['Q · Kᵀ', 'S = N × N scores'], ['softmax(S)', 'P = N × N'], ['P · V', 'O = N × d']];
L.forEach(([op, out], i) => {
  const y = 210 + i * 150;
  els.push({ type: 'box', x: 70, y, w: 260, h: 90, text: op, color: 'white', size: 28 });
  els.push({ type: 'arrow', x1: 330, y1: y + 45, x2: 520, y2: y + 45, color: 'pink', label: i < 2 ? 'write' : 'write', size: 22 });
  els.push({ type: 'box', x: 520, y, w: 330, h: 90, text: out, color: 'pink', size: 26, fill: i < 2 ? 'hachure' : undefined, hachureGap: 14, textColor: 'white' });
  if (i < 2) els.push({ type: 'arrow', x1: 685, y1: y + 92, x2: 200, y2: y + 148, color: 'grey', dashed: true, label: 'read back', size: 22, lx: 470, ly: y + 108 });
});
els.push({ type: 'text', x: 70, y: 690, text: 'N = 8,192, 32 heads, FP16: S alone = 4.3 GB per layer\nmemory O(N²), time set by HBM traffic', color: 'pink', size: 25 });
els.push({ type: 'line', x1: 960, y1: 140, x2: 960, y2: 760, color: 'grey', dashed: true });
// right: flash
els.push({ type: 'text', x: 1010, y: 150, text: 'FlashAttention: one fused kernel', color: 'green', font: 'hand', size: 34 });
els.push({ type: 'box', x: 1010, y: 210, w: 850, h: 320, text: '', color: 'green' });
els.push({ type: 'text', x: 1035, y: 245, text: 'on-chip SRAM (~20-30 MB total, ~10× faster than HBM)', color: 'green', size: 24 });
['Q tile', 'K tile j', 'V tile j'].forEach((t, i) => els.push({ type: 'box', x: 1040 + i * 200, y: 290, w: 170, h: 80, text: t, color: i ? 'blue' : 'yellow', size: 24 }));
els.push({ type: 'box', x: 1640, y: 290, w: 190, h: 80, text: 'scores\n(tile only)', color: 'pink', size: 22 });
els.push({ type: 'box', x: 1040, y: 410, w: 790, h: 90, text: 'running max m, running sum l, running output O\n(online softmax: rescale as each tile arrives)', color: 'orange', size: 23 });
els.push({ type: 'arrow', x1: 1300, y1: 610, x2: 1300, y2: 532, color: 'blue', label: 'stream K, V tiles in', size: 24, lx: 1300, ly: 640 });
els.push({ type: 'arrow', x1: 1640, y1: 532, x2: 1640, y2: 610, color: 'green', label: 'write O once', size: 24, lx: 1640, ly: 640 });
els.push({ type: 'text', x: 1010, y: 700, text: 'exact same result (not an approximation)\nextra memory O(N): only m and l per row (~2 MB)', color: 'green', size: 25 });
els.push({ type: 'line', x1: 60, y1: 780, x2: 1860, y2: 780, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 830, text: 'Same FLOPs (a little more: recompute in backward). Far fewer HBM bytes. That is the whole speedup.', color: 'yellow', size: 28 });
export default { height: 880, elements: els };
