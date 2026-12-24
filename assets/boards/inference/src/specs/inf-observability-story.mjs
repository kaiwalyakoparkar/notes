// Lesson 12 story board: the 3 a.m. page. The old dashboard is green; the hidden signals are not.
const els = [{ type: 'title', text: '03:00: "Kettle feels slow". The dashboard says all is fine.' }];
// Left: the page
els.push({ type: 'box', x: 60, y: 170, w: 420, h: 300, color: 'blue' });
els.push({ type: 'text', x: 270, y: 215, text: 'On-call phone', size: 28, bold: true, align: 'center', color: 'blue' });
els.push({ type: 'box', x: 100, y: 260, w: 340, h: 170, text: 'PAGE 03:00\nKettle Help feels slow.\nCustomers wait for\nthe first word.', color: 'red', fill: 'solid', size: 25 });
els.push({ type: 'arrow', x1: 480, y1: 320, x2: 580, y2: 320, color: 'grey' });
// Middle: the old dashboard, all green
els.push({ type: 'box', x: 590, y: 170, w: 600, h: 520, color: 'green' });
els.push({ type: 'text', x: 890, y: 215, text: 'The old dashboard', size: 28, bold: true, align: 'center', color: 'green' });
const green = [['Request rate', 'normal'], ['Error rate', '0%'], ['nvidia-smi GPU-Util', '100% (as always)'], ['GPU memory used', 'approx 90% (as always)']];
green.forEach(([k, v], i) => {
  const y = 260 + i * 105;
  els.push({ type: 'box', x: 620, y, w: 300, h: 80, text: k, color: 'green', fill: 'solid', size: 24 });
  els.push({ type: 'text', x: 940, y: y + 40, text: v, size: 24 });
});
// Right: what it does not show
els.push({ type: 'box', x: 1250, y: 170, w: 610, h: 520, color: 'red' });
els.push({ type: 'text', x: 1555, y: 215, text: 'What it does not show', size: 28, bold: true, align: 'center', color: 'red' });
const red = [['TTFT p95', '0.4 s -> 2.1 s'], ['Prefix cache hit rate', '85% -> 3%'], ['Prefill work', 'approx 6x more']];
red.forEach(([k, v], i) => {
  const y = 270 + i * 130;
  els.push({ type: 'box', x: 1280, y, w: 300, h: 90, text: k, color: 'red', fill: 'solid', size: 24 });
  els.push({ type: 'text', x: 1600, y: y + 45, text: v, size: 27, bold: true, color: 'red' });
});
els.push({ type: 'text', x: 60, y: 560, text: 'Question for this lesson:', size: 26, color: 'grey' });
els.push({ type: 'text', x: 60, y: 610, text: 'which panel finds\nthe cause in 5 minutes?', size: 28, bold: true });
els.push({ type: 'text', x: 960, y: 770, text: 'Green numbers measure the machines. Users feel the first word, the stream and the cache. This lesson builds the panels for those.', size: 26, align: 'center' });
els.push({ type: 'text', x: 960, y: 820, text: 'Kitchen picture: "a chef was at the stove every minute" does not tell you that guests wait an hour for a starter.', size: 25, align: 'center', color: 'grey' });
export default { height: 880, elements: els };
