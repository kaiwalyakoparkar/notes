// Threads -> warps -> blocks -> grid, and how blocks land on SMs.
const els = [
  { type: 'title', text: 'Who does the work: threads, warps, blocks, grid' },
  { type: 'text', x: 70, y: 150, text: 'SOFTWARE: what your kernel launch asks for', color: 'blue', size: 30, bold: true },
  { type: 'box', x: 60, y: 190, w: 860, h: 560, color: 'blue', text: '' },
  { type: 'text', x: 85, y: 225, text: 'GRID = one kernel launch (e.g. add 1M numbers)', color: 'blue', size: 26 },
];
// blocks in the grid
for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
  els.push({ type: 'box', x: 90 + c * 205, y: 260 + r * 120, w: 180, h: 95, color: 'green', text: `block ${r * 4 + c}`, size: 26, font: 'hand' });
}
els.push({ type: 'text', x: 85, y: 515, text: '... thousands of blocks. Each block = up to 1024 threads.', color: 'green', size: 26 });
// zoom of one block into warps
els.push({ type: 'box', x: 90, y: 550, w: 800, h: 180, color: 'orange', text: '' });
els.push({ type: 'text', x: 110, y: 580, text: 'one block (256 threads) = 8 warps', color: 'orange', size: 26 });
for (let i = 0; i < 8; i++) els.push({ type: 'box', x: 110 + i * 96, y: 615, w: 84, h: 60, color: 'pink', text: `w${i}`, size: 24, font: 'hand' });
els.push({ type: 'text', x: 110, y: 705, text: 'warp = 32 threads that run the SAME instruction together', color: 'pink', size: 24 });
// hardware side
els.push({ type: 'text', x: 1010, y: 150, text: 'HARDWARE: what runs it (H100 SXM)', color: 'yellow', size: 30, bold: true });
els.push({ type: 'box', x: 1000, y: 190, w: 860, h: 560, color: 'yellow', text: '' });
els.push({ type: 'text', x: 1025, y: 225, text: 'GPU = 132 SMs (streaming multiprocessors)', color: 'yellow', size: 26 });
for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
  els.push({ type: 'box', x: 1030 + c * 162, y: 260 + r * 105, w: 140, h: 85, color: 'teal', text: 'SM', size: 26, font: 'hand' });
}
els.push({ type: 'text', x: 1025, y: 600, text: 'Each SM: 4 warp schedulers, 256 KB registers,', color: 'teal', size: 25 });
els.push({ type: 'text', x: 1025, y: 640, text: 'up to 228 KB shared memory, up to 64 warps live.', color: 'teal', size: 25 });
els.push({ type: 'text', x: 1025, y: 690, text: 'The scheduler puts each block on ONE SM. Blocks never split.', color: 'white', size: 25 });
els.push({ type: 'arrow', x1: 900, y1: 310, x2: 1030, y2: 300, color: 'green'});
// kitchen analogy row
els.push({ type: 'line', x1: 60, y1: 790, x2: 1860, y2: 790, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 835, text: 'Kitchen:', color: 'yellow', size: 30, font: 'hand' });
els.push({ type: 'text', x: 220, y: 835, text: 'thread = one cook  |  warp = a row of 32 cooks who chop at the same moment', color: 'white', size: 28 });
els.push({ type: 'text', x: 220, y: 880, text: 'block = one tray of work given to one station  |  SM = a station  |  grid = the full order', color: 'white', size: 28 });
els.push({ type: 'text', x: 220, y: 925, text: 'If cooks in one warp need different steps (an if/else), they take turns: that is "warp divergence".', color: 'pink', size: 28 });
export default { height: 980, elements: els };
