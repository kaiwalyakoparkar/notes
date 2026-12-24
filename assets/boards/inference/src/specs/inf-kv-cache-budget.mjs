// Where 80 GB goes: weights, overhead, KV pool, and how many users fit.
const els = [{ type: 'title', text: 'One H100 (80 GB) serving Llama-3.1-8B' }];
const X = 120, Y = 220, H = 120, S = 21; // 21 px per GB
const parts = [
  { gb: 16, c: 'pink', t: 'weights\n16 GB' },
  { gb: 3, c: 'orange', t: '' },
  { gb: 53, c: 'teal', t: 'KV cache pool  ≈ 53 GB' },
  { gb: 8, c: 'grey', t: 'spare\n8 GB' },
];
let x = X;
for (const p of parts) {
  els.push({ type: 'box', x, y: Y, w: p.gb * S, h: H, color: p.c, rounded: false, text: p.t, textColor: p.c, size: 28 });
  x += p.gb * S;
}
els.push({ type: 'text', x: X + 16 * S + 32, y: Y - 30, align: 'center', size: 22, color: 'orange', text: 'activations, CUDA graphs ~3 GB' });
els.push({ type: 'arrow', x1: X + 16 * S + 32, y1: Y - 14, x2: X + 16 * S + 32, y2: Y + 10, color: 'orange' });
els.push({ type: 'text', x: X + 72 * S, y: Y + H + 40, align: 'center', size: 22, color: 'grey', text: '--gpu-memory-utilization 0.9 stops here (72 GB)' });
els.push({ type: 'line', x1: X + 72 * S, y1: Y - 10, x2: X + 72 * S, y2: Y + H + 20, color: 'white', dashed: true });
els.push({ type: 'text', x: 960, y: 470, align: 'center', size: 32, color: 'teal', text: '53 GB ÷ 128 KiB per token  ≈  404,000 tokens of KV cache in total' });
els.push({ type: 'line', x1: 60, y1: 530, x2: 1860, y2: 530, color: 'grey', dashed: true });
const rows = [
  { ctx: 'every user at 4k context', bf: '98 users', fp: '197 users' },
  { ctx: 'every user at 32k context', bf: '12 users', fp: '24 users' },
  { ctx: 'every user at 128k context', bf: '3 users', fp: '6 users' },
];
els.push({ type: 'text', x: 1180, y: 585, align: 'center', size: 30, color: 'white', font: 'hand', text: 'BF16 KV' });
els.push({ type: 'text', x: 1580, y: 585, align: 'center', size: 30, color: 'green', font: 'hand', text: 'FP8 KV' });
rows.forEach((r, i) => {
  const y = 650 + i * 80;
  els.push({ type: 'text', x: 120, y, size: 30, color: 'white', text: r.ctx });
  els.push({ type: 'text', x: 1180, y, align: 'center', size: 32, color: 'white', bold: true, text: r.bf });
  els.push({ type: 'text', x: 1580, y, align: 'center', size: 32, color: 'green', bold: true, text: r.fp });
});
els.push({ type: 'text', x: 960, y: 900, align: 'center', size: 30, color: 'yellow', font: 'hand', text: 'The weights fit easily. The notebooks decide how many guests you can seat.' });
export default { height: 960, elements: els };
