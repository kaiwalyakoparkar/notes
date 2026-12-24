// Observability stack: sources -> collectors -> outputs.
const els = [{ type: 'title', text: 'Three layers of signals, two pipelines' }];
const src = [
  { y: 160, t: 'Gateway (Gravitee / Envoy)\ntenant, 429/503/424, client TTFT, $', c: 'blue' },
  { y: 360, t: 'Router (FastAPI)\nroute decision, escalation', c: 'pink' },
  { y: 560, t: 'Engine (vLLM / llama-server)\nqueue, KV use, TTFT, ITL, tokens', c: 'green' },
  { y: 760, t: 'GPU (DCGM exporter :9400)\nSM, tensor, DRAM activity, power', c: 'orange' },
];
src.forEach((s) => els.push({ type: 'box', x: 40, y: s.y, w: 560, h: 130, text: s.t, color: s.c, size: 26 }));
// traceparent chain
els.push({ type: 'arrow', x1: 120, y1: 292, x2: 120, y2: 356, color: 'yellow', dashed: true });
els.push({ type: 'arrow', x1: 120, y1: 492, x2: 120, y2: 556, color: 'yellow', dashed: true });
els.push({ type: 'text', x: 140, y: 325, text: 'traceparent', color: 'yellow', size: 22, font: 'hand' });
els.push({ type: 'text', x: 140, y: 525, text: 'traceparent', color: 'yellow', size: 22, font: 'hand' });
// collectors
els.push({ type: 'box', x: 830, y: 250, w: 360, h: 130, text: 'Prometheus\nscrapes /metrics', color: 'white', size: 30 });
els.push({ type: 'box', x: 830, y: 620, w: 360, h: 130, text: 'OTel Collector\nreceives spans', color: 'purple', size: 30 });
// metrics arrows
[[225, 'blue', 270], [425, 'pink', 300], [625, 'green', 330], [825, 'orange', 360]].forEach(([y, c, e]) =>
  els.push({ type: 'arrow', x1: 604, y1: y, x2: 826, y2: e, color: c }));
els.push({ type: 'text', x: 700, y: 210, text: 'metrics', color: 'white', size: 26, font: 'hand', align: 'center' });
// span arrows
[[255, 'blue', 645], [455, 'pink', 680], [655, 'green', 715]].forEach(([y, c, e]) =>
  els.push({ type: 'arrow', x1: 604, y1: y, x2: 826, y2: e, color: c, dashed: true }));
els.push({ type: 'text', x: 720, y: 760, text: 'spans', color: 'purple', size: 26, font: 'hand', align: 'center' });
// outputs
const out = [
  { y: 140, t: 'Grafana\n4 rows: users, saturation,\nefficiency, cost', c: 'yellow' },
  { y: 360, t: 'Alertmanager\nSLO burn-rate pages', c: 'red' },
  { y: 620, t: 'Trace UI (Tempo / Jaeger)\n"what happened to\nthis request?"', c: 'purple' },
];
out.forEach((o) => els.push({ type: 'box', x: 1380, y: o.y, w: 500, h: 160, text: o.t, color: o.c, size: 26 }));
els.push({ type: 'arrow', x1: 1194, y1: 300, x2: 1376, y2: 220, color: 'white' });
els.push({ type: 'arrow', x1: 1194, y1: 330, x2: 1376, y2: 430, color: 'white' });
els.push({ type: 'arrow', x1: 1194, y1: 685, x2: 1376, y2: 700, color: 'purple' });
els.push({ type: 'text', x: 830, y: 900, text: 'Metrics = how many, how fast, on average.\nTraces = the story of one request, hop by hop.', color: 'white', size: 28 });
export default { height: 990, elements: els };
