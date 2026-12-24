// Lesson 13 ending: the sizing plan for Llama-3.1-70B, 200 users, on one 8 x H100 server.
const els = [{ type: 'title', text: 'The plan: one 8 x H100 server, two replicas, TP 4, FP8 weights' }];
els.push({ type: 'box', x: 60, y: 140, w: 1800, h: 520, color: 'grey' });
els.push({ type: 'text', x: 90, y: 180, text: 'One 8 x H100 SXM server (NVLink inside)', size: 28, bold: true });
[0, 1].forEach((r) => {
  const x = 100 + r * 890;
  els.push({ type: 'box', x, y: 220, w: 830, h: 410, color: 'yellow' });
  els.push({ type: 'text', x: x + 30, y: 260, text: 'Replica ' + (r + 1) + ': tensor parallel 4', size: 27, bold: true, color: 'yellow' });
  for (let g = 0; g < 4; g++) els.push({ type: 'box', x: x + 30 + g * 197, y: 300, w: 180, h: 90, text: 'H100\n1/4 of weights', color: 'pink', fill: 'solid', size: 22 });
  els.push({ type: 'text', x: x + 30, y: 440, text: 'FP8 weights approx 71 GB, KV room approx 209 GB', size: 24 });
  els.push({ type: 'text', x: x + 30, y: 490, text: '= approx 256 users of KV room; 100 users normally', size: 24 });
  els.push({ type: 'text', x: x + 30, y: 540, text: 'TPOT approx 16-22 ms (SLO: 50 ms)', size: 24, color: 'green', bold: true });
  els.push({ type: 'text', x: x + 30, y: 590, text: 'prefix caching on, session affinity from the router', size: 24, color: 'grey' });
});
const facts = [
  ['If one replica fails', 'the other holds all 200 users\n(256 users of KV room)', 'green'],
  ['Prefill load', 'with prefix caching: approx 18%\nof compute (73% without)', 'orange'],
  ['Cost', '$20/h, approx $14,600/month\napprox $1.08 per 1M output', 'red'],
  ['Before launch', 'FP8 eval vs BF16, then\nvllm bench serve at 100 and 200', 'blue'],
];
facts.forEach(([k, v, c], i) => {
  const x = 60 + i * 460;
  els.push({ type: 'box', x, y: 700, w: 420, h: 70, text: k, color: c, fill: 'solid', size: 25 });
  els.push({ type: 'text', x: x + 210, y: 830, text: v, size: 23, align: 'center' });
});
export default { height: 910, elements: els };
