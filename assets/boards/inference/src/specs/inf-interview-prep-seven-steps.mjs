// The seven-step system-design method.
const els = [{ type: 'title', text: 'Seven steps for every system-design interview' }];
const s = [
  ['1. Clarify', 'users, traffic shape,\nprompt/output lengths,\nSLOs, budget, regions', 'blue'],
  ['2. Estimate', 'tokens/s in and out,\nlive sequences\n(Little\'s law)', 'teal'],
  ['3. Choose', 'model + precision,\nengine, GPU type,\nparallelism, replica', 'green'],
  ['4. Draw', 'gateway -> router\n-> replicas (+ pools,\ncaches, fallbacks)', 'yellow'],
  ['5. SLO path', 'walk one request\nthrough the TTFT\nand TPOT budgets', 'orange'],
  ['6. Operate', 'autoscaling, failures,\nrollouts,\nobservability', 'purple'],
  ['7. Cost', '$/h, $/month,\n$ per 1M tokens;\nname the biggest lever', 'red'],
];
s.forEach(([h, t, c], i) => {
  const row = i < 4 ? 0 : 1, col = i < 4 ? i : i - 4;
  const x = (row ? 290 : 60) + col * 460, y = 150 + row * 340;
  els.push({ type: 'box', x, y, w: 400, h: 80, color: c, fill: 'solid', text: h, size: 28, bold: true });
  els.push({ type: 'box', x, y: y + 95, w: 400, h: 160, color: c, text: t, size: 24 });
  if (col < (row ? 2 : 3)) els.push({ type: 'arrow', x1: x + 403, y1: y + 40, x2: x + 457, y2: y + 40, color: 'grey' });
});
els.push({ type: 'arrow', x1: 1640, y1: 410, x2: 490, y2: 485, via: [1100, 470], color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 870, text: 'Interviewers grade the process as much as the answer. Say your assumptions out loud, then do the arithmetic.', color: 'white', size: 26 });
export default { height: 920, elements: els };
