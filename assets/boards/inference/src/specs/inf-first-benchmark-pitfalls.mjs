// Six ways a benchmark lies, and the fix for each.
const els = [{ type: 'title', text: 'Six ways a benchmark lies to you' }];
const items = [
  ['No warm-up', 'first requests include CUDA graph\ncapture and lazy allocation', '--num-warmups', 'orange'],
  ['Client bottleneck', 'the Python client cannot send fast\nenough; the GPU is not busy', 'client on the GPU machine;\nwatch top and nvidia-smi', 'red'],
  ['Network in the path', 'internet adds tens of ms to TTFT\nand jitter to ITL', 'client and server on\nthe same machine', 'purple'],
  ['Prefix caching', 'repeated prompts skip prefill:\nTTFT looks too good', 'random dataset, or\n--no-enable-prefix-caching', 'blue'],
  ['No --ignore-eos', 'some answers stop early:\nthroughput not comparable', '--ignore-eos for\nperformance tests', 'teal'],
  ['Too few requests', 'ramp-up and ramp-down dominate;\np99 of 20 samples is one request', '≥ 8 × concurrency,\n≥ 100 for p99 claims', 'pink'],
];
items.forEach(([t, bad, fix, c], i) => {
  const col = i % 3, row = Math.floor(i / 3);
  const x = 60 + col * 610, y = 160 + row * 360;
  els.push({ type: 'box', x, y, w: 580, h: 70, color: c, fill: 'solid', text: t, size: 30, bold: true });
  els.push({ type: 'box', x, y: y + 80, w: 580, h: 120, color: c, text: bad, textColor: c, size: 25 });
  els.push({ type: 'box', x, y: y + 210, w: 580, h: 110, color: 'green', text: 'fix: ' + fix, textColor: 'green', size: 25 });
});
els.push({ type: 'text', x: 960, y: 900, align: 'center', size: 27, color: 'grey', text: 'Also: record the environment (env.txt), report p50 and p99 (not the mean), and check the exact GPU variant.' });
export default { height: 950, elements: els };
