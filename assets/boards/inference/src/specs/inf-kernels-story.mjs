// Lesson 10 story board: a profiler trace with gaps between tiny kernels, and slow long-prompt attention
const els = [{ type: 'title', text: 'The profiler trace: an idle GPU and a slow long prompt' }];
els.push({ type: 'text', x: 70, y: 150, text: 'Problem 1. Kettle\'s small router model (Qwen2.5-0.5B, H100, batch 1), decode step:', color: 'white', size: 28, bold: true });
els.push({ type: 'text', x: 70, y: 225, text: 'CPU\n(launches)', color: 'grey', size: 22 });
els.push({ type: 'text', x: 70, y: 320, text: 'GPU\n(kernels)', color: 'grey', size: 22 });
for (let i = 0; i < 14; i++) {
  const x = 260 + i * 112;
  els.push({ type: 'box', x, y: 200, w: 90, h: 50, color: 'orange', fill: 'solid', text: '', rounded: false });
  els.push({ type: 'box', x: x + 70, y: 295, w: 32, h: 50, color: 'blue', fill: 'solid', text: '', rounded: false });
}
els.push({ type: 'text', x: 260, y: 385, text: 'each launch ≈ 5-10 µs of CPU work; each tiny kernel finishes first, then the GPU waits (white gaps)', color: 'red', size: 24 });
els.push({ type: 'box', x: 1430, y: 420, w: 420, h: 80, color: 'red', text: 'GPU busy ≈ 40% of the time', size: 26 });
els.push({ type: 'text', x: 70, y: 460, text: 'The log shows --enforce-eager, left on from an old debug session.', color: 'grey', size: 24 });
els.push({ type: 'line', x1: 70, y1: 540, x2: 1850, y2: 540, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 590, text: 'Problem 2. Kettle Agent sends 100k+ tokens of repo context. Prefill attention is slow:', color: 'white', size: 28, bold: true });
els.push({ type: 'box', x: 70, y: 630, w: 300, h: 80, color: 'blue', fill: 'solid', text: 'Q, K, V', size: 26 });
els.push({ type: 'arrow', x1: 372, y1: 670, x2: 470, y2: 670, color: 'grey' });
els.push({ type: 'box', x: 472, y: 630, w: 900, h: 80, color: 'red', fill: 'solid', text: 'N × N score matrix: 32 × 131,072² × 2 bytes ≈ 1.1 TB per layer', size: 26 });
els.push({ type: 'text', x: 1400, y: 670, text: 'no GPU has that much\nmemory', color: 'red', size: 24 });
els.push({ type: 'line', x1: 70, y1: 760, x2: 1850, y2: 760, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 810, text: 'Three speed-ups below the engine (this lesson):', color: 'white', size: 28, bold: true });
[['CUDA graphs', 'record the launches once,\nreplay with one call', 'green'], ['torch.compile (fusion)', 'fewer, bigger kernels;\nfewer trips to HBM', 'purple'], ['FlashAttention', 'never write the N × N\nmatrix to HBM', 'teal']].forEach(([t, d, c], i) => {
  els.push({ type: 'box', x: 70 + i * 600, y: 850, w: 560, h: 150, color: c, fill: 'solid', text: t + '\n' + d, size: 26 });
});
export default { height: 1050, elements: els };
