// Lesson 14: the failure drill (counts from the drill.py test run in the lesson).
const els = [{ type: 'title', text: 'The failure drill: the local engine dies, nobody sees an error' }];
const data = [['0s', 34, 0], ['5s', 44, 0], ['10s', 11, 12], ['15s', 0, 18], ['20s', 0, 19], ['...', null, null], ['45s', 0, 19]];
const base = 700, S = 9; // px per request
data.forEach(([t, local, cloud], i) => {
  const x = 200 + i * 220;
  if (local !== null) els.push({ type: 'text', x: x + 70, y: base + 35, text: 't=' + t, size: 25, align: 'center' });
  if (local === null) { els.push({ type: 'text', x: x + 70, y: base - 80, text: '...', size: 40, align: 'center', color: 'grey' }); return; }
  let y = base;
  if (local) { els.push({ type: 'box', x, y: y - local * S, w: 140, h: local * S, text: 'local ' + local, color: 'green', fill: 'solid', size: 23, rounded: false }); y -= local * S; }
  if (cloud) els.push({ type: 'box', x, y: y - cloud * S, w: 140, h: cloud * S, text: 'cloud ' + cloud, color: 'red', fill: 'solid', size: 23, rounded: false });
});
els.push({ type: 'line', x1: 160, y1: base, x2: 1760, y2: base, color: 'grey' });
els.push({ type: 'text', x: 60, y: 160, text: 'requests per 5-second window', size: 24, color: 'grey' });
els.push({ type: 'arrow', x1: 760, y1: 210, x2: 700, y2: 480, color: 'red', label: 'Ctrl-C: the local engine dies (t approx 12 s)', lx: 900, ly: 195 });
els.push({ type: 'text', x: 1100, y: 330, text: 'error column: none.\nThe circuit breaker skips the dead engine\nfor 30 s, so requests go straight to the cloud.', size: 25 });
els.push({ type: 'text', x: 60, y: 820, text: 'Restart the engine: within approx 30 s, traffic returns to local. The cloud here is a slower stand-in model, so counts per window drop;', size: 24 });
els.push({ type: 'text', x: 60, y: 860, text: 'with a real cloud API, the change shows in cost, not in speed.', size: 24 });
export default { height: 910, elements: els };
