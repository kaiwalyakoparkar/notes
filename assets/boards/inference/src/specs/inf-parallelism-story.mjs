// Lesson 13 story board: a 70B recipe book does not fit one shelf, and the three reasons to use more GPUs.
const els = [{ type: 'title', text: 'A 70B model for 200 engineers: the book is bigger than the shelf' }];
// Left: book vs shelf
els.push({ type: 'text', x: 60, y: 160, text: 'The enterprise request', size: 30, bold: true, color: 'blue' });
els.push({ type: 'text', x: 60, y: 215, text: 'Kettle Agent on Llama-3.1-70B, 200 engineers at peak', size: 25 });
els.push({ type: 'box', x: 60, y: 270, w: 760, h: 120, text: 'Recipe book: Llama-3.1-70B in BF16\n70.6 B parameters x 2 bytes = approx 141 GB', color: 'purple', fill: 'solid', size: 26, rounded: false });
els.push({ type: 'box', x: 60, y: 440, w: 430, h: 120, text: 'One shelf: one H100\n80 GB of HBM', color: 'pink', fill: 'solid', size: 26, rounded: false });
els.push({ type: 'box', x: 490, y: 440, w: 330, h: 120, text: 'does not fit\n(61 GB short)', color: 'red', size: 26, rounded: false, dashed: true });
els.push({ type: 'text', x: 60, y: 620, text: '...and the 200 guests\' notebooks (KV cache)\nneed approx 164 GB more on top.', size: 25 });
// Divider
els.push({ type: 'line', x1: 900, y1: 150, x2: 900, y2: 760, color: 'grey', dashed: true });
// Right: three reasons
els.push({ type: 'text', x: 960, y: 160, text: 'Three reasons to use more GPUs. Name the reason first.', size: 28, bold: true });
const r = [
  ['The model does not fit', '141 GB > 80 GB', 'split the model:\ntensor or pipeline parallel', 'red'],
  ['One GPU is too\nslow per token', 'read 141 GB per step:\napprox 42 ms per token', 'split the model:\ntensor parallel', 'orange'],
  ['One GPU serves\ntoo few users', 'Llama-3.1-8B fits, but\nyou need 50 req/s,\none replica gives 12', 'copy the model:\ndata parallel (replicas)', 'green'],
];
r.forEach(([name, why, fix, c], i) => {
  const y = 220 + i * 180;
  els.push({ type: 'box', x: 960, y, w: 300, h: 140, text: name, color: c, fill: 'solid', size: 24 });
  els.push({ type: 'text', x: 1290, y: y + 70, text: why, size: 23 });
  els.push({ type: 'arrow', x1: 1550, y1: y + 70, x2: 1590, y2: y + 70, color: 'grey' });
  els.push({ type: 'text', x: 1605, y: y + 70, text: fix, size: 23, color: c });
});
els.push({ type: 'text', x: 960, y: 820, text: 'Kitchen picture: split the recipe book across several kitchens, and the chefs must talk while they cook.', size: 25, align: 'center', color: 'grey' });
export default { height: 870, elements: els };
