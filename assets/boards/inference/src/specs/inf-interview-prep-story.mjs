// Lesson 19 story: the interview loop, stage by stage, and which lessons prepare each stage.
const els = [
  { type: 'title', text: 'The interview loop: five rooms, five different tests' },
];
const st = [
  ['Recruiter call', 'role type, level,\nband, visa question\n(ask it HERE)', 'section: negotiation', 'blue'],
  ['Coding', 'async TTFT/ITL client,\ntoken-bucket limiter,\nLRU cache, scheduler sim', 'Lessons 1, 4, 11', 'green'],
  ['System design', 'serve 70B / voice /\nagent platform:\n7 steps, ends in $', 'section: 3 designs', 'yellow'],
  ['Deep dive', 'one project or paper,\n"why?" until you\nreach the hardware', 'Lessons 15-17', 'pink'],
  ['Hiring manager\n+ offer', 'your 3 stories with\nnumbers; negotiate\nthe level and the band', 'section: your stories', 'purple'],
];
st.forEach(([n, t, l, c], i) => {
  const x = 60 + i * 370;
  els.push({ type: 'box', x, y: 150, w: 330, h: 110, color: c, fill: 'solid', text: n, size: 27, bold: true });
  els.push({ type: 'box', x, y: 280, w: 330, h: 170, color: c, text: t, size: 23 });
  els.push({ type: 'text', x: x + 165, y: 490, text: l, color: c, size: 24, bold: true, align: 'center' });
  if (i < 4) els.push({ type: 'arrow', x1: x + 333, y1: 205, x2: x + 367, y2: 205, color: 'grey' });
});
els.push({ type: 'line', x1: 40, y1: 550, x2: 1880, y2: 550, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 600, text: 'One rule for every room:', color: 'white', size: 28, bold: true });
els.push({ type: 'box', x: 60, y: 640, w: 560, h: 110, color: 'orange', text: 'Say the number first\n(in the first 30 seconds)', size: 26 });
els.push({ type: 'box', x: 680, y: 640, w: 560, h: 110, color: 'orange', text: 'Name the bottleneck\nand the matching fix', size: 26 });
els.push({ type: 'box', x: 1300, y: 640, w: 560, h: 110, color: 'orange', text: 'Point to proof:\na repo, a chart, a post', size: 26 });
els.push({ type: 'text', x: 60, y: 820, text: 'Weak: "it depends" and stop.   Strong: "approx 209 tokens/s ceiling; I measured 150; the trace shows why".', color: 'yellow', size: 26 });
export default { height: 870, elements: els };
