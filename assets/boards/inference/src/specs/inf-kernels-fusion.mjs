// Kernel fusion and the torch.compile pipeline
const els = [{ type: 'title', text: 'Fusion: fewer round trips to the pantry' }];
els.push({ type: 'text', x: 70, y: 150, text: 'Eager: 3 kernels', color: 'pink', font: 'hand', size: 34 });
const ops = ['matmul', '+ bias', 'GELU'];
ops.forEach((o, i) => {
  const x = 70 + i * 300;
  els.push({ type: 'box', x, y: 200, w: 200, h: 80, text: o, color: 'white', size: 26 });
  els.push({ type: 'box', x, y: 340, w: 200, h: 60, text: 'HBM', color: 'pink', size: 22, fill: 'hachure', hachureGap: 12, textColor: 'white' });
  els.push({ type: 'arrow', x1: x + 70, y1: 282, x2: x + 70, y2: 338, color: 'pink', label: 'write', size: 20, lx: x + 30, ly: 312 });
  if (i < 2) els.push({ type: 'arrow', x1: x + 200, y1: 370, x2: x + 340, y2: 282, color: 'grey', dashed: true });
});
els.push({ type: 'text', x: 70, y: 460, text: 'pink = write to HBM, grey dashed = read back.\nEach 4096 × 4096 FP16 result = 32 MB per trip.', color: 'pink', size: 24 });
els.push({ type: 'line', x1: 960, y1: 140, x2: 960, y2: 490, color: 'grey', dashed: true });
els.push({ type: 'text', x: 1010, y: 150, text: 'Fused: 1 matmul + 1 fused kernel', color: 'green', font: 'hand', size: 34 });
els.push({ type: 'box', x: 1010, y: 200, w: 220, h: 80, text: 'matmul', color: 'white', size: 26 });
els.push({ type: 'box', x: 1300, y: 200, w: 380, h: 80, text: 'bias + GELU in registers', color: 'green', size: 26 });
els.push({ type: 'arrow', x1: 1230, y1: 240, x2: 1298, y2: 240, color: 'green' });
els.push({ type: 'box', x: 1300, y: 340, w: 380, h: 60, text: 'HBM (written once)', color: 'green', size: 22, fill: 'hachure', hachureGap: 12, textColor: 'white' });
els.push({ type: 'arrow', x1: 1490, y1: 282, x2: 1490, y2: 338, color: 'green' });
els.push({ type: 'text', x: 1010, y: 450, text: 'element-wise ops are memory-bound: fusing them\nremoves whole HBM round trips', color: 'green', size: 24 });
els.push({ type: 'line', x1: 60, y1: 530, x2: 1860, y2: 530, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 585, text: 'torch.compile, step by step', color: 'yellow', font: 'hand', size: 36 });
const st = [['your Python\nmodel code', 'white'], ['TorchDynamo\ncapture FX graph\n+ guards', 'blue'], ['AOTAutograd\n(training only:\nbackward graph)', 'purple'], ['Inductor\nfuse ops, plan\nmemory', 'orange'], ['Triton kernels\n(GPU) / C++\n(CPU)', 'green']];
st.forEach(([t, c], i) => {
  const x = 70 + i * 360;
  els.push({ type: 'box', x, y: 630, w: 290, h: 140, text: t, color: c, size: 24 });
  if (i < 4) els.push({ type: 'arrow', x1: x + 292, y1: 700, x2: x + 358, y2: 700, color: 'white' });
});
els.push({ type: 'text', x: 430, y: 815, text: 'graph break: code Dynamo can not trace (print, .item(), some libraries)\n-> splits the graph, fewer fusions, back to Python', color: 'red', size: 23 });
export default { height: 880, elements: els };
