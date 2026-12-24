// Lesson 1 story board: launch day. Four complaints, four different numbers.
const els = [{ type: 'title', text: 'Launch day: four complaints, four numbers' }];
const rows = [
  { who: 'Kettle Help user', say: '"I press Enter, and nothing appears for seconds."', c: 'pink', m: 'TTFT', d: 'time to first token\nthe first word is late' },
  { who: 'Kettle Help user', say: '"The answer types out too slowly."', c: 'orange', m: 'TPOT / ITL', d: 'time per output token\nthe typing is slow or stutters' },
  { who: 'Kettle Agent user', say: '"One bug fix took more than two minutes."', c: 'purple', m: 'E2E', d: 'end-to-end latency\nthe whole answer is late' },
  { who: 'The CEO', say: '"The GPU bill is too high."', c: 'red', m: '$ per 1M tokens', d: 'cost per token\nGPU hours ÷ tokens made' },
];
els.push({ type: 'text', x: 470, y: 160, align: 'center', size: 28, color: 'grey', text: 'what people say' });
els.push({ type: 'text', x: 1470, y: 160, align: 'center', size: 28, color: 'grey', text: 'the number you measure' });
rows.forEach((r, i) => {
  const y = 200 + i * 175;
  els.push({ type: 'box', x: 60, y, w: 820, h: 140, color: 'blue', text: r.who + '\n' + r.say, textColor: 'blue', size: 28 });
  els.push({ type: 'arrow', x1: 890, y1: y + 70, x2: 1060, y2: y + 70, color: r.c });
  els.push({ type: 'box', x: 1070, y, w: 300, h: 140, color: r.c, fill: 'solid', text: r.m, size: 32, bold: true });
  els.push({ type: 'text', x: 1400, y: y + 70, size: 27, color: r.c, text: r.d });
});
els.push({ type: 'text', x: 960, y: 935, align: 'center', size: 28, color: 'grey', text: 'Each number has a different cause and a different fix. "It is slow" gives nobody a place to start.' });
export default { height: 990, elements: els };
