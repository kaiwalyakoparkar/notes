// Speculative decoding: draft proposes, target verifies in one pass.
const els = [{ type: 'title', text: 'Speculative decoding: guess cheap, check in one pass' }];
els.push({ type: 'text', x: 60, y: 160, text: 'Small draft model proposes gamma = 4 tokens (4 cheap steps):', color: 'blue', size: 28, bold: true });
const toks = ['The', 'cat', 'sat', 'on', 'a'];
['cat', 'sat', 'on', 'a'].forEach((t, i) => els.push({ type: 'box', x: 260 + i * 200, y: 200, w: 170, h: 80, color: 'blue', text: t, size: 30, font: 'hand' }));
els.push({ type: 'box', x: 60, y: 200, w: 170, h: 80, color: 'white', text: 'The', size: 30, font: 'hand' });
els.push({ type: 'text', x: 60, y: 350, text: 'Big target model scores all 4 positions in ONE forward pass (like a short prefill):', color: 'yellow', size: 28, bold: true });
const verdict = [['cat', 'green', 'accept'], ['sat', 'green', 'accept'], ['on', 'green', 'accept'], ['a', 'red', 'reject']];
verdict.forEach(([t, c, v], i) => {
  els.push({ type: 'box', x: 260 + i * 200, y: 390, w: 170, h: 80, color: c, text: t, size: 30, font: 'hand' });
  els.push({ type: 'text', x: 345 + i * 200, y: 500, text: v, color: c, size: 24, align: 'center' });
});
els.push({ type: 'box', x: 1060, y: 390, w: 170, h: 80, color: 'orange', text: 'the', size: 30, font: 'hand' });
els.push({ type: 'text', x: 1145, y: 500, text: 'target samples', color: 'orange', size: 24, align: 'center' });
els.push({ type: 'text', x: 1300, y: 420, text: '= 4 tokens from\n1 target pass', color: 'white', size: 30 });
els.push({ type: 'text', x: 60, y: 580, text: 'Accept draft token x with probability min(1, p(x) / q(x)); on reject, sample from norm(max(0, p - q)).', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 625, text: 'Result: the output distribution is EXACTLY the target model\'s. Faster, not different.', color: 'green', size: 27 });
els.push({ type: 'line', x1: 60, y1: 670, x2: 1860, y2: 670, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 715, text: 'Leviathan et al. (ICML 2023): 2x-3x on T5-XXL, identical outputs.  Chen et al. (2023): 2-2.5x on Chinchilla 70B.', color: 'yellow', size: 27 });
export default { height: 760, elements: els };
