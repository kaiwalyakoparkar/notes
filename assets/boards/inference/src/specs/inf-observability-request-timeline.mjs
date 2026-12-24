// One request on a time axis, with the vLLM metric for each part.
const els = [{ type: 'title', text: 'The life of one request, in metrics' }];
const y = 330, h = 90;
// segments
els.push({ type: 'box', x: 120, y, w: 330, h, color: 'orange', fill: 'hachure', rounded: false });
els.push({ type: 'box', x: 450, y, w: 420, h, color: 'blue', fill: 'hachure', rounded: false });
els.push({ type: 'box', x: 870, y, w: 930, h, color: 'green', rounded: false });
// token ticks
for (let i = 0; i < 14; i++) {
  const x = 900 + i * 64 + (i === 6 ? 40 : 0) + (i > 6 ? 40 : 0);
  els.push({ type: 'line', x1: x, y1: y + 15, x2: x, y2: y + h - 15, color: 'green', stroke: 4 });
}
els.push({ type: 'text', x: 285, y: y - 25, text: 'queue', color: 'orange', size: 30, font: 'hand', align: 'center' });
els.push({ type: 'text', x: 660, y: y - 25, text: 'prefill', color: 'blue', size: 30, font: 'hand', align: 'center' });
els.push({ type: 'text', x: 1335, y: y - 25, text: 'decode: one token per step', color: 'green', size: 28, font: 'hand', align: 'center' });
// events
els.push({ type: 'text', x: 120, y: 240, text: 'arrives', color: 'white', size: 24, align: 'center' });
els.push({ type: 'text', x: 450, y: 240, text: 'scheduled', color: 'white', size: 24, align: 'center' });
els.push({ type: 'text', x: 900, y: 240, text: 'first token', color: 'white', size: 24, align: 'center' });
els.push({ type: 'text', x: 1800, y: 240, text: 'last token', color: 'white', size: 24, align: 'center' });
// brackets
els.push({ type: 'arrow', x1: 120, y1: 500, x2: 900, y2: 500, color: 'pink', both: true, label: 'TTFT', size: 32 });
els.push({ type: 'arrow', x1: 1222, y1: 500, x2: 1322, y2: 500, color: 'yellow', both: true, label: 'ITL spike', size: 26 });
els.push({ type: 'arrow', x1: 120, y1: 590, x2: 1800, y2: 590, color: 'purple', both: true, label: 'E2E', size: 32 });
// metric names under each part
const m = [
  { x: 285, t: 'vllm:request_queue_\ntime_seconds\nvllm:num_requests_waiting', c: 'orange' },
  { x: 660, t: 'vllm:request_prefill_\ntime_seconds\nprefix cache hits\nskip part of this', c: 'blue' },
  { x: 1335, t: 'vllm:inter_token_latency_seconds\nvllm:num_requests_running (batch)\nvllm:kv_cache_usage_perc\nvllm:num_preemptions_total', c: 'green' },
];
m.forEach((e) => els.push({ type: 'text', x: e.x, y: 720, text: e.t, color: e.c, size: 24, align: 'center' }));
els.push({ type: 'text', x: 120, y: 860, text: 'TTFT = vllm:time_to_first_token_seconds.  E2E = vllm:e2e_request_latency_seconds.', color: 'white', size: 27 });
els.push({ type: 'text', x: 120, y: 910, text: 'Queue time grows under overload. Prefill grows with uncached prompt tokens. ITL spikes = preemption or a big prefill in the batch.', color: 'grey', size: 22 });
export default { height: 980, elements: els };
