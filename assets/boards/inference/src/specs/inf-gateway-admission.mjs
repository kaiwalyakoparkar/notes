// Lesson 11: queue forever vs admission control (numbers from admission_sim.py).
const els = [{ type: 'title', text: 'A host at the door: queue forever vs admission control' }];
els.push({ type: 'text', x: 960, y: 140, text: 'Same GPUs, both 100% busy: the fleet starts 50 requests/s, approx 60 requests/s arrive for 10 minutes.', size: 26, align: 'center', color: 'grey' });
const panel = (x, title, c) => {
  els.push({ type: 'box', x, y: 180, w: 860, h: 620, color: c });
  els.push({ type: 'text', x: x + 30, y: 225, text: title, size: 32, bold: true, color: c });
};
// Left: queue forever
panel(60, 'Queue forever', 'red');
for (let i = 0; i < 9; i++) els.push({ type: 'circle', cx: 120 + i * 62, cy: 320, d: 48, color: 'blue', fill: 'solid' });
els.push({ type: 'text', x: 680, y: 320, text: '... 600 wait', size: 26, color: 'red' });
els.push({ type: 'box', x: 690, y: 400, w: 200, h: 110, text: 'kitchen\n100% busy', color: 'yellow', fill: 'solid', size: 26 });
els.push({ type: 'arrow', x1: 560, y1: 350, x2: 690, y2: 440, color: 'grey' });
els.push({ type: 'text', x: 90, y: 440, text: 'wait 12 s before cooking starts', size: 26 });
els.push({ type: 'text', x: 90, y: 490, text: 'guests leave after 10 s and come back', size: 26 });
els.push({ type: 'arrow', x1: 760, y1: 398, x2: 690, y2: 345, dashed: true, color: 'red' });
els.push({ type: 'text', x: 780, y: 375, text: 'retries', size: 24, color: 'red' });
els.push({ type: 'text', x: 90, y: 680, text: 'goodput: 1.0 request/s', size: 34, bold: true, color: 'red' });
els.push({ type: 'text', x: 90, y: 740, text: '29,422 served late · 122,675 gave up', size: 25, color: 'grey' });
// Right: admission control
panel(1000, 'Admission control', 'green');
for (let i = 0; i < 3; i++) els.push({ type: 'circle', cx: 1060 + i * 62, cy: 320, d: 48, color: 'blue', fill: 'solid' });
els.push({ type: 'box', x: 1300, y: 250, w: 280, h: 70, text: '"Busy. Retry in 5 s."', color: 'orange', fill: 'solid', size: 24 });
els.push({ type: 'box', x: 1630, y: 400, w: 200, h: 110, text: 'kitchen\n100% busy', color: 'yellow', fill: 'solid', size: 26 });
els.push({ type: 'arrow', x1: 1215, y1: 330, x2: 1630, y2: 440, color: 'green' });
els.push({ type: 'text', x: 1030, y: 440, text: 'wait estimate > 1.5 s: refuse now', size: 26 });
els.push({ type: 'text', x: 1030, y: 490, text: 'every served guest meets the SLO', size: 26 });
els.push({ type: 'text', x: 1030, y: 680, text: 'goodput: 50.0 requests/s', size: 34, bold: true, color: 'green' });
els.push({ type: 'text', x: 1030, y: 740, text: '0 served late · 8,399 refused fast · 0 gave up', size: 25, color: 'grey' });
els.push({ type: 'text', x: 960, y: 860, text: 'Throughput is the same. Goodput is 50x different. A fast "no" for a few beats a slow failure for everybody.', size: 27, align: 'center' });
export default { height: 920, elements: els };
