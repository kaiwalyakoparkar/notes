// Interconnect hierarchy of an HGX H100 node and a cluster.
const els = [{ type: 'title', text: 'How GPUs talk: fast inside a node, slower between nodes' }];
const node = (x0, label) => {
  els.push({ type: 'box', x: x0, y: 140, w: 820, h: 560, color: 'yellow', text: '' });
  els.push({ type: 'text', x: x0 + 20, y: 175, text: label, color: 'yellow', size: 28, font: 'hand' });
  for (let i = 0; i < 8; i++) els.push({ type: 'box', x: x0 + 30 + i * 98, y: 210, w: 84, h: 80, color: 'green', text: `GPU\n${i}`, size: 22 });
  els.push({ type: 'box', x: x0 + 30, y: 330, w: 762, h: 95, color: 'teal', text: 'NVSwitch: every GPU to every GPU\n~900 GB/s per GPU (both directions)', size: 24 });
  for (let i = 0; i < 8; i++) els.push({ type: 'line', x1: x0 + 72 + i * 98, y1: 290, x2: x0 + 72 + i * 98, y2: 330, color: 'teal' });
  for (let i = 0; i < 8; i++) els.push({ type: 'box', x: x0 + 30 + i * 98, y: 460, w: 84, h: 60, color: 'purple', text: 'NIC', size: 22 });
  els.push({ type: 'text', x: x0 + 30, y: 560, text: '8 NICs x 400 Gb/s (= ~50 GB/s each, one direction)', color: 'purple', size: 24 });
  els.push({ type: 'text', x: x0 + 30, y: 600, text: 'GPU <-> NIC over PCIe Gen5 (GPUDirect RDMA)', color: 'purple', size: 24 });
  els.push({ type: 'text', x: x0 + 30, y: 650, text: 'CPU + RAM: PCIe ~64 GB/s per GPU, one direction', color: 'grey', size: 24 });
};
node(60, 'Node A: 8 x H100 SXM (HGX)');
node(1040, 'Node B: 8 x H100 SXM (HGX)');
els.push({ type: 'box', x: 560, y: 740, w: 800, h: 80, color: 'pink', text: 'InfiniBand NDR or RoCE (Ethernet) fabric: rail-optimised switches', size: 26 });
els.push({ type: 'arrow', x1: 470, y1: 702, x2: 640, y2: 738, color: 'pink' });
els.push({ type: 'arrow', x1: 1450, y1: 702, x2: 1280, y2: 738, color: 'pink' });
els.push({ type: 'text', x: 60, y: 880, text: 'Per GPU, one direction:  HBM ~3,350 GB/s  >  NVLink ~450 GB/s  >  network ~50 GB/s  >  PCIe to CPU ~50-64 GB/s', color: 'white', size: 27, bold: true });
els.push({ type: 'text', x: 60, y: 930, text: 'Rule: tensor parallel INSIDE the node (NVLink). Pipeline / data / expert parallel ACROSS nodes (network).', color: 'yellow', size: 27 });
els.push({ type: 'text', x: 60, y: 975, text: 'GB200 NVL72: NVLink 5 joins 72 GPUs into one domain (~1.8 TB/s per GPU), so "inside the node" becomes "inside the rack".', color: 'teal', size: 26 });
export default { height: 1020, elements: els };
