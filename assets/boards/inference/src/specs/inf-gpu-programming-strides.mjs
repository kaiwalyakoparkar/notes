// A tensor = pointer + shape + strides + dtype + device. Transpose = new strides, same bytes.
const els = [
  { type: 'title', text: 'A tensor is a shelf of jars plus a reading guide' },
  { type: 'text', x: 60, y: 150, text: 'The bytes in memory (one long shelf, 12 jars):', color: 'grey', size: 28 },
];
for (let i = 0; i < 12; i++) els.push({ type: 'box', x: 60 + i * 150, y: 180, w: 130, h: 80, color: 'yellow', text: String(i), size: 30, rounded: false });
const grid = (x0, y0, rows, cols, f, c) => { for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) els.push({ type: 'box', x: x0 + k * 100, y: y0 + r * 80, w: 90, h: 70, color: c, text: String(f(r, k)), size: 28, rounded: false }); };
els.push({ type: 'text', x: 160, y: 340, text: 'Guide 1: x, shape (3, 4), strides (4, 1)', color: 'blue', size: 28, bold: true });
grid(200, 380, 3, 4, (r, k) => r * 4 + k, 'blue');
els.push({ type: 'text', x: 160, y: 660, text: 'next column = jump 1 jar\nnext row = jump 4 jars', color: 'blue', size: 26 });
els.push({ type: 'text', x: 1060, y: 340, text: 'Guide 2: x.t(), shape (4, 3), strides (1, 4)', color: 'pink', size: 28, bold: true });
grid(1160, 380, 4, 3, (r, k) => k * 4 + r, 'pink');
els.push({ type: 'text', x: 1500, y: 470, text: 'next column\n= jump 4 jars', color: 'pink', size: 26 });
els.push({ type: 'line', x1: 40, y1: 760, x2: 1880, y2: 760, color: 'grey', dashed: true });
els.push({ type: 'box', x: 60, y: 790, w: 860, h: 120, color: 'green', text: 'Transpose = a new guide, same jars.\nNo copy. This is a "view".', size: 28 });
els.push({ type: 'box', x: 1000, y: 790, w: 860, h: 120, color: 'red', text: '.contiguous() = put the jars back in row order.\nThat is a real copy of all the bytes.', size: 28 });
export default { height: 960, elements: els };
