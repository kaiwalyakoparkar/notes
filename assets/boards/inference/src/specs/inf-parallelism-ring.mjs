// Lesson 13: ring all-reduce as a group project.
const els = [{ type: 'title', text: 'All-reduce on a ring: everyone ends with the same total' }];
// Ring of 4 GPUs
const C = [[480, 300], [760, 520], [480, 740], [200, 520]];
const vals = ['1', '2', '3', '4'];
C.forEach(([x, y], i) => {
  els.push({ type: 'circle', cx: x, cy: y, d: 150, text: 'GPU ' + i + '\nhas ' + vals[i], color: 'teal', fill: 'solid', size: 26 });
});
// arrows clockwise
els.push({ type: 'arrow', x1: 560, y1: 360, x2: 690, y2: 450, color: 'teal' });
els.push({ type: 'arrow', x1: 690, y1: 590, x2: 560, y2: 680, color: 'teal' });
els.push({ type: 'arrow', x1: 400, y1: 680, x2: 270, y2: 590, color: 'teal' });
els.push({ type: 'arrow', x1: 270, y1: 450, x2: 400, y2: 360, color: 'teal' });
els.push({ type: 'text', x: 480, y: 520, text: 'after:\nevery GPU\nhas 10', size: 26, align: 'center', bold: true, color: 'green' });
// Right: explanation
els.push({ type: 'text', x: 960, y: 200, text: 'Group project picture', size: 30, bold: true, color: 'blue' });
els.push({ type: 'text', x: 960, y: 270, text: 'Each student counted one quarter of the survey forms.\nEveryone needs the total: 1 + 2 + 3 + 4 = 10.', size: 25 });
els.push({ type: 'text', x: 960, y: 380, text: 'How the ring does it', size: 30, bold: true, color: 'blue' });
els.push({ type: 'box', x: 960, y: 420, w: 880, h: 80, text: 'Steps 1 to n-1 (reduce-scatter): pass a slice, add, pass on', color: 'teal', fill: 'solid', size: 24 });
els.push({ type: 'box', x: 960, y: 520, w: 880, h: 80, text: 'Steps n to 2(n-1) (all-gather): pass the finished slices around', color: 'green', fill: 'solid', size: 24 });
els.push({ type: 'text', x: 960, y: 650, text: 'Data sent per GPU = 2 x (n-1)/n x size: almost the same for 2 or 8 GPUs.', size: 25 });
els.push({ type: 'text', x: 960, y: 700, text: 'But every step has a fixed delay. Decode messages are small,\nso the delay, not the bandwidth, often sets the time.', size: 25, color: 'red' });
els.push({ type: 'text', x: 960, y: 810, text: 'Tensor parallel does 2 all-reduces per layer:\n160 per decode step for an 80-layer 70B model.', size: 25, bold: true });
export default { height: 900, elements: els };
