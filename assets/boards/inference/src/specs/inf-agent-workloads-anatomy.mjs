// Anatomy of an agent session: huge shared prefix, growing history, tiny output
const S = 0.105;           // px per token
const X0 = 230;
const els = [
  { type: 'title', text: 'One agent session: what each turn sends to the model' },
  { type: 'text', x: 60, y: 135, text: 'Each bar = one request (prompt tokens). Width is to scale. The model writes only ~150 tokens per turn.', color: 'white', size: 26 },
];
const seg = (x, w, color, fillColor, text) => ({ type: 'box', x, y: 0, w, h: 58, color, fill: 'solid', fillColor, rounded: false, text, size: 20, textColor: 'white' });
const turns = [1, 2, 3, 6, 10];
turns.forEach((t, i) => {
  const y = 190 + i * 112;
  els.push({ type: 'text', x: 60, y: y + 29, text: `turn ${t}`, color: 'grey', size: 26 });
  let x = X0;
  const parts = [];
  parts.push([2000, 'green', '#123d12', 'system 2k']);
  parts.push([5000, 'green', '#123d12', 'tool + MCP schemas 5k']);
  const hist = (t - 1) * 810;
  if (hist) parts.push([hist, 'blue', '#173a5c', t > 2 ? `history ${(hist / 1000).toFixed(1)}k` : '']);
  parts.push([60, 'orange', '#4a3010', '']);
  const cachedUpTo = t === 1 ? 7000 : 7000 + (t - 2) * 810 + 60;   // previous prompt is cached
  parts.forEach(([n, c, f, label]) => {
    const w = Math.max(6, Math.round(n * S));
    els.push({ ...seg(x, w, c, f, label), y });
    x += w;
  });
  // cached bracket
  const cx = X0 + Math.round(cachedUpTo * S);
  els.push({ type: 'line', x1: X0, y1: y + 70, x2: cx, y2: y + 70, color: 'yellow' });
  els.push({ type: 'text', x: x + 20, y: y + 29, text: `${(7060 + hist).toLocaleString('en-US')} tok`, color: 'white', size: 22 });
});
els.push({ type: 'text', x: 60, y: 765, text: 'green = the same for EVERY session (shared prefix)', color: 'green', size: 23 });
els.push({ type: 'text', x: 700, y: 765, text: 'blue = this session (tool results, past answers)', color: 'blue', size: 23 });
els.push({ type: 'text', x: 1300, y: 765, text: 'orange = new user message', color: 'orange', size: 23 });
els.push({ type: 'text', x: 60, y: 810, text: 'yellow line = tokens already in the KV cache from the previous turn (turn 1: from other sessions). No prefill needed for them.', color: 'yellow', size: 23 });
els.push({ type: 'text', x: 60, y: 880, text: '10 turns: 107,050 prompt tokens in, 1,500 tokens out (~71:1). With a warm cache, ~93% of prompt tokens are hits.', color: 'white', size: 27 });
els.push({ type: 'text', x: 60, y: 930, text: 'Between turns the agent waits for tools (tests, grep, web): the KV cache must survive the pause, or the next turn pays full prefill.', color: 'grey', size: 25 });
export default { height: 990, elements: els };
