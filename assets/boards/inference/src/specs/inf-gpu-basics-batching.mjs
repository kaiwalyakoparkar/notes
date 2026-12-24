// One read of the weights serves every token in the batch: intensity grows with batch size.
const els = [{ type: 'title', text: 'One trip to the pantry, many plates' }];
els.push({ type: 'box', x: 80, y: 220, w: 360, h: 200, color: 'blue', text: 'weights in HBM\n16 GB (Llama-3.1-8B)', textColor: 'blue', size: 30 });
els.push({ type: 'box', x: 760, y: 220, w: 360, h: 200, color: 'green', text: 'tensor cores\n(the chefs)', textColor: 'green', size: 30 });
els.push({ type: 'arrow', x1: 445, y1: 320, x2: 750, y2: 320, color: 'pink', label: 'read once per step' });
const ys = [180, 260, 340, 420];
const names = ['user A', 'user B', 'user C', '... user 64'];
ys.forEach((y, i) => {
  els.push({ type: 'arrow', x1: 1125, y1: 320, x2: 1400, y2: y + 20, color: 'yellow' });
  els.push({ type: 'box', x: 1410, y, w: 300, h: 60, color: 'yellow', text: names[i] + ': +1 token', textColor: 'yellow', size: 26 });
});
els.push({ type: 'line', x1: 60, y1: 540, x2: 1860, y2: 540, color: 'grey', dashed: true });
const rows = [
  ['batch', 'bytes read per step', 'FLOPs per step', 'intensity', 'step time (H100)'],
  ['1', '16 GB', '16 GFLOP', '≈ 1', '≈ 4.8 ms'],
  ['64', '16 GB', '1 TFLOP', '≈ 64', '≈ 4.8 ms (still memory)'],
  ['300', '16 GB', '4.8 TFLOP', '≈ 300', '≈ ridge: memory = compute'],
];
const cx = [140, 420, 820, 1150, 1450];
rows.forEach((r, i) => r.forEach((t, j) => els.push({ type: 'text', x: cx[j], y: 600 + i * 70, size: i === 0 ? 26 : 30, color: i === 0 ? 'grey' : j === 3 ? 'orange' : 'white', text: t })));
els.push({ type: 'text', x: 960, y: 910, align: 'center', size: 28, color: 'grey', text: 'Weights only; the KV cache is per user, so it is not shared and adds bytes as the batch grows.' });
export default { height: 960, elements: els };
