// API vs self-host monthly cost vs volume.
const els = [{ type: 'title', text: 'API vs self-host: where the lines cross' }];
const X0 = 200, Y0 = 800, W = 1600, H = 600, XMAX = 1500000, YMAX = 25000;
const px = (v) => X0 + (v / XMAX) * W, py = (c) => Y0 - (c / YMAX) * H;
els.push({ type: 'line', x1: X0, y1: Y0, x2: X0 + W, y2: Y0, color: 'grey' });
els.push({ type: 'line', x1: X0, y1: Y0, x2: X0, y2: Y0 - H, color: 'grey' });
[0, 500000, 1000000, 1500000].forEach((v) => els.push({ type: 'text', x: px(v), y: Y0 + 30, text: v ? `${v / 1e6}M` : '0', color: 'grey', size: 22, align: 'center' }));
[5000, 10000, 15000, 20000, 25000].forEach((c) => els.push({ type: 'text', x: X0 - 15, y: py(c), text: `$${c / 1000}k`, color: 'grey', size: 22, align: 'right' }));
els.push({ type: 'text', x: X0 + W / 2, y: Y0 + 70, text: 'agent turns per month (30k context, 27k cached, 500 output)', color: 'grey', size: 24, align: 'center' });
// API line: $0.0152 per turn
els.push({ type: 'line', x1: px(0), y1: py(0), x2: px(1500000), y2: py(1500000 * 0.0152), color: 'blue', stroke: 4 });
els.push({ type: 'text', x: px(900000), y: py(900000 * 0.0152) + 50, text: 'API, Sonnet 5.5: ~$0.015 / turn', color: 'blue', size: 26 });
// self-host step: 1 replica $3,650 up to 1.05M turns (40% util), then 2 replicas
els.push({ type: 'line', x1: px(0), y1: py(3650), x2: px(1050000), y2: py(3650), color: 'green', stroke: 4 });
els.push({ type: 'line', x1: px(1050000), y1: py(3650), x2: px(1050000), y2: py(7300), color: 'green', stroke: 4, dashed: true });
els.push({ type: 'line', x1: px(1050000), y1: py(7300), x2: px(1500000), y2: py(7300), color: 'green', stroke: 4 });
els.push({ type: 'text', x: px(400000), y: py(3650) - 35, text: 'self-host 70B FP8, 2 x H100 at $5/h = $3,650 / month', color: 'green', size: 24 });
els.push({ type: 'text', x: px(1060000), y: py(7300) - 35, text: '2nd replica', color: 'green', size: 22 });
els.push({ type: 'circle', cx: px(240000), cy: py(3650), d: 30, color: 'yellow', fill: 'solid' });
els.push({ type: 'text', x: 230, y: py(3650) - 95, text: 'cross: ~240k turns / month', color: 'yellow', size: 26 });
// haiku line
els.push({ type: 'line', x1: px(0), y1: py(0), x2: px(1500000), y2: py(1500000 * 0.00089), color: 'purple', stroke: 3, dashed: true });
els.push({ type: 'text', x: px(1000000), y: py(1500000 * 0.00089) - 30, text: 'API, Haiku 5.5: ~$0.0009 / turn (never crosses)', color: 'purple', size: 24 });
els.push({ type: 'text', x: 60, y: 940, text: 'Same-quality assumption is the trap: a 70B open model is not Sonnet. Compare cost per SOLVED task, after an eval.', color: 'orange', size: 26 });
export default { height: 990, elements: els };
