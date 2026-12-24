// Mac Ollama result: model size x tokens/s is roughly constant = effective memory bandwidth.
const els = [{ type: 'title', text: 'Bigger book, slower walk: size × tokens/s stays about the same' }];
const rows = [
  ['qwen2.5:1.5b (4-bit)', 0.99, 168, 166],
  ['llama3.2:3b (4-bit)', 2.0, 102, 204],
  ['llama3.2:3b-instruct-q8_0 (8-bit)', 3.4, 67, 226],
];
els.push({ type: 'text', x: 300, y: 170, align: 'center', size: 26, color: 'grey', text: 'model on disk (GB)' });
els.push({ type: 'text', x: 960, y: 170, align: 'center', size: 26, color: 'grey', text: 'decode tokens/s' });
els.push({ type: 'text', x: 1600, y: 170, align: 'center', size: 26, color: 'grey', text: 'size × tokens/s (GB/s)' });
rows.forEach(([name, gb, tps, bw], i) => {
  const y = 230 + i * 170;
  els.push({ type: 'text', x: 80, y: y - 10, size: 26, bold: true, text: name });
  els.push({ type: 'box', x: 80, y: y + 20, w: Math.round(gb * 130), h: 60, color: 'pink', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: 80 + Math.round(gb * 130) + 12, y: y + 50, size: 26, color: 'pink', text: gb + ' GB' });
  els.push({ type: 'box', x: 760, y: y + 20, w: Math.round(tps * 2.2), h: 60, color: 'green', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: 760 + Math.round(tps * 2.2) + 12, y: y + 50, size: 26, color: 'green', text: String(tps) });
  els.push({ type: 'box', x: 1400, y: y + 20, w: Math.round(bw * 1.6), h: 60, color: 'blue', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: 1400 + Math.round(bw * 1.6) + 12, y: y + 50, size: 26, color: 'blue', text: '~' + bw });
});
els.push({ type: 'line', x1: 60, y1: 740, x2: 1860, y2: 740, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 795, align: 'center', size: 29, text: 'The product is ~170-230 GB/s on an M4 Pro (datasheet: 273 GB/s). That is the speed of the walk.' });
els.push({ type: 'text', x: 960, y: 845, align: 'center', size: 26, color: 'grey', text: 'If decode were limited by maths, this product would not stay constant. Measured with Ollama for Lesson 3.' });
export default { height: 900, elements: els };
