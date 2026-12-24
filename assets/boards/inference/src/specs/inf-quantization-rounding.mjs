// Lesson 8: the 4-weight INT4 worked example, and how one outlier wipes out its neighbours
const els = [{ type: 'title', text: 'Rounding to INT4: one big value ruins the ruler' }];
const cols = ['weight w', 'step = w / scale, rounded', 'used value = scale × step', 'error'];
const rowY = (base, i) => base + i * 72;
const table = (yTop, title, scale, w, q, back, err, bad) => {
  els.push({ type: 'text', x: 70, y: yTop, text: title, color: bad ? 'red' : 'green', size: 30, bold: true });
  cols.forEach((c, i) => els.push({ type: 'text', x: 70, y: rowY(yTop + 60, i) + 30, text: c, color: 'grey', size: 24 }));
  w.forEach((_, j) => {
    const x = 560 + j * 330;
    [w[j], q[j], back[j], err[j]].forEach((v, i) => {
      const zero = bad && i === 2 && v === '0';
      els.push({ type: 'box', x, y: rowY(yTop + 60, i), w: 280, h: 60, text: v, size: 26,
        color: zero ? 'red' : i === 0 ? 'blue' : i === 1 ? 'yellow' : i === 2 ? 'green' : 'white', fill: zero ? 'solid' : undefined });
    });
  });
  els.push({ type: 'text', x: 1880, y: yTop, text: 'scale = ' + scale, color: bad ? 'red' : 'green', size: 28, align: 'right' });
};
table(150, 'Normal group: largest value 0.40, so scale = 0.40 / 7 = 0.0571', '0.0571',
  ['0.12', '−0.40', '0.05', '0.31'], ['2', '−7', '1', '5'], ['0.114', '−0.400', '0.057', '0.286'], ['0.006', '0.000', '−0.007', '0.024'], false);
table(560, 'Same group with an outlier 3.10: scale = 3.10 / 7 = 0.443', '0.443',
  ['0.12', '−0.40', '0.05', '3.10'], ['0', '−1', '0', '7'], ['0', '−0.443', '0', '3.10'], ['0.12', '0.043', '0.05', '0.00'], true);
els.push({ type: 'line', x1: 70, y1: 935, x2: 1850, y2: 935, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 980, text: 'INT4 has only 16 marks on its ruler (−8 to 7). The largest value decides how far apart the marks are.', color: 'white', size: 27 });
els.push({ type: 'text', x: 70, y: 1025, text: 'With marks 0.443 apart, the small weights 0.12 and 0.05 fall on the 0 mark: their information is gone.', color: 'red', size: 27 });
els.push({ type: 'text', x: 70, y: 1070, text: 'Fix: give each small group its own ruler (group-wise scales), or protect the big values (AWQ, SmoothQuant).', color: 'green', size: 27 });
export default { height: 1120, elements: els };
