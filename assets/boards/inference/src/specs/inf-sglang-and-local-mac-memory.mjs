// Discrete GPU vs Apple unified memory, plus a bandwidth bar chart
const els = [
  { type: 'title', text: 'Why a Mac changes the maths: one big pantry, slower walk' },
  // left: PC + discrete GPU
  { type: 'text', x: 60, y: 150, text: 'PC + discrete GPU', color: 'orange', font: 'hand', size: 34 },
  { type: 'box', x: 60, y: 190, w: 250, h: 120, text: 'CPU +\nsystem RAM 64 GB\n(~90 GB/s)', color: 'white', size: 22 },
  { type: 'box', x: 560, y: 190, w: 300, h: 120, text: 'GPU VRAM 24 GB\n(RTX 4090,\n~1 TB/s)', color: 'orange', size: 22 },
  { type: 'arrow', x1: 310, y1: 250, x2: 560, y2: 250, color: 'red', both: true, label: 'PCIe 4.0\n~32 GB/s', size: 22, ly: 290 },
  { type: 'text', x: 60, y: 385, text: 'Fast walk, small pantry. A 40 GB model does not fit:\nlayers spill to system RAM over slow PCIe.', color: 'orange', size: 24 },
  // right: Apple
  { type: 'text', x: 1000, y: 150, text: 'Apple silicon (unified memory)', color: 'teal', font: 'hand', size: 34 },
  { type: 'box', x: 1000, y: 190, w: 860, h: 140, color: 'teal', text: '' },
  { type: 'box', x: 1030, y: 210, w: 180, h: 60, text: 'CPU', color: 'white', size: 24 },
  { type: 'box', x: 1240, y: 210, w: 180, h: 60, text: 'GPU', color: 'teal', size: 24 },
  { type: 'box', x: 1450, y: 210, w: 380, h: 60, text: 'Neural Engine, media', color: 'grey', size: 22 },
  { type: 'text', x: 1430, y: 305, text: 'one shared memory pool: up to 128 GB (M5 Max) or 512 GB (M3 Ultra)', color: 'teal', size: 22, align: 'center' },
  { type: 'text', x: 1000, y: 380, text: 'Big pantry, no copy over PCIe. A 70B model at 4-bit (~42 GB) fits.\nBut the walk is slower than an H100: decode tokens/s is lower.', color: 'teal', size: 24 },
  { type: 'line', x1: 40, y1: 450, x2: 1880, y2: 450, color: 'grey', dashed: true },
  { type: 'text', x: 60, y: 495, text: 'Memory bandwidth (GB/s, approx) = speed limit for decode', color: 'yellow', font: 'hand', size: 32 },
];
const bars = [
  ['M1', 68, 'teal'], ['M4', 120, 'teal'], ['M5', 153, 'teal'], ['M4 Pro', 273, 'teal'], ['M5 Pro', 307, 'teal'],
  ['M4 Max', 546, 'teal'], ['M5 Max', 614, 'teal'], ['M3 Ultra', 819, 'teal'],
  ['L4', 300, 'orange'], ['RTX 4090', 1008, 'orange'], ['H100 SXM', 3350, 'orange'],
];
const S = 0.42, X0 = 260;
bars.forEach(([n, bw, c], i) => {
  const y = 540 + i * 50;
  els.push({ type: 'text', x: X0 - 20, y: y + 18, text: n, color: c, size: 22, align: 'right' });
  els.push({ type: 'box', x: X0, y, w: Math.max(8, Math.round(bw * S)), h: 36, color: c, fill: 'solid', fillColor: c === 'teal' ? '#0d3d39' : '#4a3010', rounded: false });
  els.push({ type: 'text', x: X0 + Math.round(bw * S) + 14, y: y + 18, text: String(bw), color: 'white', size: 22 });
});
els.push({ type: 'text', x: 1100, y: 680, text: 'Decode ceiling for an 8B model at Q4_K_M (~4.9 GB):\nbandwidth / model size', color: 'white', size: 24 });
els.push({ type: 'text', x: 1100, y: 770, text: 'M4 Pro:   273 / 4.9 = ~56 tokens/s\nM5 Max:  614 / 4.9 = ~125 tokens/s\nRTX 4090: 1008 / 4.9 = ~205 tokens/s', color: 'green', size: 24 });
els.push({ type: 'text', x: 1100, y: 870, text: 'Real numbers land at ~60-80% of the ceiling.', color: 'grey', size: 22 });
export default { height: 1110, elements: els };
