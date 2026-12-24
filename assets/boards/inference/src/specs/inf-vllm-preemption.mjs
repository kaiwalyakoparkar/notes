// Lesson 5: preemption by recompute when the KV cache is full
const els = [{ type: 'title', text: 'Preemption: the notebook shelf is full, so the newest order goes back in line' }];
const colors = { A: 'blue', B: 'green', C: 'purple', D: 'orange' };
function shelf(x0, y0, cells, title, note, noteColor) {
  els.push({ type: 'text', x: x0, y: y0, text: title, color: 'white', size: 28, bold: true });
  cells.forEach((c, i) => {
    const x = x0 + (i % 4) * 120, y = y0 + 40 + Math.floor(i / 4) * 80;
    if (c === '.') els.push({ type: 'box', x, y, w: 105, h: 65, color: 'grey', dashed: true, rounded: false, text: 'free', size: 20 });
    else els.push({ type: 'box', x, y, w: 105, h: 65, color: colors[c], fill: 'solid', rounded: false, text: c, size: 26 });
  });
  els.push({ type: 'text', x: x0, y: y0 + 400, text: note, color: noteColor, size: 23 });
}
shelf(60, 160, 'AAAABBBBBCCCDDDD'.split(''), '1. Every block is in use', 'All 16 blocks are in use.\nD needs one more block to keep\nwriting. None is free.', 'grey');
els.push({ type: 'arrow', x1: 560, y1: 360, x2: 680, y2: 360, color: 'red' });
shelf(700, 160, 'AAAABBBBBCCC....'.split(''), '2. Free all blocks of D (newest)', 'D goes back to the waiting queue.\nA, B and C get room to grow.\nNothing is lost: D keeps its tokens.', 'red');
els.push({ type: 'arrow', x1: 1200, y1: 360, x2: 1320, y2: 360, color: 'green' });
els.push({ type: 'text', x: 1340, y: 160, text: '3. Later: recompute D', color: 'white', size: 28, bold: true });
els.push({ type: 'box', x: 1340, y: 200, w: 520, h: 150, color: 'orange', text: 'Prefill D again:\nits prompt + the tokens it\nalready wrote, then continue', size: 26 });
els.push({ type: 'box', x: 1340, y: 380, w: 520, h: 120, color: 'green', text: 'With prefix caching on, D often\nhits its own old blocks (if not evicted)', size: 24 });
els.push({ type: 'text', x: 1340, y: 560, text: 'Cost: extra prefill work.\nV1 uses recompute only (no --swap-space).', color: 'orange', size: 23 });
els.push({ type: 'line', x1: 40, y1: 650, x2: 1880, y2: 650, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 700, text: 'Lab numbers: 256 blocks x 16 = 4,096 tokens of KV cache. Each request needs (256 + 1,024) / 16 = 80 blocks at the end.', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 750, text: '256 blocks fit only about 3 full requests, but each request needs only 16 blocks at admission, so the scheduler admits more.', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 810, text: 'Watch: the "Preemptions" field in the stats line and vllm:num_preemptions_total. Occasional = fine. Constant = work done twice.', color: 'red', size: 26 });
els.push({ type: 'text', x: 60, y: 860, text: 'Kitchen: the head chef throws away the newest notebook and puts that order back in line. A cook rewrites it later from the order slip.', color: 'grey', size: 25 });
export default { height: 920, elements: els };
