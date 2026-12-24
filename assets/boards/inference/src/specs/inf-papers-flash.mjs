// FlashAttention: tiles of Q, K, V in SRAM; the N x N matrix never lives in HBM.
const els = [{ type: 'title', text: 'FlashAttention: tile it, keep it in SRAM, never write N x N' }];
els.push({ type: 'box', x: 60, y: 170, w: 560, h: 380, color: 'pink', text: '' });
els.push({ type: 'text', x: 80, y: 205, text: 'HBM (80 GB, ~3.35 TB/s)', color: 'pink', size: 26, bold: true });
['Q', 'K', 'V', 'O'].forEach((n, i) => {
  els.push({ type: 'box', x: 90 + i * 130, y: 250, w: 100, h: 260, color: n === 'O' ? 'green' : 'blue', text: n, size: 32, font: 'hand' });
  for (let j = 1; j < 5; j++) if (j !== 2 && j !== 3) els.push({ type: 'line', x1: 90 + i * 130, y1: 250 + j * 52, x2: 190 + i * 130, y2: 250 + j * 52, color: 'grey' });
});
els.push({ type: 'box', x: 760, y: 220, w: 560, h: 290, color: 'teal', text: '' });
els.push({ type: 'text', x: 780, y: 255, text: 'SRAM / shared memory (~228 KB per SM)', color: 'teal', size: 24, bold: true });
els.push({ type: 'box', x: 790, y: 300, w: 150, h: 70, color: 'blue', text: 'Q tile', size: 24 });
els.push({ type: 'box', x: 960, y: 300, w: 150, h: 70, color: 'blue', text: 'K, V tile', size: 24 });
els.push({ type: 'box', x: 1130, y: 300, w: 160, h: 70, color: 'orange', text: 'S = QK^T tile', size: 22 });
els.push({ type: 'box', x: 790, y: 400, w: 500, h: 80, color: 'orange', text: 'online softmax: running max + sum, rescale', size: 24 });
els.push({ type: 'arrow', x1: 620, y1: 330, x2: 755, y2: 330, color: 'blue', label: 'load', lx: 688, ly: 300 });
els.push({ type: 'arrow', x1: 755, y1: 460, x2: 620, y2: 460, color: 'green', label: 'write O', lx: 688, ly: 500 });
els.push({ type: 'box', x: 1400, y: 220, w: 460, h: 290, color: 'red', text: 'standard attention:\nwrite S (N x N) to HBM,\nread it for softmax,\nwrite P (N x N),\nread it for P x V', size: 24 });
els.push({ type: 'line', x1: 60, y1: 590, x2: 1860, y2: 590, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 635, text: 'More FLOPs (recompute in backward), far fewer HBM bytes. Exact attention, not an approximation.', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 685, text: 'FA1 (2022): 3x GPT-2 training speed-up (1K seq).  FA2 (2023): ~2x over FA1, 50-73% of A100 peak.', color: 'yellow', size: 27 });
export default { height: 730, elements: els };
