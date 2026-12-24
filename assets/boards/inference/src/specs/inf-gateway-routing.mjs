// Three routing strategies: what each replica holds in its KV cache.
const tc = { A: 'pink', B: 'blue', C: 'green', D: 'orange', E: 'purple', F: 'teal' };
const panels = [
  { x: 30, name: 'Round-robin', color: 'white',
    reps: [['A','B','C','D'], ['A','E','F','B'], ['A','C','D','E']],
    res: 'cache hit 61%', resc: 'red',
    note: 'every tenant on every replica:\nthe cache cannot hold them all' },
  { x: 660, name: 'Least-loaded', color: 'blue',
    reps: [['A','D','B','F'], ['A','C','E','B'], ['A','F','C','D']],
    res: 'cache hit 61%', resc: 'red',
    note: 'fixes hot spots from long\nrequests, not the cache' },
  { x: 1290, name: 'Prefix-aware + load bound', color: 'pink',
    reps: [['A','B'], ['A','C'], ['D','E','F']],
    res: 'cache hit 88%', resc: 'green',
    note: 'same prefix -> same replica,\nunless it is 2x busier' },
];
const els = [{ type: 'title', text: 'Routing: where does the shared prefix live?' }];
for (const p of panels) {
  const cx = p.x + 300;
  els.push({ type: 'box', x: p.x, y: 140, w: 600, h: 720, color: p.color });
  els.push({ type: 'text', x: cx, y: 190, text: p.name, color: p.color, align: 'center', font: 'hand', size: 38 });
  els.push({ type: 'circle', cx, cy: 300, d: 120, text: 'router', color: 'yellow', size: 26, font: 'hand' });
  p.reps.forEach((tenants, i) => {
    const bx = p.x + 30 + i * 190;
    els.push({ type: 'arrow', x1: cx + (i - 1) * 40, y1: 362, x2: bx + 80, y2: 436, color: 'grey' });
    els.push({ type: 'box', x: bx, y: 440, w: 160, h: 190, color: 'purple' });
    els.push({ type: 'text', x: bx + 80, y: 475, text: `replica ${i + 1}`, color: 'purple', align: 'center', size: 24 });
    els.push({ type: 'text', x: bx + 80, y: 510, text: 'KV cache:', color: 'grey', align: 'center', size: 22 });
    tenants.forEach((t, j) => {
      els.push({ type: 'text', x: bx + 28 + (j % 2) * 60 + (tenants.length === 3 && j === 2 ? 30 : 0), y: 560 + Math.floor(j / 2) * 45, text: t, color: tc[t], size: 34, font: 'hand', bold: true });
    });
  });
  els.push({ type: 'text', x: cx, y: 680, text: p.res, color: p.resc, align: 'center', size: 32, bold: true });
  els.push({ type: 'text', x: cx, y: 725, text: 'load even', color: 'green', align: 'center', size: 32, bold: true });
  els.push({ type: 'text', x: cx, y: 800, text: p.note, color: 'white', align: 'center', size: 24 });
}
els.push({ type: 'text', x: 40, y: 920, text: 'Letters = tenants (each has its own 3,000-token system prompt). A is the biggest tenant, so it needs more than one replica.', color: 'white', size: 26 });
els.push({ type: 'text', x: 40, y: 965, text: 'Numbers from route_sim.py. A pure prefix hash reaches 97% hits, but one replica then does 1.86x the average work.', color: 'yellow', size: 26 });
export default { height: 1010, elements: els };
