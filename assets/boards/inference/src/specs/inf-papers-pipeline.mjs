// How the six papers fit on one request's path.
const els = [{ type: 'title', text: 'One request, six papers' }];
const steps = [
  ['request arrives', 'white', ''],
  ['admitted at the next iteration', 'orange', 'Orca'],
  ['longest cached prefix found, skip that prefill', 'teal', 'SGLang'],
  ['prefill on the prefill pool (or chunked)', 'purple', 'DistServe'],
  ['prefill attention tiled in SRAM, no N x N in HBM', 'pink', 'FlashAttention'],
  ['KV written into 16-token blocks via the block table', 'blue', 'PagedAttention'],
  ['decode: draft proposes, target verifies in one pass', 'green', 'Speculative'],
  ['tokens stream back', 'white', ''],
];
steps.forEach(([t, c, p], i) => {
  const y = 130 + i * 100;
  if (p) els.push({ type: 'box', x: 120, y, w: 360, h: 76, color: c, fill: 'solid', text: p, size: 27, bold: true });
  els.push({ type: 'box', x: 560, y, w: 1240, h: 76, color: c, text: t, size: 27 });
  if (p) els.push({ type: 'arrow', x1: 485, y1: y + 38, x2: 555, y2: y + 38, color: 'grey' });
  if (i < steps.length - 1) els.push({ type: 'arrow', x1: 1180, y1: y + 78, x2: 1180, y2: y + 98, color: 'grey' });
});
els.push({ type: 'text', x: 60, y: 960, text: 'Tell this path on a whiteboard, with one number per box: that is the core of every inference-engine interview.', color: 'yellow', size: 26 });
export default { height: 1010, elements: els };
