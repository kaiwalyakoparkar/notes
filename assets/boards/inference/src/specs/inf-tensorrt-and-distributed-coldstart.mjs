// Cold start of a 70B BF16 replica: the weight download dominates.
const els = [
  { type: 'title', text: 'Cold start of a 70B replica: where the minutes go' },
  { type: 'text', x: 60, y: 140, text: '141 GB of weights (70B, BF16). Bar length = approx time.', color: 'grey', size: 25 },
];
const rows = [
  ['Pull image (~10+ GB, not cached)', 1, 5, '1-5 min', 'orange'],
  ['Weights from Hugging Face, ~200 MB/s', 11.75, 0, '~12 min', 'red'],
  ['Weights from S3 / GCS, ~1 GB/s', 2.35, 0, '~2.4 min', 'yellow'],
  ['Weights from node-local NVMe, ~5 GB/s', 28 / 60, 0, '~28 s', 'green'],
  ['Copy to GPUs (17.7 GB each, PCIe, in parallel)', 1 / 60, 0, '~1 s', 'green'],
  ['Engine warm-up (KV alloc, CUDA graphs)', 0.5, 0, '~30 s to several min', 'blue'],
];
rows.forEach(([label, m, m2, t, c], i) => {
  const y = 190 + i * 110;
  els.push({ type: 'text', x: 60, y: y + 40, text: label, color: 'white', size: 24 });
  const w = Math.max(12, m * 90);
  els.push({ type: 'box', x: 640, y, w, h: 80, color: c, fill: 'solid', text: '', rounded: false });
  if (m2) els.push({ type: 'box', x: 640 + w, y, w: (m2 - m) * 90, h: 80, color: c, text: '', rounded: false });
  els.push({ type: 'text', x: 640 + Math.max(w, m2 * 90) + 20, y: y + 40, text: t, color: c, size: 25, bold: true });
});
els.push({ type: 'box', x: 60, y: 870, w: 1800, h: 100, color: 'green', text: 'Fixes: cache weights on node NVMe, stream from object storage (runai_streamer),\npre-pull the image, keep a warm pool of ready replicas.', size: 26 });
els.push({ type: 'text', x: 60, y: 1020, text: 'A Black Friday rush builds over 10-15 minutes. A 12-minute cold start means the autoscaler always arrives late.', color: 'red', size: 26 });
export default { height: 1070, elements: els };
