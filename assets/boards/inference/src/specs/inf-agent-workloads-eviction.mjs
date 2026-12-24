// Lesson 7: tool pauses + small KV cache = LRU eviction = full prefill on the next turn
const els = [{ type: 'title', text: 'Eviction: a session that pauses for a tool can lose its notebook' }];
const X0 = 300;
const lane = (y, name, segs) => {
  els.push({ type: 'text', x: 60, y: y + 35, text: name, color: 'grey', size: 26 });
  segs.forEach(([x, w, color, text, extra]) => els.push({ type: 'box', x: X0 + x, y, w, h: 70, color, rounded: false, text, size: 22, ...extra }));
};
lane(170, 'session 1', [[0, 300, 'green', 'turn 3 (running)', { fill: 'solid' }], [300, 520, 'grey', 'tool pause (tests run, 5 s)\nblocks have reference count 0', { dashed: true }], [820, 280, 'green', 'evicted!', { fill: 'solid', fillColor: '#f98a63' }], [1100, 450, 'red', 'turn 4: cache miss\nfull prefill again', { fill: 'solid' }]]);
lane(290, 'sessions 2-16', [[0, 1550, 'blue', 'new turns need KV blocks now; free memory is gone', { fill: 'solid' }]]);
els.push({ type: 'arrow', x1: X0 + 960, y1: 290, x2: X0 + 960, y2: 245, color: 'red', label: 'LRU takes the oldest unused blocks', lx: X0 + 1250, ly: 265 });
els.push({ type: 'line', x1: 40, y1: 420, x2: 1880, y2: 420, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 470, text: 'The lab numbers (vLLM, --num-gpu-blocks-override, 16 sessions, 10 turns, --think 5)', color: 'blue', size: 30 });
const need = 7000 + 16 * 8100, PX = 1400 / need;
const bars = [['need', need, 'blue', '7,000 shared + 16 sessions x ~8,100 private ≈ 137,000 tokens at the end'], ['8000 blocks', 128000, 'orange', '128k tokens: a little short, some sessions lose their cache'], ['3000 blocks', 48000, 'red', '48k tokens: far too small, many must lose it']];
bars.forEach(([n, tok, c, t], i) => {
  const y = 520 + i * 95;
  els.push({ type: 'text', x: 60, y: y + 35, text: n, color: 'grey', size: 26 });
  els.push({ type: 'box', x: X0, y, w: Math.round(tok * PX), h: 70, color: c, fill: 'solid', rounded: false, text: tok * PX > 900 ? t : '', size: 22 });
  if (tok * PX <= 900) els.push({ type: 'text', x: X0 + Math.round(tok * PX) + 20, y: y + 35, text: t, color: c, size: 24 });
});
els.push({ type: 'text', x: 60, y: 840, text: 'Expected: hit rate ~90% with no override, lower at 8000 blocks, much lower at 3000. Preemptions and turn 2+ TTFT rise.', color: 'white', size: 25 });
els.push({ type: 'text', x: 60, y: 890, text: 'Fixes: size KV for your sessions, FP8 KV (about 2x tokens), a CPU/disk tier (SGLang HiCache, LMCache), a longer provider cache lifetime.', color: 'green', size: 25 });
export default { height: 950, elements: els };
