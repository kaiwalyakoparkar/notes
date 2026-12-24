// Spare compute shrinks as batch grows: speculation helps at low batch, hurts at high batch
const els = [{ type: 'title', text: 'Speculation spends spare compute. Big batches have little.' }];
const panel = (x, title, used, note, c) => {
  els.push({ type: 'text', x, y: 160, text: title, color: c, font: 'hand', size: 34 });
  els.push({ type: 'box', x, y: 200, w: 760, h: 90, color: 'white', text: '', rounded: false });
  els.push({ type: 'box', x: x + 4, y: 204, w: 752 * used, h: 82, color: c, fill: 'hachure', hachureGap: 12, text: '', rounded: false });
  els.push({ type: 'text', x: x + 760 * used + 20 > x + 600 ? x + 20 : x + 760 * used + 20, y: 245, text: used < 0.5 ? 'idle tensor cores' : '', color: 'grey', size: 24 });
  els.push({ type: 'text', x, y: 330, text: note, color: 'white', size: 25 });
};
panel(70, 'Batch 1 (one Claude Code user)', 0.03, 'decode uses <1% of the FLOPs at batch 1 (0.3% on an\nH100); checking 5 tokens costs almost nothing extra', 'green');
panel(1090, 'Batch 64 (Black Friday rush)', 0.3, 'batch 64 already uses ~20-40% of compute; 5 positions\nper request (320 tokens) push it past 100%', 'orange');
els.push({ type: 'line', x1: 960, y1: 150, x2: 960, y2: 400, color: 'grey', dashed: true });
// axes
const ox = 200, oy = 850, W = 1400, H = 340;
els.push({ type: 'arrow', x1: ox, y1: oy, x2: ox + W + 60, y2: oy, color: 'white' });
els.push({ type: 'arrow', x1: ox, y1: oy, x2: ox, y2: oy - H - 60, color: 'white' });
els.push({ type: 'text', x: ox + W + 80, y: oy, text: 'batch size', color: 'white', font: 'hand', size: 28 });
els.push({ type: 'text', x: ox - 20, y: oy - H - 85, text: 'speedup vs no speculation', color: 'white', font: 'hand', size: 28 });
const y1 = oy - (1 / 3) * H; // speedup 1.0 line
els.push({ type: 'line', x1: ox, y1, x2: ox + W, y2: y1, color: 'grey', dashed: true });
els.push({ type: 'text', x: ox - 20, y: y1, text: '1.0x', color: 'grey', size: 24, align: 'right' });
els.push({ type: 'text', x: ox - 20, y: oy - H + 20, text: '~2-3x', color: 'green', size: 24, align: 'right' });
els.push({ type: 'arrow', x1: ox + 20, y1: oy - H + 20, x2: ox + W - 40, y2: oy - 60, via: [ox + 600, oy - H + 110], color: 'pink', label: 'typical curve (measure yours!)', lx: ox + 900, ly: oy - H + 90, size: 26 });
['1', '4', '16', '64', '256'].forEach((t, i) => els.push({ type: 'text', x: ox + 40 + i * 330, y: oy + 35, text: t, color: 'white', size: 24, align: 'center' }));
els.push({ type: 'text', x: ox + 1000, y: oy - 25, text: 'below 1.0x = slower', color: 'red', size: 24 });
els.push({ type: 'text', x: 70, y: 960, text: 'Use it for low-latency, low-batch traffic (coding agents, voice, code edits). Turn it off or lower k when the batch is full.', color: 'yellow', size: 27 });
export default { height: 1010, elements: els };
