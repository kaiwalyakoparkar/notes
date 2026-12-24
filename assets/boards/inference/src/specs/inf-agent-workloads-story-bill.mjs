// Lesson 7 story: the Kettle Agent bill. Most input tokens repeat the previous turn.
const els = [{ type: 'title', text: 'The Kettle Agent bill: most money pays for re-reading the same words' }];
els.push({ type: 'text', x: 60, y: 150, text: 'One 10-turn session (7,000-token prefix, +810 tokens per turn). Bars to scale.', color: 'white', size: 28 });
const X0 = 330, W = 1500, T = 107050, px = n => Math.round(W * n / T);
els.push({ type: 'text', x: 60, y: 240, text: 'tokens the\nmodel READS', color: 'grey', size: 26 });
els.push({ type: 'box', x: X0, y: 200, w: px(92700), h: 90, color: 'red', fill: 'solid', rounded: false, text: '92,700 tokens already in the previous turn (87%): read again and again', size: 26 });
els.push({ type: 'box', x: X0 + px(92700), y: 200, w: px(14350), h: 90, color: 'green', fill: 'solid', rounded: false, text: 'new\n14,350', size: 22 });
els.push({ type: 'text', x: X0 + W + 10, y: 245, text: '107,050', color: 'white', size: 24, bold: true });
els.push({ type: 'text', x: 60, y: 360, text: 'tokens the\nmodel WRITES', color: 'grey', size: 26 });
els.push({ type: 'box', x: X0, y: 330, w: Math.max(8, px(1500)), h: 60, color: 'blue', fill: 'solid', rounded: false });
els.push({ type: 'text', x: X0 + px(1500) + 20, y: 360, text: '1,500 tokens out (ratio ~71:1)', color: 'blue', size: 26 });
els.push({ type: 'line', x1: 40, y1: 450, x2: 1880, y2: 450, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 500, text: 'Every turn starts with the same pages, then adds a little', color: 'blue', size: 32 });
const P = 7000, S = 0.085;
[1, 4, 7, 10].forEach((t, i) => {
  const y = 550 + i * 85, hist = (t - 1) * 810;
  els.push({ type: 'text', x: 60, y: y + 30, text: `turn ${t}`, color: 'grey', size: 26 });
  els.push({ type: 'box', x: X0, y, w: Math.round(P * S), h: 60, color: 'purple', fill: 'solid', rounded: false, text: 'system + tools: same 7,000 every turn', size: 20 });
  if (hist) els.push({ type: 'box', x: X0 + Math.round(P * S), y, w: Math.round(hist * S), h: 60, color: 'teal', fill: 'solid', rounded: false, text: hist >= 2000 ? `history ${hist.toLocaleString('en-US')}` : '', size: 20 });
  els.push({ type: 'box', x: X0 + Math.round((P + hist) * S), y, w: 12, h: 60, color: 'orange', fill: 'solid', rounded: false });
  els.push({ type: 'text', x: X0 + Math.round((P + hist) * S) + 30, y: y + 30, text: `${(7060 + hist).toLocaleString('en-US')} tokens sent`, color: 'white', size: 22 });
});
els.push({ type: 'text', x: 60, y: 920, text: 'Without a prefix cache the GPU does prefill on all 107,050 tokens. With one, only on ~14,350 (7.5x less).', color: 'green', size: 27 });
els.push({ type: 'text', x: 60, y: 970, text: 'Kitchen: before every new line, the cook re-reads the whole notebook from page 1. A cache lets the cook start where they stopped.', color: 'grey', size: 25 });
export default { height: 1030, elements: els };
