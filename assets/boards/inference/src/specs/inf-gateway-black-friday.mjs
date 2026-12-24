// Black Friday: demand vs GPU capacity, and the cold-start gap.
const X = (t) => 180 + (t + 15) * 21.87;   // t in minutes from 00:00
const Y = (r) => 820 - r * 6;              // r in requests/s
const els = [{ type: 'title', text: 'Black Friday: the spike is faster than a cold start' }];
// axes
els.push({ type: 'line', x1: 180, y1: 820, x2: 1850, y2: 820, color: 'grey' });
els.push({ type: 'line', x1: 180, y1: 820, x2: 180, y2: 190, color: 'grey' });
[[-15, '23:45'], [0, '00:00'], [15, '00:15'], [30, '00:30'], [45, '00:45'], [60, '01:00']].forEach(([t, l]) =>
  els.push({ type: 'text', x: X(t), y: 855, text: l, color: 'grey', align: 'center', size: 24 }));
[0, 24, 48, 72, 96].forEach((r) => els.push({ type: 'text', x: 165, y: Y(r), text: String(r), color: 'grey', align: 'right', size: 24 }));
els.push({ type: 'text', x: 40, y: 175, text: 'req/s', color: 'grey', size: 24 });
// gap (drawn first, under the lines)
els.push({ type: 'box', x: X(1.5), y: Y(85), w: X(12) - X(1.5), h: Y(72) - Y(85), color: 'red', fill: 'hachure', rounded: false, stroke: 1.5 });
// demand
els.push({ type: 'line', x1: X(-15), y1: Y(5), x2: X(0), y2: Y(5), color: 'pink', stroke: 4 });
els.push({ type: 'line', x1: X(0), y1: Y(5), x2: X(1.5), y2: Y(85), color: 'pink', stroke: 4 });
els.push({ type: 'line', x1: X(1.5), y1: Y(85), x2: X(60), y2: Y(85), color: 'pink', stroke: 4 });
els.push({ type: 'text', x: X(40), y: Y(85) - 30, text: 'demand: 85 req/s (forecast was 50)', color: 'pink', size: 28, font: 'hand', align: 'center' });
// capacity
els.push({ type: 'line', x1: X(-15), y1: Y(72), x2: X(12), y2: Y(72), color: 'green', stroke: 4 });
els.push({ type: 'line', x1: X(12), y1: Y(72), x2: X(12), y2: Y(96), color: 'green', stroke: 4 });
els.push({ type: 'line', x1: X(12), y1: Y(96), x2: X(60), y2: Y(96), color: 'green', stroke: 4 });
els.push({ type: 'text', x: X(-14), y: Y(72) + 34, text: 'capacity: 6 x 12 = 72', color: 'green', size: 26, font: 'hand' });
els.push({ type: 'text', x: X(40), y: Y(96) - 30, text: '8 replicas = 96 req/s', color: 'green', size: 28, font: 'hand', align: 'center' });
// events
els.push({ type: 'arrow', x1: X(3), y1: 620, x2: X(3), y2: Y(72) + 8, color: 'teal', label: 'KEDA asks for 8', lx: X(3) + 120, ly: 650 });
els.push({ type: 'arrow', x1: X(12) + 160, y1: 520, x2: X(12) + 6, y2: Y(84), color: 'teal', label: 'replicas 7, 8 ready', lx: X(12) + 230, ly: 550 });
els.push({ type: 'text', x: X(-14), y: 700, text: 'pre-scaled\nto 6 at 23:00', color: 'yellow', size: 26, font: 'hand' });
els.push({ type: 'text', x: X(1.5) + 10, y: Y(85) - 75, text: 'gap for approx 11 minutes:\nadmission control\n+ cloud spill', color: 'red', size: 26, font: 'hand' });
// footer
els.push({ type: 'text', x: 40, y: 920, text: 'The ramp takes 90 s. A new replica takes 5-15 min. Pre-scale for known events, refuse early, and spill the rest to the cloud.', color: 'white', size: 27 });
export default { height: 970, elements: els };
