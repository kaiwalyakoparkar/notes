// Gateway request path: cheap checks first, GPU work last.
const Y = 300, H = 150;
const steps = [
  { x: 30,   w: 160, t: 'Client\nrequest', c: 'white' },
  { x: 235,  w: 180, t: 'Auth\ntenant + tier', c: 'blue' },
  { x: 460,  w: 210, t: 'Token limit\n+ $ budget', c: 'blue' },
  { x: 715,  w: 180, t: 'Exact /\nsemantic\ncache', c: 'green' },
  { x: 940,  w: 200, t: 'Admission\ncontrol', c: 'orange' },
  { x: 1185, w: 180, t: 'Priority\nclasses', c: 'orange' },
  { x: 1410, w: 190, t: 'Router\nprefix +\nload', c: 'pink' },
];
const els = [{ type: 'title', text: 'The inference gateway: the path of one request' }];
steps.forEach((s, i) => {
  els.push({ type: 'box', x: s.x, y: Y, w: s.w, h: H, text: s.t, color: s.c, size: 28 });
  if (i > 0) {
    const p = steps[i - 1];
    els.push({ type: 'arrow', x1: p.x + p.w + 4, y1: Y + H / 2, x2: s.x - 4, y2: Y + H / 2, color: 'grey' });
  }
});
// replicas
[190, 330, 470].forEach((y, i) => {
  els.push({ type: 'box', x: 1680, y, w: 210, h: 110, text: `GPU replica ${i + 1}\nKV cache`, color: 'purple', size: 26 });
  els.push({ type: 'arrow', x1: 1604, y1: Y + H / 2, x2: 1676, y2: y + 55, color: 'pink' });
});
// rejections / exits downwards
const exits = [
  { i: 1, t: '401', c: 'red' },
  { i: 2, t: '429 +\nRetry-After', c: 'red' },
  { i: 3, t: 'hit: answer\nno GPU', c: 'green' },
  { i: 4, t: '503 +\nRetry-After', c: 'red' },
  { i: 5, t: 'batch\nwaits', c: 'orange' },
];
exits.forEach(({ i, t, c }) => {
  const s = steps[i]; const cx = s.x + s.w / 2;
  els.push({ type: 'arrow', x1: cx, y1: Y + H + 6, x2: cx, y2: 560, color: c, dashed: true });
  els.push({ type: 'text', x: cx, y: 615, text: t, color: c, align: 'center', size: 26, font: 'hand' });
});
// autoscaler loop
els.push({ type: 'box', x: 1420, y: 720, w: 470, h: 120, text: 'Autoscaler (KEDA / HPA)\nreads queue depth + KV use', color: 'teal', size: 28 });
els.push({ type: 'arrow', x1: 1840, y1: 584, x2: 1840, y2: 714, color: 'teal', dashed: true, label: 'metrics', lx: 1760, ly: 650 });
els.push({ type: 'arrow', x1: 1480, y1: 714, x2: 1660, y2: 540, via: [1520, 600], color: 'teal', label: 'adds replicas', lx: 1320, ly: 700 });
// fallback note
els.push({ type: 'text', x: 1410, y: 160, text: 'fails before 1st token?\nfallback / cloud (424)', color: 'pink', size: 26, font: 'hand' });
// footer
els.push({ type: 'text', x: 40, y: 760, text: 'Cheap checks first. GPU work last.', color: 'yellow', size: 34, bold: true });
els.push({ type: 'text', x: 40, y: 830, text: 'Kitchen version: the host checks the booking, the budget and the waiting list', color: 'white', size: 28 });
els.push({ type: 'text', x: 40, y: 875, text: 'before an order reaches a chef. A full kitchen says "come back in 5 minutes" at the door.', color: 'white', size: 28 });
export default { height: 960, elements: els };
