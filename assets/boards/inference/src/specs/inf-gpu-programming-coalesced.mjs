// Coalesced vs strided reads: one 128-byte trip vs many half-empty trips.
const els = [
  { type: 'title', text: 'Coalesced reads: one full tray, not 32 trips for one spoon' },
  { type: 'text', x: 60, y: 150, text: 'Coalesced: 32 threads of a warp read 32 neighbouring 4-byte values', color: 'green', size: 28, bold: true },
];
for (let i = 0; i < 32; i++) els.push({ type: 'box', x: 60 + i * 56, y: 190, w: 48, h: 48, color: 'blue', text: '', rounded: false });
els.push({ type: 'text', x: 1860, y: 270, text: '32 threads (one warp)', color: 'blue', size: 24, align: 'right' });
els.push({ type: 'arrow', x1: 960, y1: 290, x2: 960, y2: 350, color: 'green' });
els.push({ type: 'box', x: 60, y: 360, w: 1790, h: 70, color: 'green', fill: 'solid', text: 'ONE 128-byte memory transaction, every byte used: full bandwidth', size: 27 });
els.push({ type: 'line', x1: 40, y1: 490, x2: 1880, y2: 490, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 540, text: 'Strided: the same 32 threads read values far apart (a column of a row-major matrix)', color: 'red', size: 28, bold: true });
for (let i = 0; i < 32; i++) els.push({ type: 'box', x: 60 + i * 56, y: 580, w: 48, h: 48, color: 'blue', text: '', rounded: false });
for (let i = 0; i < 8; i++) {
  const x = 60 + i * 226;
  els.push({ type: 'box', x, y: 720, w: 200, h: 60, color: 'red', text: '', rounded: false });
  els.push({ type: 'box', x: x + 8, y: 730, w: 22, h: 40, color: 'green', fill: 'solid', text: '', rounded: false });
  els.push({ type: 'arrow', x1: 88 + i * 225, y1: 635, x2: x + 19, y2: 715, color: 'red' });
}
els.push({ type: 'text', x: 60, y: 830, text: 'Up to 32 transactions. Each one fetches 128 bytes, uses 4 (green), throws the rest away (red).', color: 'red', size: 26 });
els.push({ type: 'text', x: 60, y: 900, text: 'Mac lab: transposed copy ~35% less bandwidth.  NVIDIA: a badly strided kernel can be 5-10 times slower.', color: 'yellow', size: 26 });
els.push({ type: 'text', x: 60, y: 950, text: 'This is why vLLM stores the KV cache in "strange" layouts: so each warp reads neighbouring bytes.', color: 'white', size: 26 });
export default { height: 1000, elements: els };
