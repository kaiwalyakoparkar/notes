// Lesson 13: what one 8,000-token prefill does to 64 decode streams (numbers from interference_sim.py).
const els = [{ type: 'title', text: 'One long prompt arrives: what the other 64 users feel' }];
els.push({ type: 'text', x: 960, y: 140, text: 'Llama-3.1-8B on one H100. A decode step for 64 users takes approx 7 ms. One 8,000-token prompt joins.', size: 26, align: 'center', color: 'grey' });
const X0 = 420, S = 3.2; // px per ms
const row = (y, name, c, segs, note) => {
  els.push({ type: 'text', x: 60, y: y + 35, text: name, size: 28, bold: true, color: c });
  let x = X0;
  segs.forEach(([ms, kind]) => {
    const w = ms * S;
    els.push({ type: 'box', x, y, w: w - 2, h: 70, color: kind === 'p' ? 'red' : 'green', fill: 'solid', rounded: false });
    x += w;
  });
  els.push({ type: 'text', x: X0, y: y + 105, text: note, size: 24 });
};
const dec = (n) => Array.from({ length: n }, () => [7, 'd']);
row(210, 'no chunking', 'red', [...dec(6), [223, 'p'], ...dec(6)], 'one step of approx 223 ms: every stream freezes');
row(400, 'chunked prefill', 'orange', [...dec(4), [62, 'p'], [62, 'p'], [62, 'p'], [62, 'p'], ...dec(4)], 'four steps of approx 62 ms: smaller freezes, more of them');
row(590, 'disaggregated', 'green', dec(40), 'every step stays at 7 ms: the prompt runs on a separate prefill GPU');
els.push({ type: 'box', x: X0 + 120, y: 740, w: 520, h: 70, text: 'prefill GPU: 8,000 tokens', color: 'purple', fill: 'solid', size: 24, rounded: false });
els.push({ type: 'arrow', x1: X0 + 640, y1: 775, x2: X0 + 820, y2: 775, color: 'purple', label: 'KV approx 1 GB, 21 ms' , lx: X0 + 810, ly: 745 });
els.push({ type: 'text', x: X0 + 840, y: 775, text: '-> decode GPU', size: 24, color: 'purple' });
els.push({ type: 'box', x: 60, y: 870, w: 30, h: 30, color: 'green', fill: 'solid', rounded: false });
els.push({ type: 'text', x: 105, y: 885, text: 'decode step', size: 24 });
els.push({ type: 'box', x: 300, y: 870, w: 30, h: 30, color: 'red', fill: 'solid', rounded: false });
els.push({ type: 'text', x: 345, y: 885, text: 'step that carries prefill work', size: 24 });
els.push({ type: 'text', x: 1860, y: 885, text: 'A voice agent with a 300 ms budget cannot accept a 223 ms freeze.', size: 24, align: 'right', color: 'grey' });
export default { height: 940, elements: els };
