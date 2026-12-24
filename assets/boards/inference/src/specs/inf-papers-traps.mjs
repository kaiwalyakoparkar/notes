// Reading a paper's evaluation: three traps.
const els = [
  { type: 'title', text: 'Before you trust a headline number, check three things' },
  { type: 'box', x: 60, y: 150, w: 570, h: 330, color: 'orange', text: '1. The baseline\n\nWas it tuned?\nSame hardware?\nSame batch size?', size: 28 },
  { type: 'box', x: 675, y: 150, w: 570, h: 330, color: 'purple', text: '2. The metric\n\nThroughput at what latency?\np50 or p99?\nTokens/s of input, output\nor total?', size: 28 },
  { type: 'box', x: 1290, y: 150, w: 570, h: 330, color: 'teal', text: '3. The era\n\nMeasured on the GPUs and\nengines of its year.\n"How big the idea was then",\nnot what you get today.', size: 28 },
  { type: 'text', x: 60, y: 560, text: 'The same idea, two baselines:', color: 'white', size: 28, bold: true },
  { type: 'box', x: 60, y: 600, w: 1500, h: 80, color: 'red', fill: 'solid', text: '30x faster than a weak, untuned baseline', size: 27 },
  { type: 'box', x: 60, y: 710, w: 70, h: 80, color: 'green', fill: 'solid', text: '', size: 27 },
  { type: 'text', x: 160, y: 750, text: 'can be less than 1.5x faster than a strong, tuned baseline', color: 'green', size: 27 },
  { type: 'text', x: 60, y: 860, text: 'Kitchen: "our new knife cuts 30x faster" means little if the old knife was never sharpened.', color: 'white', size: 26 },
];
export default { height: 910, elements: els };
