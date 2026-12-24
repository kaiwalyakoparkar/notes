// How to read the sweep: throughput flattens, latency explodes, the knee is where you operate.
const els = [{ type: 'title', text: 'Reading the curves: find the knee' }];
const X0 = 160, Y0 = 760, X1 = 1700;
els.push({ type: 'arrow', x1: X0, y1: Y0, x2: X1, y2: Y0, color: 'grey' });
els.push({ type: 'arrow', x1: X0, y1: Y0, x2: X0, y2: 170, color: 'grey' });
for (const [x, l] of [[180, '1'], [500, '4'], [800, '16'], [1100, '64'], [1400, '256']]) {
  els.push({ type: 'line', x1: x, y1: Y0 - 12, x2: x, y2: Y0 + 12, color: 'grey', stroke: 3 });
  els.push({ type: 'text', x, y: Y0 + 45, align: 'center', size: 26, color: 'grey', text: l });
}
els.push({ type: 'text', x: X1 + 140, y: Y0 + 45, align: 'right', size: 26, color: 'grey', text: 'concurrency' });
els.push({ type: 'text', x: X0 + 20, y: 165, size: 24, color: 'grey', text: 'relative scale (each line has its own units)' });
// throughput curve (green): rises then flattens
const thr = [[X0 + 20, 700], [500, 520], [800, 360], [1050, 300], [1350, 285], [1650, 280]];
for (let i = 0; i < thr.length - 1; i++) els.push({ type: 'line', x1: thr[i][0], y1: thr[i][1], x2: thr[i + 1][0], y2: thr[i + 1][1], color: 'green', stroke: 4 });
els.push({ type: 'text', x: 1400, y: 245, size: 30, color: 'green', font: 'hand', text: 'output tokens/s: flattens' });
// latency curve (pink): flat then explodes
const lat = [[X0 + 20, 690], [500, 680], [800, 650], [1050, 560], [1250, 380], [1420, 190]];
for (let i = 0; i < lat.length - 1; i++) els.push({ type: 'line', x1: lat[i][0], y1: lat[i][1], x2: lat[i + 1][0], y2: lat[i + 1][1], color: 'pink', stroke: 4 });
els.push({ type: 'text', x: 1160, y: 180, size: 30, color: 'pink', font: 'hand', text: 'TTFT p99: explodes' });
// knee
els.push({ type: 'circle', cx: 960, cy: 600, d: 120, color: 'yellow', stroke: 3 });
els.push({ type: 'text', x: 960, y: 690, align: 'center', size: 30, color: 'yellow', font: 'hand', text: 'the knee' });
// zones
els.push({ type: 'text', x: 220, y: 280, size: 28, color: 'blue', text: 'left of the knee:\nmore users ≈ free throughput,\nlatency barely moves' });
els.push({ type: 'text', x: 1180, y: 520, size: 28, color: 'orange', text: 'right of the knee:\nno more throughput,\nonly queueing' });
els.push({ type: 'line', x1: 60, y1: 840, x2: 1860, y2: 840, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 895, align: 'center', size: 30, color: 'white', text: 'Operate just left of the knee, at the highest concurrency that still meets the SLO (max goodput).' });
export default { height: 950, elements: els };
