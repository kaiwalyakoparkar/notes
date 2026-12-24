// Bandwidth ladder: GB/s per GPU, one direction (HBM for comparison).
const rows = [
  ['HBM3 inside one H100', 3350, 'grey', 'the pantry shelf'],
  ['NVLink 5 (B200)', 900, 'pink', ''],
  ['NVLink 4 (H100 SXM)', 450, 'pink', 'hand to hand in one kitchen'],
  ['NVLink 3 (A100 SXM)', 300, 'pink', ''],
  ['PCIe Gen5 x16', 64, 'blue', 'the corridor'],
  ['InfiniBand NDR port', 50, 'green', 'the delivery van'],
  ['PCIe Gen4 x16', 32, 'blue', ''],
  ['100 Gb Ethernet', 12.5, 'orange', 'a slower van'],
];
const els = [{ type: 'title', text: 'How fast can GPUs talk? (GB/s per GPU, each direction)' }];
const x0 = 470, maxW = 1000, y0 = 160, dy = 88;
rows.forEach(([name, bw, c, note], i) => {
  const y = y0 + i * dy;
  const w = Math.max(6, (bw / 3350) * maxW);
  els.push({ type: 'text', x: x0 - 20, y: y + 30, text: name, color: c, align: 'right', size: 28 });
  els.push({ type: 'box', x: x0, y, w, h: 60, color: c, fill: 'solid', rounded: false, roughness: 0.6 });
  els.push({ type: 'text', x: x0 + w + 18, y: y + 30, text: String(bw), color: 'white', size: 28, bold: true });
  if (note) els.push({ type: 'text', x: x0 + w + 120, y: y + 30, text: note, color: 'grey', size: 26, font: 'hand' });
});
els.push({ type: 'text', x: 60, y: 905, text: 'Rule: tensor parallel inside the NVLink domain. Pipeline parallel and replicas across servers.', color: 'yellow', size: 30 });
els.push({ type: 'text', x: 60, y: 950, text: 'RTX 4090, L4 and L40S have no NVLink: their GPUs talk over PCIe only. Run nvidia-smi topo -m to see the links.', color: 'white', size: 25 });
export default { height: 1000, elements: els };
