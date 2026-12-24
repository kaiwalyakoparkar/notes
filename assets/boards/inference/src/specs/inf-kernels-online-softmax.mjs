// Lesson 10: online softmax worked by hand on one row of 4 scores, in 2 tiles
const els = [{ type: 'title', text: 'Online softmax: add up a row you never see all at once' }];
els.push({ type: 'text', x: 70, y: 150, text: 'One query row has 4 scores: [2, 1, 4, 0]. The counter (SRAM) holds only 2 at a time.', color: 'white', size: 28 });
const tile = (x, t, sc) => {
  els.push({ type: 'text', x, y: 220, text: t, color: 'blue', size: 28, bold: true });
  sc.forEach((v, i) => els.push({ type: 'box', x: x + i * 130, y: 250, w: 110, h: 70, color: 'blue', fill: 'solid', text: String(v), size: 30 }));
};
tile(70, 'Tile 1', [2, 1]);
tile(720, 'Tile 2', [4, 0]);
els.push({ type: 'box', x: 70, y: 360, w: 560, h: 170, color: 'green', text: 'm = 2 (largest so far)\nl = e^(2−2) + e^(1−2)\n  = 1 + 0.368 = 1.368', size: 26 });
els.push({ type: 'arrow', x1: 632, y1: 445, x2: 718, y2: 445, color: 'green' });
els.push({ type: 'box', x: 720, y: 360, w: 760, h: 170, color: 'orange', text: 'new max m = 4, so rescale the old sum:\nfix = e^(2−4) = 0.135\nl = 1.368 × 0.135 + e^(4−4) + e^(0−4) = 1.203', size: 26 });
els.push({ type: 'box', x: 1530, y: 360, w: 320, h: 170, color: 'green', fill: 'solid', text: 'whole row at once:\ne^−2 + e^−3 + e^0 + e^−4\n= 1.203  (same)', size: 24 });
els.push({ type: 'line', x1: 70, y1: 580, x2: 1850, y2: 580, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 630, text: 'Keep 3 running values per query row:  m = largest score so far,  l = sum of e^(score − m),  o = weighted sum of V rows.', color: 'white', size: 26 });
els.push({ type: 'text', x: 70, y: 680, text: 'When a bigger score arrives, multiply the old l and o by e^(m_old − m_new). At the end, output = o / l.', color: 'white', size: 26 });
els.push({ type: 'text', x: 70, y: 730, text: 'Exact rewrite of the same formula, so FlashAttention is exact (only floating-point rounding differs).', color: 'green', size: 26, bold: true });
els.push({ type: 'text', x: 70, y: 780, text: 'Kitchen: you taste each new tray as it comes; if one is saltier than any before, you re-weigh your earlier notes once.', color: 'grey', size: 25 });
export default { height: 830, elements: els };
