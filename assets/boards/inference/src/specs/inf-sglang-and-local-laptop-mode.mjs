// Lesson 6: Kettle laptop mode = local first, HTTP 424 to escalate (same as local0)
const els = [{ type: 'title', text: 'Laptop mode: answer locally, or return 424 with a measured reason' }];
els.push({ type: 'box', x: 60, y: 180, w: 260, h: 120, color: 'blue', text: 'client', size: 30 });
els.push({ type: 'box', x: 400, y: 180, w: 300, h: 120, color: 'yellow', text: 'Gravitee\ngateway', size: 30 });
els.push({ type: 'box', x: 780, y: 140, w: 520, h: 520, color: 'white', text: '', size: 24 });
els.push({ type: 'text', x: 800, y: 170, text: 'router (local0 / Kettle laptop mode)', color: 'white', size: 24, bold: true });
const rules = ['prompt + answer fit num_ctx?', 'predicted TTFT = prompt / pp_rate\n≤ 1.5 s?', 'predicted total = TTFT +\nmax_tokens / tg_rate ≤ 8 s?', 'a local slot is free?', 'output passes the JSON schema?'];
rules.forEach((r, i) => els.push({ type: 'box', x: 810, y: 210 + i * 88, w: 460, h: 76, color: 'grey', text: r, size: 21 }));
els.push({ type: 'arrow', x1: 320, y1: 240, x2: 400, y2: 240, color: 'blue' });
els.push({ type: 'arrow', x1: 700, y1: 240, x2: 780, y2: 240, color: 'blue' });
els.push({ type: 'box', x: 1420, y: 160, w: 440, h: 150, color: 'green', fill: 'solid', text: 'all yes -> local model\n(Ollama / llama.cpp, Qwen3)\n-> 200', size: 26 });
els.push({ type: 'arrow', x1: 1300, y1: 235, x2: 1420, y2: 235, color: 'green' });
els.push({ type: 'box', x: 1420, y: 460, w: 440, h: 150, color: 'orange', fill: 'solid', text: 'any no -> HTTP 424\n(Failed Dependency)', size: 26 });
els.push({ type: 'arrow', x1: 1300, y1: 535, x2: 1420, y2: 535, color: 'orange' });
els.push({ type: 'arrow', x1: 1640, y1: 610, x2: 670, y2: 300, via: [900, 840], color: 'orange', dashed: true, label: 'gateway policy on 424', lx: 545, ly: 620 });
els.push({ type: 'box', x: 60, y: 420, w: 560, h: 120, color: 'purple', text: 'cloud model (Claude, GPT) -> 200\nonly where the customer allows it', size: 25 });
els.push({ type: 'arrow', x1: 470, y1: 300, x2: 400, y2: 420, color: 'purple', dashed: true });
els.push({ type: 'line', x1: 40, y1: 900, x2: 1880, y2: 900, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 945, text: 'Example rates from local0_budget.py: PP_RATE = 600 tok/s, TG_RATE = 35 tok/s, NUM_CTX = 8192 (put in your own llama-bench numbers)', color: 'white', size: 24 });
const ex = [['500-token question, 200 tokens out', '-> 200, answer locally', 'green'], ['6,000-token context', '-> 424: ~10 s prefill at 600 tok/s', 'orange'], ['9,000-token prompt', '-> 424: does not fit num_ctx', 'orange']];
ex.forEach(([a, b, c], i) => {
  els.push({ type: 'text', x: 60, y: 1005 + i * 48, text: a, color: 'grey', size: 25 });
  els.push({ type: 'text', x: 700, y: 1005 + i * 48, text: b, color: c, size: 25 });
});
export default { height: 1180, elements: els };
