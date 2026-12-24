// Lesson 11: which signal should add a GPU replica?
const els = [{ type: 'title', text: 'Which signal tells you to add a GPU?' }];
const cards = [
  ['CPU use', '1-2 CPU cores at any load:\nall the work is on the GPU', 'never scales', 'red'],
  ['nvidia-smi GPU-Util', '"a kernel ran in the sample":\napprox 100% with 1 or 200 requests', 'always looks full', 'red'],
  ['Queue depth\nvllm:num_requests_waiting', 'guests waiting for a seat:\n0 until full, then it jumps', 'scale on it', 'green'],
  ['KV cache use\nvllm:kv_cache_usage_perc', 'how full the notebook shelf is:\nabove approx 0.9, preemptions soon', 'scale on it', 'green'],
];
cards.forEach(([name, why, verdict, c], i) => {
  const x = 60 + i * 460;
  els.push({ type: 'box', x, y: 170, w: 420, h: 130, text: name, color: c, fill: 'solid', size: 27 });
  els.push({ type: 'text', x: x + 210, y: 380, text: why, size: 23, align: 'center' });
  els.push({ type: 'text', x: x + 210, y: 480, text: verdict, size: 30, bold: true, align: 'center', color: c });
});
els.push({ type: 'box', x: 360, y: 560, w: 1200, h: 100, text: 'TTFT p95: the SLO itself. Use it as the alarm that says the targets are wrong (it lags).', color: 'yellow', fill: 'solid', size: 25 });
els.push({ type: 'text', x: 960, y: 730, text: 'Kitchen picture: do not count how often a chef touched the stove. Count the guests at the door and the free space on the shelf.', size: 26, align: 'center', color: 'grey' });
export default { height: 790, elements: els };
