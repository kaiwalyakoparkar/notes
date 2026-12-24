// Hand-drawn roofline for H100: slope = bandwidth, roof = peak compute, ridge ~295 FLOP/byte.
const els = [{ type: 'title', text: 'The roofline: which wall do you hit first?' }];
const X0 = 180, Y0 = 820, X1 = 1500, YT = 220; // axes
els.push({ type: 'arrow', x1: X0, y1: Y0, x2: X1 + 120, y2: Y0, color: 'grey' });
els.push({ type: 'arrow', x1: X0, y1: Y0, x2: X0, y2: YT - 60, color: 'grey' });
els.push({ type: 'text', x: X1 + 120, y: Y0 + 85, align: 'right', size: 26, color: 'grey', text: 'arithmetic intensity (FLOP per byte from HBM), log scale' });
els.push({ type: 'text', x: X0 - 20, y: YT - 90, size: 26, color: 'grey', text: 'TFLOP/s you can reach (log)' });
const ridgeX = 950;
els.push({ type: 'line', x1: X0, y1: Y0 - 20, x2: ridgeX, y2: YT + 40, color: 'blue', stroke: 4 });
els.push({ type: 'line', x1: ridgeX, y1: YT + 40, x2: X1 + 60, y2: YT + 40, color: 'pink', stroke: 4 });
els.push({ type: 'text', x: 240, y: 260, size: 30, color: 'blue', font: 'hand', text: 'memory-bound:\nspeed = 3.35 TB/s × intensity' });
els.push({ type: 'text', x: 1130, y: 190, size: 30, color: 'pink', font: 'hand', text: 'compute-bound: 989 TFLOP/s roof' });
els.push({ type: 'line', x1: ridgeX, y1: YT + 40, x2: ridgeX, y2: Y0, color: 'yellow', dashed: true });
els.push({ type: 'text', x: ridgeX, y: Y0 + 45, align: 'center', size: 28, color: 'yellow', text: 'ridge ≈ 295' });
const pts = [
  { x: 230, y: 765, c: 'green', t: 'decode, batch 1\nintensity ≈ 1 → 0.3% of peak', tx: 280, ty: 785 },
  { x: 735, y: 411, c: 'orange', t: 'decode, batch 64\n≈ 22% of peak', tx: 500, ty: 340 },
  { x: 1300, y: YT + 40, c: 'purple', t: 'prefill, 2048 tokens\n≈ 1024 → at the roof', tx: 1250, ty: 340 },
];
for (const p of pts) {
  els.push({ type: 'circle', cx: p.x, cy: p.y, d: 36, color: p.c, fill: 'solid' });
  els.push({ type: 'text', x: p.tx, y: p.ty, size: 26, color: p.c, text: p.t });
}
els.push({ type: 'text', x: 960, y: 950, align: 'center', size: 30, color: 'white', text: 'Batching moves decode to the right. Faster HBM lifts the slope. More FLOPS only lifts the roof.' });
export default { height: 1000, elements: els };
