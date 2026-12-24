// Lesson 12: the error budget as a monthly allowance, and burn rates.
const els = [{ type: 'title', text: 'The error budget: an allowance of slow requests' }];
els.push({ type: 'text', x: 960, y: 140, text: 'SLO: 99% of requests have TTFT <= 1.0 s over 30 days. The budget is the 1% that may be slow.', size: 27, align: 'center', color: 'grey' });
const X0 = 420, W = 1400; // 30 days = 1400 px
const rows = [
  ['burn rate 1', 30, 'budget lasts exactly 30 days', 'green', 'no alert'],
  ['burn rate 6', 5, '5% of the budget in 6 hours: gone in 5 days', 'orange', 'ticket'],
  ['burn rate 14.4', 30 / 14.4, '2% of the budget in 1 hour: gone in approx 2 days', 'red', 'page someone'],
];
rows.forEach(([name, days, note, c, action], i) => {
  const y = 220 + i * 150;
  els.push({ type: 'text', x: 60, y: y + 40, text: name, size: 30, bold: true, color: c });
  els.push({ type: 'box', x: X0, y, w: W, h: 80, color: 'grey', rounded: false });
  els.push({ type: 'box', x: X0, y, w: (W * days) / 30, h: 80, color: c, fill: 'solid', rounded: false });
  els.push({ type: 'text', x: X0 + 20, y: y + 110, text: note + '  ->  ' + action, size: 25 });
});
els.push({ type: 'text', x: X0, y: 680, text: 'day 0', size: 22, color: 'grey' });
els.push({ type: 'text', x: X0 + W, y: 680, text: 'day 30', size: 22, color: 'grey', align: 'right' });
// Two windows
els.push({ type: 'box', x: 60, y: 740, w: 860, h: 120, text: 'Long window (1 h or 6 h):\n"is this big enough to matter?"', color: 'blue', fill: 'solid', size: 26 });
els.push({ type: 'box', x: 1000, y: 740, w: 860, h: 120, text: 'Short window (5 min or 30 min):\n"is it still happening now?"', color: 'teal', fill: 'solid', size: 26 });
els.push({ type: 'text', x: 960, y: 910, text: 'Alert only when both windows agree: no 3 a.m. page for a short spike, and the alert stops soon after the fix.', size: 26, align: 'center' });
export default { height: 960, elements: els };
