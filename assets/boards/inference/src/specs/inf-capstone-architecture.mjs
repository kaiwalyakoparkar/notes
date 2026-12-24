// local0 v2 architecture.
const els = [{ type: 'title', text: 'local0 v2: gateway owns the money, router owns the decision' }];
els.push({ type: 'box', x: 290, y: 130, w: 870, h: 100, color: 'yellow', text: 'Eval gate (dev + holdout)\na policy or model change ships only if the holdout holds', size: 26 });
els.push({ type: 'box', x: 30, y: 390, w: 190, h: 110, color: 'white', text: 'Client\nOpenAI SDK', size: 26 });
els.push({ type: 'box', x: 290, y: 300, w: 380, h: 290, color: 'blue', text: 'Gravitee gateway\n\nauth, tenant tier\ntoken limit + $ budget\n424 -> call the cloud\ntraceparent', size: 26 });
els.push({ type: 'box', x: 780, y: 300, w: 380, h: 290, color: 'pink', text: 'local0 v2 router\n\ndecide() -> route, reason\nhealth, tier, length,\ndifficulty, SLO budget\nfail open, metrics', size: 26 });
els.push({ type: 'box', x: 1300, y: 170, w: 580, h: 210, color: 'green', text: 'Local engine\nMac: Ollama / llama-server\nGPU: vLLM / SGLang (L4, RTX 4090)\nprefix caching on', size: 26 });
els.push({ type: 'box', x: 1300, y: 520, w: 580, h: 170, color: 'orange', text: 'Cloud model\nOpenAI-compatible API\n$ per token', size: 26 });
els.push({ type: 'arrow', x1: 224, y1: 445, x2: 286, y2: 445, color: 'white' });
els.push({ type: 'arrow', x1: 674, y1: 380, x2: 776, y2: 380, color: 'blue', label: 'request', size: 24 });
els.push({ type: 'arrow', x1: 1164, y1: 370, x2: 1296, y2: 290, color: 'green', label: 'local', size: 26, lx: 1215, ly: 300 });
els.push({ type: 'arrow', x1: 776, y1: 500, x2: 674, y2: 500, color: 'pink', label: '424', size: 28, ly: 530 });
els.push({ type: 'arrow', x1: 480, y1: 594, x2: 1296, y2: 650, via: [800, 740], color: 'orange', label: 'gateway calls the cloud (424 mode)', size: 24, lx: 800, ly: 775 });
els.push({ type: 'arrow', x1: 1164, y1: 540, x2: 1296, y2: 580, color: 'orange', dashed: true, label: 'direct mode', size: 22, lx: 1225, ly: 520 });
els.push({ type: 'arrow', x1: 725, y1: 234, x2: 940, y2: 296, color: 'yellow', dashed: true });
// observability strip
els.push({ type: 'box', x: 30, y: 840, w: 1850, h: 100, color: 'purple', text: 'Prometheus + Grafana + OTel: requests by route and reason, TTFT by route, tokens, $ per hour, cost per answered request', size: 26 });
[[350, 594], [1100, 594]].forEach(([x, y]) => els.push({ type: 'arrow', x1: x, y1: y + 6, x2: x, y2: 836, color: 'purple', dashed: true }));
export default { height: 980, elements: els };
