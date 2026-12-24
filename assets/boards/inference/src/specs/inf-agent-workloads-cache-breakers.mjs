// What breaks a prefix cache: one changed token early = miss for everything after it
const X0 = 330, H = 70;
const els = [
  { type: 'title', text: 'Cache breakers: the first changed token decides everything' },
  { type: 'text', x: 60, y: 135, text: 'Each box = part of the prompt, in order. Green = cache hit. Red = recomputed (prefill again).', color: 'white', size: 26 },
];
function row(y, label, labelColor, parts, note) {
  els.push({ type: 'text', x: 60, y: y + H / 2, text: label, color: labelColor, size: 24 });
  let x = X0;
  parts.forEach(([w, text, hit]) => {
    els.push({ type: 'box', x, y, w, h: H, text, size: 20, rounded: false, color: hit ? 'green' : 'red', fill: 'solid', fillColor: hit ? '#123d12' : '#4a1010', textColor: 'white' });
    x += w;
  });
  els.push({ type: 'text', x: X0, y: y + H + 28, text: note, color: 'grey', size: 22 });
}
row(190, 'Good layout', 'green', [[260, 'system prompt', 1], [360, 'tools (fixed order)', 1], [260, 'repo context', 1], [300, 'history', 1], [190, 'date + new msg', 0]],
  'Stable first, changing last: only the new tail is computed.');
row(360, 'Timestamp first', 'red', [[200, 'Time 14:03:27', 0], [260, 'system prompt', 0], [360, 'tools', 0], [260, 'repo context', 0], [290, 'history + msg', 0]],
  'The first block differs every request, so every chained hash after it differs: 0% hits.');
row(530, 'Tool order changed', 'orange', [[260, 'system prompt', 1], [360, 'tools: B, A, C', 0], [260, 'repo context', 0], [300, 'history', 0], [190, 'new msg', 0]],
  'An MCP server reconnects, a dict is re-sorted: hits stop at the first moved tool.');
row(700, 'Evicted during pause', 'purple', [[260, 'system prompt', 1], [360, 'tools', 1], [260, 'repo context', 1], [300, 'history (evicted)', 0], [190, 'new msg', 0]],
  'A 3-minute test run, memory pressure from other users: LRU dropped this session\'s blocks.');
els.push({ type: 'text', x: 60, y: 880, text: 'Same rule in vLLM, SGLang, llama.cpp, Anthropic and OpenAI: exact match, from the first token, in order.', color: 'yellow', size: 27 });
els.push({ type: 'text', x: 60, y: 930, text: 'Fix: put dynamic values (time, user, request ID) at the END, sort tools, keep the template stable, route sessions sticky.', color: 'white', size: 25 });
export default { height: 990, elements: els };
