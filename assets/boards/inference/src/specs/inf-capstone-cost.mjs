// Cost per day: all cloud vs hybrid (L4 always on + 25% escalation).
const X = (n) => 200 + n * 0.08;          // requests/day -> px
const Y = (d) => 820 - d * 2.5;           // $/day -> px
const els = [{ type: 'title', text: 'When does the local GPU pay off?' }];
els.push({ type: 'line', x1: 200, y1: 820, x2: 1820, y2: 820, color: 'grey' });
els.push({ type: 'line', x1: 200, y1: 820, x2: 200, y2: 190, color: 'grey' });
[0, 5000, 10000, 15000, 20000].forEach((n) => els.push({ type: 'text', x: X(n), y: 855, text: n.toLocaleString('en-US'), color: 'grey', size: 24, align: 'center' }));
[0, 60, 120, 180, 240].forEach((d) => els.push({ type: 'text', x: 185, y: Y(d), text: '$' + d, color: 'grey', size: 24, align: 'right' }));
els.push({ type: 'text', x: 1010, y: 895, text: 'requests per day', color: 'grey', size: 24, align: 'center' });
els.push({ type: 'text', x: 60, y: 165, text: 'cost per day', color: 'grey', size: 24 });
els.push({ type: 'line', x1: X(0), y1: Y(0), x2: X(20000), y2: Y(240), color: 'orange', stroke: 4 });
els.push({ type: 'line', x1: X(0), y1: Y(14.4), x2: X(20000), y2: Y(74.4), color: 'green', stroke: 4 });
els.push({ type: 'text', x: X(5000), y: Y(150), text: 'all cloud: N x $0.012', color: 'orange', size: 30, font: 'hand' });
els.push({ type: 'text', x: X(12500), y: Y(40), text: 'hybrid: $14.40 + 0.25 x N x $0.012', color: 'green', size: 30, font: 'hand' });
els.push({ type: 'circle', cx: X(1600), cy: Y(19.2), d: 30, color: 'yellow', fill: 'solid' });
els.push({ type: 'arrow', x1: X(4200), y1: Y(110), x2: X(1750), y2: Y(25), color: 'yellow', label: 'break-even: 1,600 requests/day', lx: X(5200), ly: Y(122), size: 28 });
els.push({ type: 'text', x: X(10500), y: Y(95), text: 'at 10,000/day: $120 vs $44 (63% less)', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 945, text: 'L4 at $0.60/h always on ($14.40/day). Escalation = 2,000 in + 400 out tokens at $3 / $15 per 1M = $0.012. Prices approx, late 2026, check current.', color: 'grey', size: 22 });
export default { height: 990, elements: els };
