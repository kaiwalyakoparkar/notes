// LeaderWorkerSet: one replica = a group of pods that start, live and die together.
const els = [
  { type: 'title', text: 'LeaderWorkerSet: one replica = a team of pods, not one pod' },
  { type: 'box', x: 60, y: 160, w: 300, h: 110, color: 'blue', text: 'Gateway\n(Gravitee)', size: 28 },
  { type: 'box', x: 440, y: 160, w: 380, h: 110, color: 'teal', text: 'Service\nselects role: leader', size: 26 },
  { type: 'arrow', x1: 365, y1: 215, x2: 435, y2: 215, color: 'blue' },
];
const group = (y, name, broken) => {
  els.push({ type: 'box', x: 900, y, w: 960, h: 250, color: broken ? 'red' : 'grey', text: '' });
  els.push({ type: 'text', x: 920, y: y + 30, text: name, color: broken ? 'red' : 'grey', size: 24, bold: true });
  els.push({ type: 'box', x: 930, y: y + 70, w: 430, h: 150, color: 'green', fill: 'solid', text: 'leader pod (node A)\n8 GPUs, serves HTTP\nnode-rank 0', size: 23 });
  els.push({ type: 'box', x: 1400, y: y + 70, w: 430, h: 150, color: broken ? 'red' : 'green', fill: 'solid', text: broken ? 'worker pod (node B)\nGPU FAULT' : 'worker pod (node B)\n8 GPUs, --headless\nnode-rank 1', size: 23 });
  els.push({ type: 'arrow', x1: 825, y1: 215, x2: 925, y2: y + 145, color: 'teal' });
};
group(140, 'replica 0  (size: 2)', false);
group(440, 'replica 1  (size: 2)', true);
els.push({ type: 'text', x: 60, y: 360, text: 'Each pod gets:\nLWS_LEADER_ADDRESS\nLWS_GROUP_SIZE\nLWS_WORKER_INDEX', color: 'teal', size: 25 });
els.push({ type: 'text', x: 60, y: 560, text: 'RecreateGroupOnPodRestart:\none pod dies ->\nthe whole group restarts', color: 'red', size: 25 });
els.push({ type: 'line', x1: 40, y1: 740, x2: 1880, y2: 740, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 790, text: 'The gateway sees "replica = one leader endpoint". It does not need to know that one endpoint is 16 GPUs on 2 nodes.', color: 'blue', size: 25 });
els.push({ type: 'text', x: 60, y: 840, text: 'Kitchen: a banquet needs two kitchens cooking one meal. If one kitchen floods, the whole banquet team resets together.', color: 'white', size: 25 });
export default { height: 890, elements: els };
