// Lesson 7: the benchmark plan. Change one thing at a time.
const els = [{ type: 'title', text: 'The benchmark plan: 4 configs x 3 loads x 2 repeats = 24 runs' }];
const cfg = [['A', 'vLLM', 'prefix cache OFF', 'baseline', 'grey'], ['B', 'vLLM', 'prefix cache ON (default)', 'block hashing', 'green'], ['C', 'SGLang', 'radix cache OFF\n--disable-radix-cache', 'baseline', 'grey'], ['D', 'SGLang', 'radix cache ON (default)', 'RadixAttention', 'green']];
cfg.forEach(([r, e, c, why, col], i) => {
  const y = 160 + i * 120;
  els.push({ type: 'box', x: 60, y, w: 90, h: 100, color: col, fill: 'solid', text: r, size: 40, bold: true });
  els.push({ type: 'box', x: 170, y, w: 520, h: 100, color: e === 'vLLM' ? 'blue' : 'purple', text: `${e}: ${c}`, size: 24 });
  els.push({ type: 'text', x: 710, y: y + 50, text: why, color: col === 'green' ? 'green' : 'grey', size: 24 });
  [8, 32, 64].forEach((n, j) => els.push({ type: 'box', x: 960 + j * 140, y: y + 15, w: 120, h: 70, color: 'yellow', text: `${n}\nsessions`, size: 20 }));
  els.push({ type: 'text', x: 1390, y: y + 50, text: 'x 2 repeats', color: 'grey', size: 22 });
});
els.push({ type: 'text', x: 960, y: 140, text: 'warm, in this order: 8 -> 32 -> 64', color: 'orange', size: 22 });
els.push({ type: 'text', x: 60, y: 670, text: 'Restart the server before each config (empty cache). Keep EVERYTHING else the same:', color: 'red', size: 28 });
const fixed = ['GPU: 1x A100 80 GB or H100 80 GB', 'Model + revision: Qwen/Qwen2.5-7B-Instruct', 'BF16 weights, BF16 KV cache', 'Max context 32,768', 'KV capacity in TOKENS within ~5%', 'Concurrency limit 64', 'Prefill chunk 8,192 tokens', 'Speculative decoding off', 'Client: agent_workload.py, same seed'];
fixed.forEach((f, i) => els.push({ type: 'box', x: 60 + (i % 3) * 610, y: 710 + Math.floor(i / 3) * 90, w: 580, h: 70, color: i === 4 ? 'orange' : 'white', text: f, size: 22 }));
els.push({ type: 'text', x: 60, y: 1010, text: 'Why tokens, not flag values: vLLM --gpu-memory-utilization covers weights + activations + KV; SGLang --mem-fraction-static covers weights + KV pool.', color: 'white', size: 23 });
els.push({ type: 'text', x: 60, y: 1055, text: 'Cost: about 3-4 hours on one rented GPU, about $5-15 (late 2026 prices, check current price).', color: 'grey', size: 23 });
export default { height: 1100, elements: els };
