// From tool tokens to dollars: the MCP burn chain, 70B dense, uncached.
const els = [{ type: 'title', text: 'From 42,000 tool tokens to millions of dollars' }];
const steps = [
  ['42,000 tool tokens\nper request', 'purple'],
  ['~8.2e15 FLOPs\n(linear 5.9e15\n+ attention 2.3e15)', 'blue'],
  ['8.3-16.6\nH100-seconds\nper request', 'yellow'],
  ['x 1M turns / day\n= 96-192 H100s\nbusy all day', 'orange'],
  ['~$5,700-11,500\nper day\n= ~$2-4M / year', 'red'],
];
steps.forEach(([t, c], i) => {
  const x = 60 + i * 370;
  els.push({ type: 'box', x, y: 170, w: 320, h: 220, color: c, fill: 'solid', text: t, size: 25 });
  if (i < 4) els.push({ type: 'arrow', x1: x + 325, y1: 280, x2: x + 365, y2: 280, color: 'grey' });
});
els.push({ type: 'text', x: 60, y: 460, text: 'Assumptions: 70B dense model, schemas NOT cached, H100 at ~50% of peak (FP8 = 8.3 s, BF16 = 16.6 s), $2.50 per H100-hour.', color: 'grey', size: 23 });
els.push({ type: 'line', x1: 40, y1: 510, x2: 1880, y2: 510, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 560, text: 'Cached is cheaper, not free (you still pay on your own GPUs):', color: 'green', size: 27, bold: true });
els.push({ type: 'box', x: 60, y: 600, w: 880, h: 150, color: 'green', text: 'Memory: 42k-token KV prefix on a 70B model\n= ~13.8 GB per replica (BF16)', size: 25 });
els.push({ type: 'box', x: 980, y: 600, w: 880, h: 150, color: 'orange', text: 'Decode: batch 32 reads 32 x 13.8 GB per step\n= ~33 ms extra per token on 4x H100', size: 25 });
export default { height: 800, elements: els };
