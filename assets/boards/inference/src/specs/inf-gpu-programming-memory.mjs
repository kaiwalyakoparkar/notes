// Memory hierarchy (H100 SXM numbers, approx) + coalesced vs scattered loads.
const rows = [
  { name: 'Registers', size: '256 KB per SM (~33 MB total)', speed: '~1 cycle', kitchen: "the cook's hands", color: 'green', w: 420 },
  { name: 'Shared memory / L1', size: 'up to 228 KB per SM', speed: '~20-30 cycles', kitchen: "the station's counter", color: 'teal', w: 620 },
  { name: 'L2 cache', size: '50 MB for the whole GPU', speed: '~200 cycles', kitchen: 'the fridge in the kitchen', color: 'blue', w: 820 },
  { name: 'HBM3 (global memory)', size: '80 GB, ~3.35 TB/s', speed: '~500+ cycles', kitchen: 'the pantry down the hall', color: 'pink', w: 1020 },
];
const els = [{ type: 'title', text: 'GPU memory: small and fast near the cook, big and slow far away', size: 48 }];
rows.forEach((r, i) => {
  const y = 150 + i * 135, cx = 560;
  els.push({ type: 'box', x: cx - r.w / 2, y, w: r.w, h: 105, color: r.color, text: `${r.name}\n${r.size}`, size: 27 });
  els.push({ type: 'text', x: 1110, y: y + 35, text: r.speed, color: r.color, size: 28, font: 'hand' });
  els.push({ type: 'text', x: 1110, y: y + 75, text: '= ' + r.kitchen, color: 'white', size: 26 });
});
els.push({ type: 'arrow', x1: 1790, y1: 690, x2: 1790, y2: 170, color: 'yellow', label: 'faster', lx: 1720, ly: 420 });
els.push({ type: 'text', x: 60, y: 715, text: 'Rule: read from HBM once, keep the data in registers / shared memory, do all the maths, write once.', color: 'yellow', size: 28 });
els.push({ type: 'line', x1: 60, y1: 760, x2: 1860, y2: 760, color: 'grey', dashed: true });
// coalescing
els.push({ type: 'text', x: 60, y: 810, text: 'Coalesced: 32 threads of a warp read 32 neighbours', color: 'green', size: 28, bold: true });
for (let i = 0; i < 16; i++) els.push({ type: 'box', x: 60 + i * 52, y: 850, w: 46, h: 46, color: 'green', fill: 'hachure', text: '' });
els.push({ type: 'text', x: 60, y: 935, text: '= 1 wide memory transaction (128 bytes). Full speed.', color: 'white', size: 26 });
els.push({ type: 'text', x: 1000, y: 810, text: 'Strided / scattered: neighbours far apart', color: 'red', size: 28, bold: true });
for (let i = 0; i < 16; i++) els.push({ type: 'box', x: 1000 + i * 52, y: 850, w: 46, h: 46, color: 'red', fill: i % 4 === 0 ? 'hachure' : undefined, text: '' });
els.push({ type: 'text', x: 1000, y: 935, text: '= many transactions, most bytes thrown away.', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 990, text: 'Example: x.t().contiguous() reads with a stride. On a Mac (MPS) it ran at ~126 GB/s vs ~192 GB/s for a plain copy.', color: 'orange', size: 26 });
export default { height: 1040, elements: els };
