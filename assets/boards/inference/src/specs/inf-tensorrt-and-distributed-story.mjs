// Lesson 16 story: a bank wants Kettle Help on its own NVIDIA cluster, on a model that needs 2 nodes.
const els = [
  { type: 'title', text: 'The bank deal: NVIDIA only, and the model does not fit in one node' },
  { type: 'box', x: 60, y: 140, w: 560, h: 220, color: 'blue', text: 'The bank (a customer)\n\n"Run Kettle Help in OUR data\ncentre, on OUR NVIDIA cluster,\nwith a supported NVIDIA stack."', size: 25 },
  { type: 'arrow', x1: 630, y1: 250, x2: 740, y2: 250, color: 'grey' },
  { type: 'box', x: 750, y: 140, w: 520, h: 220, color: 'red', text: 'Their model choice:\nLlama-3.1-405B in BF16\n= ~810 GB of weights', size: 27 },
  { type: 'arrow', x1: 1280, y1: 250, x2: 1390, y2: 250, color: 'grey' },
  { type: 'box', x: 1400, y: 140, w: 460, h: 220, color: 'yellow', text: 'One H100 node\n= 8 x 80 GB = 640 GB\n\n810 > 640: needs 2 nodes', size: 27 },
];
// two nodes, 8 GPUs each
const node = (x, label) => {
  els.push({ type: 'box', x, y: 440, w: 860, h: 250, color: 'grey', text: '' });
  els.push({ type: 'text', x: x + 20, y: 470, text: label, color: 'grey', size: 24, bold: true });
  for (let i = 0; i < 8; i++) els.push({ type: 'box', x: x + 25 + i * 104, y: 510, w: 90, h: 80, color: 'green', fill: 'solid', text: 'GPU', size: 20 });
  els.push({ type: 'text', x: x + 430, y: 640, text: 'NVLink inside the node: ~450 GB/s each way', color: 'green', size: 23, align: 'center' });
};
node(60, 'Node 0 (leader, serves the API)');
node(1000, 'Node 1 (worker)');
els.push({ type: 'arrow', x1: 925, y1: 565, x2: 995, y2: 565, color: 'red', both: true, label: 'IB ~50 GB/s', lx: 960, ly: 725 });
els.push({ type: 'text', x: 60, y: 790, text: 'Your three questions for this lesson:', color: 'white', size: 28, bold: true });
els.push({ type: 'box', x: 60, y: 830, w: 570, h: 110, color: 'purple', text: '1. Which engine?\nTRT-LLM, vLLM or SGLang', size: 26 });
els.push({ type: 'box', x: 675, y: 830, w: 570, h: 110, color: 'purple', text: '2. How do 16 GPUs on\n2 nodes work as one model?', size: 26 });
els.push({ type: 'box', x: 1290, y: 830, w: 570, h: 110, color: 'purple', text: '3. What happens when\none GPU dies at 3 a.m.?', size: 26 });
export default { height: 990, elements: els };
