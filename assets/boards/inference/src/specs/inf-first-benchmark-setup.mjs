// The lab setup: Mac -> SSH -> rented GPU box (server + benchmark client) -> CSV -> chart -> blog.
const els = [{ type: 'title', text: 'Lab setup: one rented GPU, one reproducible sweep' }];
els.push({ type: 'box', x: 60, y: 260, w: 300, h: 200, color: 'white', text: 'your Mac\nterminal + editor\nplots + blog', size: 28 });
els.push({ type: 'arrow', x1: 365, y1: 330, x2: 595, y2: 330, color: 'grey', label: 'ssh -L 8000:...', both: true });
// rented box
els.push({ type: 'box', x: 600, y: 170, w: 760, h: 420, color: 'blue', text: '', size: 28 });
els.push({ type: 'text', x: 980, y: 210, align: 'center', size: 28, font: 'hand', color: 'blue', text: 'rented GPU (L4 or RTX 4090, ~$0.30-0.80 / h)' });
els.push({ type: 'box', x: 640, y: 260, w: 320, h: 140, color: 'green', text: 'vllm serve\nQwen2.5-1.5B\n:8000 /v1', textColor: 'green', size: 28 });
els.push({ type: 'box', x: 1000, y: 260, w: 320, h: 140, color: 'orange', text: 'sweep.sh\nvllm bench serve\n× shapes × concurrency', textColor: 'orange', size: 26 });
els.push({ type: 'arrow', x1: 1000, y1: 330, x2: 965, y2: 330, color: 'orange' });
els.push({ type: 'box', x: 640, y: 430, w: 320, h: 120, color: 'purple', text: 'nvidia-smi log\n(gpu.csv)', textColor: 'purple', size: 26 });
els.push({ type: 'box', x: 1000, y: 430, w: 320, h: 120, color: 'yellow', text: 'results/raw/*.json\none file per run', textColor: 'yellow', size: 26 });
els.push({ type: 'arrow', x1: 1160, y1: 402, x2: 1160, y2: 428, color: 'yellow' });
// pipeline to the right
els.push({ type: 'arrow', x1: 1325, y1: 490, x2: 1480, y2: 490, color: 'yellow', label: 'collect.py', lx: 1405, ly: 455 });
els.push({ type: 'box', x: 1490, y: 430, w: 370, h: 120, color: 'yellow', text: 'summary.csv\n+ $ per 1M tokens', textColor: 'yellow', size: 26 });
els.push({ type: 'arrow', x1: 1675, y1: 555, x2: 1675, y2: 650, color: 'pink', label: 'plot.py', lx: 1740, ly: 600 });
els.push({ type: 'box', x: 1490, y: 660, w: 370, h: 120, color: 'pink', text: 'charts.png\nTTFT · TPOT · tokens/s', textColor: 'pink', size: 26 });
els.push({ type: 'arrow', x1: 1485, y1: 720, x2: 365, y2: 720, color: 'pink', label: 'scp back, write the blog post with the table and charts' });
els.push({ type: 'text', x: 960, y: 850, align: 'center', size: 30, color: 'white', text: 'Client and server on the same machine: the network and your laptop are not part of the result.' });
els.push({ type: 'text', x: 960, y: 905, align: 'center', size: 26, color: 'grey', text: 'Write down: GPU model, driver, vLLM version, model, flags, date, $/hour.' });
export default { height: 960, elements: els };
