// System design: 70B chat for 10k concurrent users, p95 TTFT < 1 s.
const els = [{ type: 'title', text: 'Design: 70B chat, 10k concurrent users, p95 TTFT < 1 s' }];
els.push({ type: 'box', x: 40, y: 200, w: 200, h: 150, color: 'white', text: '10k users\n~167 req/s', size: 26 });
els.push({ type: 'box', x: 300, y: 170, w: 330, h: 210, color: 'blue', text: 'gateway\nauth, per-user quotas,\ntoken rate limits,\nadmission control', size: 24 });
els.push({ type: 'box', x: 690, y: 170, w: 330, h: 210, color: 'yellow', text: 'router\nsession affinity +\nprefix hash +\nleast queue / KV use', size: 24 });
els.push({ type: 'arrow', x1: 240, y1: 275, x2: 295, y2: 275, color: 'white' });
els.push({ type: 'arrow', x1: 630, y1: 275, x2: 685, y2: 275, color: 'blue' });
els.push({ type: 'box', x: 1090, y: 140, w: 780, h: 290, color: 'green', text: '' });
els.push({ type: 'text', x: 1110, y: 175, text: '~36 replicas: Llama-3.1-70B FP8, TP=2 on 2 x H100', color: 'green', size: 25, bold: true });
for (let i = 0; i < 6; i++) els.push({ type: 'box', x: 1115 + i * 125, y: 210, w: 110, h: 100, color: 'green', text: `rep\n${i + 1}`, size: 22 });
els.push({ type: 'text', x: 1110, y: 345, text: 'batch ~96 per replica, chunked prefill, prefix cache,', color: 'green', size: 23 });
els.push({ type: 'text', x: 1110, y: 385, text: 'FP8 KV cache (160 KiB / token), HPA on queue + TTFT', color: 'green', size: 23 });
els.push({ type: 'arrow', x1: 1020, y1: 275, x2: 1085, y2: 275, color: 'yellow' });
els.push({ type: 'line', x1: 40, y1: 470, x2: 1880, y2: 470, color: 'grey', dashed: true });
const nums = [
  ['Load', '10k users / 60 s think time = ~167 req/s\n1,500 in (70% cached), 300 out', 'white'],
  ['Decode', '167 x 300 = 50k output tok/s\nLittle: 167 x 15 s = ~2,500 live seqs', 'green'],
  ['Replicas', '2,500 / 96 = ~26, x1.3 peak + 2 spare\n= ~36 replicas = 72 H100', 'orange'],
  ['TTFT', '450 new tokens: ~40 ms prefill\n8k cold prompt: ~0.7 s -> queue < 250 ms', 'pink'],
];
nums.forEach(([h, t, c], i) => {
  const x = 40 + i * 465;
  els.push({ type: 'text', x, y: 515, text: h, color: c, size: 28, font: 'hand' });
  els.push({ type: 'box', x, y: 545, w: 440, h: 140, color: c, text: t, size: 22 });
});
els.push({ type: 'text', x: 40, y: 745, text: 'Cost: 72 x ~$2.50/h = ~$180/h = ~$131k / month = ~$1 per 1M output tokens (approx, late 2026 prices).', color: 'yellow', size: 26 });
els.push({ type: 'text', x: 40, y: 790, text: 'Say the failure plan: replica dies -> gateway retries on another, prefill recomputed; N+2 spare covers it.', color: 'white', size: 26 });
export default { height: 840, elements: els };
