// How to read a systems paper in 90 minutes.
const els = [{ type: 'title', text: 'Read a systems paper in 90 minutes' }];
const steps = [
  ['0-10 min', 'SURVEY', 'title, abstract, last\nintro paragraph,\nfigures, conclusion', 'Write: problem in 1 line,\nidea in 1 line', 'blue'],
  ['10-35 min', 'MOTIVATION', 'background + the\nmeasurement that\nshows the problem', 'Redo one number\nwith your own maths', 'orange'],
  ['35-60 min', 'DESIGN', 'main design figure,\nsection headings,\nthe key mechanism', 'Draw the idea\non one board', 'green'],
  ['60-80 min', 'EVALUATION', 'baselines, hardware,\nworkloads, metrics,\nthe headline plot', 'Find the weakest\nbaseline / missing workload', 'pink'],
  ['80-90 min', 'WRITE', '5-line summary,\n3 questions,\nlink to the code', 'Find the file in\nvLLM / SGLang', 'yellow'],
];
steps.forEach(([t, h, read, out, c], i) => {
  const x = 60 + i * 366;
  els.push({ type: 'text', x: x + 165, y: 150, text: t, color: c, size: 28, font: 'hand', align: 'center' });
  els.push({ type: 'box', x, y: 180, w: 330, h: 80, color: c, text: h, size: 28, bold: true });
  els.push({ type: 'box', x, y: 290, w: 330, h: 140, color: c, text: read, size: 22 });
  els.push({ type: 'box', x, y: 460, w: 330, h: 120, color: 'white', text: out, size: 22 });
  if (i < 4) els.push({ type: 'arrow', x1: x + 332, y1: 220, x2: x + 364, y2: 220, color: 'grey' });
});
els.push({ type: 'text', x: 60, y: 640, text: 'Skip on the first read: proofs, appendices, related work (come back if an interviewer asks "how is it different from X?").', color: 'grey', size: 25 });
els.push({ type: 'text', x: 60, y: 690, text: 'Every systems paper = a bottleneck measured on real hardware + one mechanism that removes it + a plot vs a baseline.', color: 'yellow', size: 26 });
export default { height: 740, elements: els };
