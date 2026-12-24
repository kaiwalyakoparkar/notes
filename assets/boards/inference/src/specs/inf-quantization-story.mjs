// Lesson 8 story board: the GPU budget is cut, Kettle Help must fit on a 24 GB card
const els = [{ type: 'title', text: 'The budget cut: same model, a smaller GPU' }];
// before
els.push({ type: 'text', x: 70, y: 160, text: 'Before: one H100 80 GB  (about $2-3 / hour)', color: 'grey', size: 30, bold: true });
els.push({ type: 'box', x: 70, y: 195, w: 1780, h: 90, color: 'white', text: '', rounded: false });
els.push({ type: 'box', x: 74, y: 199, w: 338, h: 82, color: 'blue', fill: 'solid', text: 'BF16 recipe book 15.2 GB', size: 22, rounded: false });
els.push({ type: 'box', x: 416, y: 199, w: 1430, h: 82, color: 'green', text: 'lots of shelf space for guest notebooks (KV cache)', size: 26, rounded: false });
// after
const X = 70, PX = 1780 / 24; // px per GB, 24 GB card
els.push({ type: 'text', x: 70, y: 360, text: 'After: one RTX 4090 or L4 24 GB  (about $0.35-0.80 / hour), still BF16', color: 'red', size: 30, bold: true });
els.push({ type: 'box', x: X, y: 395, w: 1780, h: 90, color: 'white', text: '', rounded: false });
els.push({ type: 'box', x: X + 4, y: 399, w: 15.2 * PX - 4, h: 82, color: 'blue', fill: 'solid', text: 'BF16 weights 15.2 GB', size: 26, rounded: false });
els.push({ type: 'box', x: X + 15.2 * PX, y: 399, w: 1.5 * PX, h: 82, color: 'grey', fill: 'solid', text: '1.5', size: 22, rounded: false });
els.push({ type: 'box', x: X + 16.7 * PX, y: 399, w: 4.9 * PX, h: 82, color: 'green', fill: 'solid', text: 'KV 4.9 GB', size: 24, rounded: false });
els.push({ type: 'box', x: X + 21.6 * PX, y: 399, w: 2.4 * PX - 4, h: 82, color: 'white', text: 'unused 10%', size: 20, rounded: false });
els.push({ type: 'text', x: X, y: 525, text: 'Only ~85,000 tokens of notebooks fit: about 21 guests at 4,000 tokens each. The dinner rush does not fit.', color: 'red', size: 27 });
// the argument
els.push({ type: 'box', x: 70, y: 600, w: 520, h: 120, color: 'orange', fill: 'solid', text: '"Just use 4-bit.\nIt is 4x smaller."', size: 30 });
els.push({ type: 'box', x: 700, y: 600, w: 520, h: 120, color: 'red', fill: 'solid', text: '"4-bit breaks quality.\nCustomers will notice."', size: 30 });
els.push({ type: 'box', x: 1330, y: 600, w: 520, h: 120, color: 'green', fill: 'solid', text: 'You: "Let us measure\nboth claims."', size: 30 });
els.push({ type: 'arrow', x1: 590, y1: 660, x2: 698, y2: 660, color: 'grey', both: true });
els.push({ type: 'arrow', x1: 1220, y1: 660, x2: 1328, y2: 660, color: 'grey' });
els.push({ type: 'text', x: 160, y: 755, text: 'one engineer', color: 'grey', size: 24 });
els.push({ type: 'text', x: 790, y: 755, text: 'another engineer', color: 'grey', size: 24 });
els.push({ type: 'text', x: 1420, y: 755, text: 'memory, speed, quality', color: 'grey', size: 24 });
els.push({ type: 'line', x1: 70, y1: 810, x2: 1850, y2: 810, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 860, text: 'The goal of this lesson: one table (the quantization matrix) that shows memory, speed and quality for every format.', color: 'blue', size: 28, bold: true });
els.push({ type: 'text', x: 70, y: 910, text: 'Kitchen: vacuum-pack the ingredients. More fits on the shelf, but how much flavour do you lose? Taste it, do not guess.', color: 'grey', size: 26 });
export default { height: 960, elements: els };
