// Lesson 9 story board: night edits type slowly on an idle GPU; speculation on at night, off at peak
const els = [{ type: 'title', text: 'Night shift: few users, an idle GPU, slow edits' }];
const x0 = 200, x1 = 1700, yb = 560, yt = 230, sx = h => x0 + h / 24 * (x1 - x0), sy = v => yb - v / 70 * (yb - yt);
// zones
els.push({ type: 'box', x: sx(0), y: yt - 40, w: sx(7) - sx(0), h: yb - yt + 40, color: 'green', text: '', rounded: false });
els.push({ type: 'box', x: sx(9), y: yt - 40, w: sx(19) - sx(9), h: yb - yt + 40, color: 'orange', text: '', rounded: false });
els.push({ type: 'box', x: sx(22), y: yt - 40, w: sx(24) - sx(22), h: yb - yt + 40, color: 'green', text: '', rounded: false });
els.push({ type: 'text', x: sx(3.5), y: yt - 10, text: 'night: 1-4 requests', color: 'green', size: 24, align: 'center' });
els.push({ type: 'text', x: sx(14), y: yt - 10, text: 'peak: 64+ requests per step', color: 'orange', size: 24, align: 'center' });
// curve
const pts = [[0, 3], [2, 2], [4, 2], [6, 4], [8, 25], [10, 60], [12, 68], [14, 64], [16, 66], [18, 50], [20, 20], [22, 6], [24, 3]];
for (let i = 1; i < pts.length; i++) els.push({ type: 'line', x1: sx(pts[i - 1][0]), y1: sy(pts[i - 1][1]), x2: sx(pts[i][0]), y2: sy(pts[i][1]), color: 'blue' });
els.push({ type: 'line', x1: x0, y1: yb, x2: x1, y2: yb, color: 'grey' });
[0, 6, 12, 18, 24].forEach(h => els.push({ type: 'text', x: sx(h), y: yb + 30, text: (h < 10 ? '0' : '') + h + ':00', color: 'grey', size: 22, align: 'center' }));
els.push({ type: 'text', x: 70, y: sy(35), text: 'Kettle Agent\ntraffic\n(illustrative)', color: 'blue', size: 22 });
// one step at night
els.push({ type: 'line', x1: 70, y1: 640, x2: 1850, y2: 640, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 690, text: 'One decode step at 2 a.m. (Qwen3-8B, H100, batch 1):', color: 'white', size: 28, bold: true });
els.push({ type: 'text', x: 70, y: 765, text: 'walk to the pantry\n(read 16.4 GB)', color: 'grey', size: 22 });
els.push({ type: 'box', x: 330, y: 730, w: 1300, h: 70, color: 'blue', fill: 'solid', text: 'memory time ≈ 4.9 ms', size: 26, rounded: false });
els.push({ type: 'text', x: 70, y: 860, text: 'cooking\n(the math)', color: 'grey', size: 22 });
els.push({ type: 'box', x: 330, y: 830, w: 6, h: 60, color: 'red', fill: 'solid', text: '', rounded: false });
els.push({ type: 'text', x: 360, y: 860, text: 'compute ≈ 0.017 ms: the chef (tensor cores) is busy only ~0.3% of the step', color: 'red', size: 26 });
els.push({ type: 'text', x: 70, y: 950, text: 'Each edit is mostly the old file, copied. Yet it still types one token per walk to the pantry.', color: 'white', size: 27 });
els.push({ type: 'text', x: 70, y: 1000, text: 'Goal: turn the idle chef into more tokens per walk at night, and switch the trick off at peak.', color: 'green', size: 27, bold: true });
export default { height: 1050, elements: els };
