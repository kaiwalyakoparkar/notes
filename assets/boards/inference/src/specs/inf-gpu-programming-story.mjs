// Lesson 15 story: the GPU waits for Python. 30 tokens/s measured vs ~3,000 possible.
const els = [
  { type: 'title', text: 'The 30 tokens/s mystery: a fast chef with an empty ticket rail' },
  { type: 'box', x: 60, y: 140, w: 860, h: 130, color: 'green', text: 'Roofline says: ~3,000 tokens/s\n0.5B model = 1 GB of weights, H100 = 3.35 TB/s', size: 28 },
  { type: 'box', x: 1000, y: 140, w: 860, h: 130, color: 'red', text: 'Your test script says: 30 tokens/s\n100 times slower. Is the GPU broken?', size: 28 },
  { type: 'text', x: 60, y: 350, text: 'CPU (Python)', color: 'blue', size: 28, bold: true },
  { type: 'text', x: 60, y: 480, text: 'GPU', color: 'pink', size: 28, bold: true },
];
// CPU row: full of launch work
for (let i = 0; i < 12; i++) els.push({ type: 'box', x: 300 + i * 130, y: 320, w: 120, h: 60, color: 'blue', text: 'launch', size: 20 });
// GPU row: thin slivers, big gaps
for (let i = 0; i < 12; i++) els.push({ type: 'box', x: 395 + i * 130, y: 450, w: 25, h: 60, color: 'pink', fill: 'solid', text: '' });
els.push({ type: 'text', x: 960, y: 560, text: 'thin pink slivers = kernels.  White space = the GPU waits for the next ticket.', color: 'pink', size: 26, align: 'center' });
els.push({ type: 'arrow', x1: 60, y1: 610, x2: 1860, y2: 610, color: 'grey', label: 'time (one decode step)', lx: 960, ly: 640 });
els.push({ type: 'line', x1: 40, y1: 690, x2: 1880, y2: 690, color: 'grey', dashed: true });
els.push({ type: 'box', x: 60, y: 730, w: 1100, h: 130, color: 'yellow', text: 'The interview question:\n"Write a fused softmax in Triton and tell me why it is faster."', size: 28 });
els.push({ type: 'arrow', x1: 1170, y1: 795, x2: 1290, y2: 795, color: 'grey' });
els.push({ type: 'box', x: 1300, y: 730, w: 560, h: 130, color: 'purple', text: 'Both answers live one layer\nbelow the serving engine', size: 28 });
els.push({ type: 'text', x: 60, y: 920, text: 'Kitchen: the chef cooks each dish in seconds, but the waiter writes tickets slowly. The chef stands still most of the night.', color: 'white', size: 26 });
export default { height: 970, elements: els };
