// Orca: request-level vs iteration-level scheduling.
const els = [{ type: 'title', text: 'Orca: schedule every iteration, not every request' }];
els.push({ type: 'text', x: 60, y: 150, text: 'Request-level batching (before)', color: 'red', size: 28, bold: true });
const lens = [3, 9, 4, 6];
lens.forEach((l, r) => {
  for (let i = 0; i < 9; i++) els.push({ type: 'box', x: 60 + i * 88, y: 190 + r * 62, w: 78, h: 48, color: i < l ? 'red' : 'grey', fill: i < l ? 'hachure' : undefined, text: '' });
});
els.push({ type: 'text', x: 60, y: 460, text: 'Grey = slot waits for the longest request. New requests wait outside.', color: 'red', size: 24 });
els.push({ type: 'text', x: 1000, y: 150, text: 'Iteration-level scheduling (Orca)', color: 'green', size: 28, bold: true });
const rows = [[3, 'A', 6, 'E'], [9, 'B', 0, ''], [4, 'C', 5, 'F'], [6, 'D', 3, 'G']];
const col = { A: 'green', B: 'teal', C: 'blue', D: 'purple', E: 'orange', F: 'pink', G: 'yellow' };
rows.forEach(([l1, a, l2, b], r) => {
  for (let i = 0; i < 9; i++) {
    let c = 'grey', fill;
    if (i < l1) { c = col[a]; fill = 'hachure'; } else if (b && i < l1 + l2) { c = col[b]; fill = 'hachure'; }
    els.push({ type: 'box', x: 1000 + i * 88, y: 190 + r * 62, w: 78, h: 48, color: c, fill, text: '' });
  }
});
els.push({ type: 'text', x: 1000, y: 460, text: 'A slot frees -> a new request joins at the next step.', color: 'green', size: 24 });
els.push({ type: 'arrow', x1: 60, y1: 500, x2: 840, y2: 500, color: 'grey', label: 'decode steps', lx: 450, ly: 530 });
els.push({ type: 'arrow', x1: 1000, y1: 500, x2: 1780, y2: 500, color: 'grey', label: 'decode steps', lx: 1390, ly: 530 });
els.push({ type: 'line', x1: 60, y1: 570, x2: 1860, y2: 570, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 615, text: 'Second idea, selective batching: batch the matmuls of all requests; run attention per request (different lengths).', color: 'white', size: 25 });
els.push({ type: 'text', x: 60, y: 665, text: 'Headline (OSDI 2022): 36.9x throughput at the same latency vs FasterTransformer, GPT-3 175B.', color: 'yellow', size: 28 });
export default { height: 710, elements: els };
