// Tensor parallelism traffic: NVLink vs PCIe for one 4,096-token prefill of Llama-3.1-70B on 8 GPUs.
const els = [{ type: 'title', text: 'Eight kitchens, one dish: the corridor between them matters' }];
for (let i = 0; i < 4; i++) {
  els.push({ type: 'box', x: 120 + i * 200, y: 200, w: 160, h: 100, color: 'green', fill: 'solid', text: 'GPU ' + i, size: 28 });
  els.push({ type: 'box', x: 120 + i * 200, y: 370, w: 160, h: 100, color: 'green', fill: 'solid', text: 'GPU ' + (i + 4), size: 28 });
}
// ring all-reduce: 0→1→2→3→7→6→5→4→0
for (let i = 0; i < 3; i++) {
  els.push({ type: 'arrow', x1: 285 + i * 200, y1: 250, x2: 315 + i * 200, y2: 250, color: 'purple' });
  els.push({ type: 'arrow', x1: 715 - i * 200, y1: 420, x2: 685 - i * 200, y2: 420, color: 'purple' });
}
els.push({ type: 'arrow', x1: 800, y1: 305, x2: 800, y2: 365, color: 'purple' });
els.push({ type: 'arrow', x1: 200, y1: 365, x2: 200, y2: 305, color: 'purple' });
els.push({ type: 'text', x: 500, y: 530, align: 'center', size: 26, color: 'grey', text: 'Every layer: all 8 GPUs swap partial results in a ring, 2 times' });
els.push({ type: 'text', x: 1050, y: 200, size: 28, text: 'Llama-3.1-70B, tensor parallel on 8 GPUs, one 4,096-token prefill:' });
els.push({ type: 'text', x: 1050, y: 260, size: 26, color: 'grey', text: '16 KB per token × 4,096 tokens ≈ 67 MB per all-reduce' });
els.push({ type: 'text', x: 1050, y: 305, size: 26, color: 'grey', text: '2 per layer × 80 layers = 160 all-reduces' });
els.push({ type: 'text', x: 1050, y: 350, size: 28, bold: true, text: '≈ 10.7 GB between GPUs per pass' });
els.push({ type: 'line', x1: 60, y1: 590, x2: 1860, y2: 590, color: 'grey', dashed: true });
els.push({ type: 'box', x: 120, y: 640, w: 1640, h: 80, color: 'green', fill: 'solid', rounded: false, text: 'NVLink 4 (~450 GB/s per direction): ~24 ms', size: 30, bold: true });
els.push({ type: 'box', x: 120, y: 750, w: 120, h: 80, color: 'red', fill: 'solid', rounded: false });
els.push({ type: 'text', x: 270, y: 790, size: 30, bold: true, color: 'red', text: 'PCIe Gen4 (~32 GB/s): ~0.3 s, longer than the maths' });
els.push({ type: 'text', x: 960, y: 880, align: 'center', size: 26, color: 'grey', text: 'Bars show speed: the same data needs ~14× more time on the narrow road. Check with nvidia-smi topo -m (NV# = NVLink).' });
export default { height: 940, elements: els };
