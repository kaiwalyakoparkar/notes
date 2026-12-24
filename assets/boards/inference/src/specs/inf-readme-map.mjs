// Section map: five stages, each with its pages and its proof (deliverable).
const stages = [
  { x: 40, color: 'blue', dim: 'rgba(92,184,255,0.35)', head: 'Week 1-2\nFoundations', items: 'metrics\nKV cache maths\nGPU + roofline\nfirst benchmark', proof: 'benchmark repo\n+ TTFT/TPOT table' },
  { x: 410, color: 'green', dim: 'rgba(126,227,111,0.35)', head: 'Week 3-4\nEngines', items: 'vLLM internals\nSGLang + local\nagent workloads', proof: 'vLLM vs SGLang\nprefix-cache impact' },
  { x: 780, color: 'orange', dim: 'rgba(255,169,77,0.35)', head: 'Week 5-6\nOptimization', items: 'quantization\nspeculative decoding\nkernels', proof: 'quality vs speed\nvs memory matrix' },
  { x: 1150, color: 'pink', dim: 'rgba(255,111,181,0.35)', head: 'Week 7-8\nPlatform', items: 'gateway + routing\nobservability\nmulti-GPU\ncapstone router', proof: 'local0 v2 router\n+ cost dashboard' },
  { x: 1520, color: 'purple', dim: 'rgba(194,155,255,0.35)', head: 'Month 3\nDepth', items: 'PyTorch / CUDA / Triton\nTensorRT-LLM\nsix papers\neconomics + interviews', proof: '2 deep blogs\n+ talk proposal' },
];
const W = 360;
const els = [{ type: 'title', text: 'Inference engineering: the route' }];
els.push({ type: 'text', x: 960, y: 140, align: 'center', size: 30, color: 'grey', text: 'Each stage ends with proof you can show: a repo, a chart, a number.' });
for (const [i, s] of stages.entries()) {
  els.push({ type: 'box', x: s.x, y: 200, w: W, h: 120, color: s.color, fill: 'hachure', hachureGap: 14, fillColor: s.dim, text: s.head, textColor: 'white', bold: true, size: 32 });
  els.push({ type: 'box', x: s.x, y: 350, w: W, h: 230, color: s.color, text: s.items, size: 27, textColor: 'white' });
  els.push({ type: 'arrow', x1: s.x + W / 2, y1: 590, x2: s.x + W / 2, y2: 650, color: s.color });
  els.push({ type: 'box', x: s.x + 20, y: 660, w: W - 40, h: 120, color: 'yellow', text: s.proof, size: 26, textColor: 'yellow' });
}
els.push({ type: 'line', x1: 40, y1: 830, x2: 1880, y2: 830, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 885, align: 'center', size: 34, font: 'hand', color: 'yellow', text: 'Daily rule: 1 h learn  +  1 h build / benchmark  +  write the number down' });
export default { height: 950, elements: els };
