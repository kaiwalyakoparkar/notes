// Lesson 5: where the GPU memory goes on an L4 (Qwen2.5-7B, BF16), and what the utilization knob moves
const els = [{ type: 'title', text: 'The pantry plan: who gets the GPU memory (L4, Qwen2.5-7B)' }];
const X0 = 160, PX = 1200 / 22.5;   // px per GiB
const bar = (y, parts) => { let x = X0; parts.forEach(([gib, color, text, extra]) => { const w = Math.round(gib * PX); els.push({ type: 'box', x, y, w, h: 110, color, rounded: false, text, size: 24, ...extra }); x += w; }); };
els.push({ type: 'text', x: X0, y: 150, text: 'About 22.5 GiB usable. --gpu-memory-utilization 0.90 gives vLLM 20.2 GiB.', color: 'white', size: 28 });
bar(190, [[14.2, 'purple', 'weights (the recipe book)\n7.62e9 params x 2 bytes = 14.2 GiB', { fill: 'solid' }],
          [1.5, 'orange', 'activ.\n~1.5', { fill: 'solid' }],
          [4.55, 'green', 'KV cache\n4.55 GiB', { fill: 'solid' }],
          [2.25, 'grey', 'left out\n10%', { dashed: true }]]);
els.push({ type: 'text', x: X0, y: 350, text: 'KV cache = 20.2 - 14.2 - 1.5 ≈ 4.5 GiB  ->  4.5 GiB / 56 KiB per token ≈ 85,000 tokens  ->  85,000 / 8,192 ≈ 10.4 full-length requests', color: 'green', size: 26 });
els.push({ type: 'line', x1: 40, y1: 410, x2: 1880, y2: 410, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 460, text: 'Turn the knob: weights stay fixed, so every GiB you take away comes out of the notebooks', color: 'blue', size: 32 });
const rows = [['0.90', 4.55, 'KV 4.55 GiB ≈ 85,000 tokens, ~10x concurrency', 'green'], ['0.80', 2.3, 'KV 2.3 GiB ≈ 43,000 tokens, ~5.3x concurrency', 'orange'], ['0.70', 0.06, 'KV 0.06 GiB ≈ 1,000 tokens', 'red']];
rows.forEach(([u, kv, note, c], i) => {
  const y = 520 + i * 125;
  els.push({ type: 'text', x: 60, y: y + 40, text: u, color: 'grey', size: 30, bold: true });
  els.push({ type: 'box', x: X0, y, w: Math.round(14.2 * PX), h: 80, color: 'purple', fill: 'solid', rounded: false, text: 'weights 14.2', size: 22 });
  els.push({ type: 'box', x: X0 + Math.round(14.2 * PX), y, w: Math.round(1.5 * PX), h: 80, color: 'orange', fill: 'solid', rounded: false, text: '1.5', size: 20 });
  const kw = Math.max(6, Math.round(kv * PX));
  els.push({ type: 'box', x: X0 + Math.round(15.7 * PX), y, w: kw, h: 80, color: c === 'red' ? 'red' : 'green', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: X0 + Math.round(15.7 * PX) + kw + 20, y: y + 40, text: note, color: c, size: 22 });
});
els.push({ type: 'text', x: 60, y: 900, text: 'At 0.70 only ≈ 1,000 tokens of KV cache remain. One 8,192-token request does not fit, so the server refuses to start.', color: 'red', size: 26 });
els.push({ type: 'text', x: 60, y: 960, text: '10% of a 24 GB GPU (about 2.25 GiB) is half of the KV cache here. Small GPUs are very sensitive to this knob.', color: 'white', size: 26 });
export default { height: 1020, elements: els };
