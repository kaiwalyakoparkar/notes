// PagedAttention: contiguous reservation vs blocks + block table
const els = [
  { type: 'title', text: 'PagedAttention: notebooks in pages, not one big reserved book' },
  // LEFT: before
  { type: 'text', x: 60, y: 160, text: 'Before (static reservation)', color: 'red', font: 'hand', size: 36 },
  { type: 'text', x: 60, y: 215, text: 'Each request reserves max_model_len slots up front.', color: 'white', size: 26 },
];
// three requests, each a long bar of 4096 reserved slots
const reqs = [['A', 600], ['B', 1500], ['C', 250]];
reqs.forEach(([n, used], i) => {
  const y = 270 + i * 130, W = 760, x = 110;
  const uw = Math.round(W * used / 4096);
  els.push({ type: 'text', x: 60, y: y + 40, text: n, color: 'white', font: 'hand', size: 34 });
  els.push({ type: 'box', x, y, w: uw, h: 80, color: 'green', fill: 'solid', rounded: false });
  els.push({ type: 'box', x: x + uw, y, w: W - uw, h: 80, color: 'red', fill: 'hachure', rounded: false });
  els.push({ type: 'text', x: x + 10, y: y + 105, text: `${used} used / 4096 reserved`, color: 'grey', size: 22 });
});
els.push({ type: 'text', x: 60, y: 760, text: 'Red = reserved, never used.\nPaper: only 20-38% of KV memory held real tokens\n(60-80% wasted).', color: 'red', size: 26 });

// divider
els.push({ type: 'line', x1: 960, y1: 150, x2: 960, y2: 880, color: 'grey', dashed: true });

// RIGHT: paged
els.push({ type: 'text', x: 1000, y: 160, text: 'vLLM (blocks of 16 tokens)', color: 'green', font: 'hand', size: 36 });
els.push({ type: 'text', x: 1000, y: 215, text: 'Request A: logical blocks', color: 'white', size: 26 });
for (let i = 0; i < 4; i++) {
  els.push({ type: 'box', x: 1000 + i * 120, y: 250, w: 105, h: 70, text: `L${i}`, color: 'blue', size: 26 });
}
els.push({ type: 'text', x: 1000, y: 360, text: 'Block table (like a page table)', color: 'yellow', size: 26 });
const map = [7, 2, 13, 9];
map.forEach((p, i) => {
  els.push({ type: 'box', x: 1000 + i * 120, y: 390, w: 105, h: 60, text: `-> P${p}`, color: 'yellow', size: 24 });
});
// physical grid 4x4
els.push({ type: 'text', x: 1000, y: 500, text: 'GPU KV cache: physical blocks (any free one)', color: 'white', size: 26 });
for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
  const id = r * 4 + c;
  const ownA = map.includes(id);
  const ownB = [0, 5, 11].includes(id);
  const color = ownA ? 'blue' : ownB ? 'purple' : 'grey';
  els.push({ type: 'box', x: 1000 + c * 120, y: 540 + r * 85, w: 105, h: 70, text: `P${id}`, color, size: 24, fill: ownA || ownB ? 'solid' : undefined, fillColor: ownA ? '#173a5c' : '#3a2a5c', textColor: 'white' });
}
els.push({ type: 'text', x: 1500, y: 600, text: 'blue = request A', color: 'blue', size: 24 });
els.push({ type: 'text', x: 1500, y: 640, text: 'purple = request B', color: 'purple', size: 24 });
els.push({ type: 'text', x: 1500, y: 680, text: 'grey = free', color: 'grey', size: 24 });
els.push({ type: 'text', x: 1500, y: 800, text: 'Waste: only the\nunfilled part of the\nlast block (<16 tokens).\nPaper: under 4%.', color: 'green', size: 24 });
els.push({ type: 'text', x: 60, y: 930, text: 'OS analogy: tokens = bytes, blocks = pages, block table = page table, request = process. Memory is given one page at a time, when needed.', color: 'white', size: 26 });
export default { height: 990, elements: els };
