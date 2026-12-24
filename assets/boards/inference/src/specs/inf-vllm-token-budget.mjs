// Scheduler token budget per step, with and without chunked prefill
const X0 = 330, W = 1300, B = 2048, px = t => Math.round(W * t / B);
const els = [
  { type: 'title', text: 'One step = one token budget (max_num_batched_tokens = 2048)', size: 48 },
  { type: 'text', x: 60, y: 150, text: 'Chunked prefill ON: decodes go first, a long prompt fills what is left', color: 'green', font: 'hand', size: 34 },
];
const chunks = [1848, 1848, 1848, 1456];
chunks.forEach((c, i) => {
  const y = 200 + i * 105;
  els.push({ type: 'text', x: 60, y: y + 38, text: `step ${i + 1}`, color: 'grey', size: 26 });
  els.push({ type: 'box', x: X0, y, w: px(200), h: 76, color: 'blue', fill: 'solid', fillColor: '#173a5c', rounded: false, text: '200\ndecodes', size: 20, textColor: 'white' });
  els.push({ type: 'box', x: X0 + px(200), y, w: px(c), h: 76, color: 'orange', fill: 'solid', fillColor: '#4a3010', rounded: false, text: `prefill chunk ${i + 1}: ${c} tokens`, size: 24, textColor: 'white' });
  if (c < 1848) els.push({ type: 'box', x: X0 + px(200 + c), y, w: px(B - 200 - c), h: 76, color: 'grey', rounded: false, text: 'room for\nnew request', size: 18 });
});
els.push({ type: 'line', x1: X0 + W, y1: 185, x2: X0 + W, y2: 630, color: 'yellow', dashed: true });
els.push({ type: 'text', x: X0 + W + 15, y: 230, text: 'budget\nedge\n(2048)', color: 'yellow', size: 22 });
els.push({ type: 'text', x: 60, y: 650, text: 'The 7,000-token prompt finishes prefill in 4 steps. The 200 chats still get one token every step: ITL stays smooth.', color: 'green', size: 26 });

els.push({ type: 'line', x1: 40, y1: 700, x2: 1880, y2: 700, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 750, text: 'Chunked prefill OFF: the whole prompt runs in one step', color: 'red', font: 'hand', size: 34 });
els.push({ type: 'text', x: 60, y: 838, text: 'step 1', color: 'grey', size: 26 });
els.push({ type: 'box', x: X0, y: 800, w: px(200), h: 76, color: 'blue', fill: 'solid', fillColor: '#173a5c', rounded: false, text: '200\ndecodes', size: 20, textColor: 'white' });
els.push({ type: 'box', x: X0 + px(200), y: 800, w: 1530 - px(200), h: 76, color: 'red', fill: 'solid', fillColor: '#4a1010', rounded: false, text: 'prefill: all 7,000 tokens in one step  (about 3.5x the tokens of a normal step)', size: 24, textColor: 'white' });
els.push({ type: 'text', x: 60, y: 940, text: 'Every chat waits for this one long step. Their next token is late: an ITL spike that users see as a "freeze" in the stream.', color: 'red', size: 26 });
els.push({ type: 'text', x: 60, y: 990, text: 'Smaller budget -> smoother ITL, slower TTFT for long prompts. Bigger budget -> faster TTFT, bigger ITL spikes.', color: 'white', size: 26 });
export default { height: 1050, elements: els };
