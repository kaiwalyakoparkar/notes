// Lesson 14 story board: from Kettle to your own project, local0 v2.
const els = [{ type: 'title', text: 'Your project: a small kitchen at home, a caterer on call' }];
els.push({ type: 'box', x: 60, y: 300, w: 230, h: 120, text: 'Question\n(OpenAI API)', color: 'blue', fill: 'solid', size: 26 });
els.push({ type: 'box', x: 380, y: 280, w: 330, h: 160, text: 'Router\n(the head waiter)\nreads each order', color: 'yellow', fill: 'solid', size: 26 });
els.push({ type: 'arrow', x1: 290, y1: 360, x2: 378, y2: 360 });
// easy path
els.push({ type: 'box', x: 900, y: 170, w: 460, h: 140, text: 'Small local model (Qwen)\nMac or one rented L4\n"toast": easy questions', color: 'green', fill: 'solid', size: 25 });
els.push({ type: 'arrow', x1: 710, y1: 320, x2: 898, y2: 250, color: 'green', label: 'easy', lx: 790, ly: 255 });
// hard path
els.push({ type: 'box', x: 900, y: 420, w: 460, h: 140, text: 'Gravitee gateway\nsees 424, holds the budget\ncalls the cloud', color: 'purple', fill: 'solid', size: 25 });
els.push({ type: 'arrow', x1: 710, y1: 400, x2: 898, y2: 480, color: 'red', label: 'hard: HTTP 424', lx: 800, ly: 495 });
els.push({ type: 'box', x: 1480, y: 420, w: 380, h: 140, text: 'Cloud model\n(the caterer)\n"wedding cake"', color: 'red', fill: 'solid', size: 25 });
els.push({ type: 'arrow', x1: 1360, y1: 490, x2: 1478, y2: 490, color: 'red' });
els.push({ type: 'text', x: 1480, y: 240, text: 'cheap: approx fixed $ per hour', size: 25, color: 'green' });
els.push({ type: 'text', x: 1500, y: 600, text: 'approx $0.012 per request', size: 25, color: 'red' });
// guards
els.push({ type: 'box', x: 60, y: 680, w: 860, h: 130, text: 'Eval gate (the food critic): a fixed menu with a holdout.\nA routing change or a new model ships only if the holdout holds.', color: 'teal', fill: 'solid', size: 24 });
els.push({ type: 'box', x: 1000, y: 680, w: 860, h: 130, text: 'Cost dashboard (the manager): escalation share,\ncost per answered request, TTFT by route.', color: 'orange', fill: 'solid', size: 24 });
els.push({ type: 'text', x: 960, y: 880, text: 'The goal: near all-cloud quality at a fraction of the cost, and a chart that proves it.', size: 28, bold: true, align: 'center' });
export default { height: 940, elements: els };
