// Eval gate: tune on dev, decide on holdout.
const els = [{ type: 'title', text: 'The eval gate: tune on dev, decide on holdout' }];
els.push({ type: 'box', x: 40, y: 260, w: 330, h: 200, color: 'white', text: 'A change\n\nnew routing rule\nnew local model\nnew quantization', size: 26 });
els.push({ type: 'box', x: 480, y: 260, w: 330, h: 200, color: 'blue', text: 'Dev set (70%)\n\nscore.py in rounds\ntune thresholds', size: 26 });
els.push({ type: 'arrow', x1: 374, y1: 360, x2: 476, y2: 360, color: 'white' });
els.push({ type: 'arrow', x1: 645, y1: 464, x2: 205, y2: 464, via: [425, 560], color: 'blue', dashed: true, label: 'try again', lx: 425, ly: 590, size: 26 });
els.push({ type: 'box', x: 920, y: 260, w: 330, h: 200, color: 'purple', text: 'Holdout (30%)\n\nrun once per\ncandidate', size: 26 });
els.push({ type: 'arrow', x1: 814, y1: 360, x2: 916, y2: 360, color: 'blue', label: 'ready', size: 24 });
els.push({ type: 'box', x: 1360, y: 170, w: 520, h: 380, color: 'yellow' });
els.push({ type: 'text', x: 1620, y: 215, text: 'gate.py checks', color: 'yellow', size: 32, font: 'hand', align: 'center' });
['pass rate drop <= 2 points', 'escalation share <= 40%', 'cost per answered <= +10%', 'p95 latency <= 8 s'].forEach((t, i) =>
  els.push({ type: 'text', x: 1400, y: 290 + i * 60, text: '[ ] ' + t, color: 'white', size: 27 }));
els.push({ type: 'arrow', x1: 1254, y1: 360, x2: 1356, y2: 360, color: 'purple' });
els.push({ type: 'box', x: 1360, y: 640, w: 240, h: 120, color: 'green', text: 'all pass:\nship', size: 28 });
els.push({ type: 'box', x: 1640, y: 640, w: 240, h: 120, color: 'red', text: 'any fail:\nblock the PR', size: 28 });
els.push({ type: 'arrow', x1: 1480, y1: 554, x2: 1480, y2: 636, color: 'green' });
els.push({ type: 'arrow', x1: 1760, y1: 554, x2: 1760, y2: 636, color: 'red' });
els.push({ type: 'text', x: 1480, y: 800, text: 'candidate becomes\nthe new baseline', color: 'green', size: 22, align: 'center' });
els.push({ type: 'text', x: 40, y: 700, text: 'Same idea as rinne: rounds on a dev set, a holdout kept aside.', color: 'white', size: 28 });
els.push({ type: 'text', x: 40, y: 750, text: 'Look at the holdout while you tune, and you tune to it.', color: 'grey', size: 26 });
els.push({ type: 'text', x: 40, y: 800, text: 'Refresh the holdout every few months.', color: 'grey', size: 26 });
els.push({ type: 'text', x: 40, y: 880, text: 'Cost per answered request = total cost / correct answers: cheap but wrong is not cheap.', color: 'yellow', size: 28 });
export default { height: 940, elements: els };
