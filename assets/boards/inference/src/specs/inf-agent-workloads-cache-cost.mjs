// Lesson 7: cost per turn with and without provider prompt caching (write 1.25x, read 0.1x)
const els = [{ type: 'title', text: 'Prompt caching price maths, turn by turn (P = base input price per token)' }];
const rows = [[1, 7060, 0], [2, 7870, 7060], [3, 8680, 7870], [4, 9490, 8680], [5, 10300, 9490], [6, 11110, 10300], [7, 11920, 11110], [8, 12730, 11920], [9, 13540, 12730], [10, 14350, 13540]];
const X0 = 220, BH = 30, PX = 1350 / 14350;
els.push({ type: 'text', x: X0, y: 140, text: 'grey = no caching (every token at 1 P)', color: 'grey', size: 24 });
els.push({ type: 'text', x: X0 + 560, y: 140, text: 'green = cached part at 0.1 P', color: 'green', size: 24 });
els.push({ type: 'text', x: X0 + 1000, y: 140, text: 'orange = new part at 1.25 P (cache write)', color: 'orange', size: 24 });
rows.forEach(([t, p, c], i) => {
  const y = 180 + i * 72;
  const cost = Math.round(c * 0.1 + (p - c) * 1.25);
  els.push({ type: 'text', x: 60, y: y + 30, text: `turn ${t}`, color: 'grey', size: 24 });
  els.push({ type: 'box', x: X0, y, w: Math.round(p * PX), h: BH, color: 'grey', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: X0 + Math.round(p * PX) + 15, y: y + BH / 2, text: `${p.toLocaleString('en-US')} P`, color: 'grey', size: 20 });
  const gw = Math.round(c * 0.1 * PX), ow = Math.round((p - c) * 1.25 * PX);
  if (gw) els.push({ type: 'box', x: X0, y: y + BH + 2, w: gw, h: BH, color: 'green', fill: 'solid', rounded: false });
  els.push({ type: 'box', x: X0 + gw, y: y + BH + 2, w: Math.max(4, ow), h: BH, color: 'orange', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: X0 + gw + Math.max(4, ow) + 15, y: y + BH + 2 + BH / 2, text: `${cost.toLocaleString('en-US')} P`, color: 'green', size: 20 });
});
els.push({ type: 'text', x: 60, y: 930, text: 'Totals: no caching 107,050 P.  Caching ≈ 27,200 P (25%).  If turn 1 also reads the warm 7,000-token prefix: ≈ 19,200 P (18%).', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 980, text: 'The cached part grows every turn and the new part stays the same size, so longer sessions save more.', color: 'green', size: 26 });
export default { height: 1040, elements: els };
