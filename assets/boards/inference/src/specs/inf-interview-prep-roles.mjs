// Target roles and what each one interviews for.
const els = [{ type: 'title', text: 'Six doors into inference work, and what each one tests' }];
const roles = [
  ['Inference engineer\n(model lab)', 'kernels, engine internals,\nprofiling, roofline maths,\none paper in depth', 'pink'],
  ['ML platform /\nserving infra', 'Kubernetes, autoscaling,\nrollouts, multi-GPU,\nreliability, cost', 'blue'],
  ['Agent infra\n(lab or startup)', 'prefix caching, tool calls,\nsandboxes, evals,\ntoken economics', 'green'],
  ['GPU cloud\n(serverless inference)', 'multi-tenant serving,\nengine benchmarks,\nutilisation, $ per token', 'orange'],
  ['Realtime voice /\nvideo AI', 'latency budgets, streaming,\nTTFT/ITL tails,\ncolocation of models', 'purple'],
  ['Agent platform\n(product company)', 'gateway, routing, quotas,\nobservability, model mix,\ncost per task', 'teal'],
];
roles.forEach(([r, t, c], i) => {
  const x = 60 + (i % 3) * 610, y = 150 + Math.floor(i / 3) * 360;
  els.push({ type: 'box', x, y, w: 570, h: 110, color: c, text: r, size: 28, bold: true });
  els.push({ type: 'box', x, y: y + 130, w: 570, h: 170, color: c, text: t, size: 25 });
});
els.push({ type: 'text', x: 60, y: 900, text: 'Every loop also has: coding (Python, often concurrency), one system design, and "tell me about something you built and measured".', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 945, text: 'Your edge: gateway + eval background fits the blue, green and teal doors first. Kernels (pink) need the Part 5 depth (Lessons 15-17).', color: 'yellow', size: 26 });
export default { height: 990, elements: els };
