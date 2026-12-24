// Lesson 10: the N x N score matrix explodes; the counter (SRAM) is tiny but fast
const els = [{ type: 'title', text: 'Why standard attention runs out of room' }];
els.push({ type: 'text', x: 70, y: 150, text: 'The counter and the pantry (A100 numbers from the FlashAttention paper):', color: 'white', size: 28, bold: true });
els.push({ type: 'box', x: 70, y: 190, w: 200, h: 90, color: 'green', fill: 'solid', text: 'SRAM\n~20 MB', size: 24 });
els.push({ type: 'text', x: 300, y: 235, text: 'on-chip counter: ~19 TB/s, tiny', color: 'green', size: 24 });
els.push({ type: 'box', x: 800, y: 190, w: 1050, h: 90, color: 'blue', text: 'HBM 40-80 GB: the pantry, ~1.5-2.0 TB/s', size: 26 });
els.push({ type: 'text', x: 70, y: 320, text: 'SRAM is about 10× faster but about 4,000× smaller than HBM.', color: 'grey', size: 24 });
els.push({ type: 'line', x1: 70, y1: 370, x2: 1850, y2: 370, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 420, text: 'Score matrix S for ONE layer (32 heads, FP16) vs FlashAttention extra state (log scale):', color: 'white', size: 28, bold: true });
const x0 = 330, W = 1400, lo = -4, hi = 3.2, sx = gb => x0 + (Math.log10(gb) - lo) / (hi - lo) * W;
const rows = [[2048, 0.27, '0.27 GB', 0.0005, '0.5 MB'], [8192, 4.3, '4.3 GB', 0.0021, '2.1 MB'], [32768, 69, '69 GB', 0.0084, '8.4 MB'], [131072, 1100, '1.1 TB', 0.034, '34 MB']];
rows.forEach(([n, s, sl, f, fl], i) => {
  const y = 470 + i * 110;
  els.push({ type: 'text', x: 70, y: y + 30, text: 'N = ' + n.toLocaleString('en-US'), color: 'white', size: 26 });
  els.push({ type: 'box', x: x0, y, w: sx(s) - x0, h: 40, color: 'red', fill: 'solid', text: '', rounded: false });
  els.push({ type: 'text', x: sx(s) + (s === 69 ? 30 : 15), y: y + 20, text: 'S = ' + sl, color: 'red', size: 24 });
  els.push({ type: 'box', x: x0, y: y + 46, w: sx(f) - x0, h: 30, color: 'green', fill: 'solid', text: '', rounded: false });
  els.push({ type: 'text', x: sx(f) + 15, y: y + 61, text: 'Flash: ' + fl, color: 'green', size: 22 });
});
const g = sx(80);
els.push({ type: 'line', x1: g, y1: 450, x2: g, y2: 900, color: 'blue', dashed: true });
els.push({ type: 'text', x: g, y: 925, text: 'one 80 GB GPU', color: 'blue', size: 24, align: 'center' });
els.push({ type: 'text', x: 70, y: 990, text: 'S grows with N² (4× per doubling). FlashAttention keeps only a running max and sum per row: it grows with N.', color: 'white', size: 27 });
export default { height: 1040, elements: els };
