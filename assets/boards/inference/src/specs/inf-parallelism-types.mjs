// Four ways to split work across GPUs.
const els = [{ type: 'title', text: 'Four ways to split a model across GPUs' }];
const W = 450, X = [20, 495, 970, 1445];
const heads = [['Data parallel', 'blue'], ['Tensor parallel', 'pink'], ['Pipeline parallel', 'green'], ['Expert parallel (MoE)', 'orange']];
heads.forEach(([t, c], i) => {
  els.push({ type: 'box', x: X[i], y: 130, w: W, h: 700, color: c });
  els.push({ type: 'text', x: X[i] + W / 2, y: 175, text: t, color: c, align: 'center', font: 'hand', size: 36 });
});
// DP: two GPUs, each with full model
[0, 1].forEach((k) => {
  const x = X[0] + 40 + k * 200;
  els.push({ type: 'box', x, y: 260, w: 170, h: 300, color: 'white', text: 'GPU ' + (k + 1) + '\n\nfull\nmodel\n(all 80\nlayers)', size: 24 });
  els.push({ type: 'arrow', x1: x + 85, y1: 220, x2: x + 85, y2: 255, color: 'blue' });
});
els.push({ type: 'text', x: X[0] + W / 2, y: 225, text: 'own requests', color: 'blue', align: 'center', size: 20 });
// TP: one matrix split into 4 slices
for (let k = 0; k < 4; k++) {
  const x = X[1] + 45 + k * 92;
  els.push({ type: 'box', x, y: 260, w: 80, h: 220, color: 'pink', rounded: false, text: 'GPU\n' + (k + 1), size: 22 });
}
els.push({ type: 'text', x: X[1] + W / 2, y: 225, text: 'every layer cut in 4 slices', color: 'white', align: 'center', size: 22 });
els.push({ type: 'arrow', x1: X[1] + 70, y1: 515, x2: X[1] + 380, y2: 515, color: 'yellow', both: true, label: 'all-reduce', ly: 550, size: 26 });
// PP: stages
els.push({ type: 'box', x: X[2] + 60, y: 250, w: 330, h: 110, color: 'green', text: 'GPU 1: layers 1-40', size: 26 });
els.push({ type: 'box', x: X[2] + 60, y: 440, w: 330, h: 110, color: 'green', text: 'GPU 2: layers 41-80', size: 26 });
els.push({ type: 'arrow', x1: X[2] + 225, y1: 365, x2: X[2] + 225, y2: 435, color: 'yellow', label: 'activation', lx: X[2] + 330, ly: 400, size: 24 });
// EP: experts
for (let k = 0; k < 4; k++) {
  const x = X[3] + 30 + k * 100;
  els.push({ type: 'box', x, y: 400, w: 90, h: 140, color: 'orange', text: 'GPU ' + (k + 1) + '\n\nE' + (2 * k + 1) + '\nE' + (2 * k + 2), size: 22 });
}
const tok = [[X[3] + 90, X[3] + 375], [X[3] + 190, X[3] + 75], [X[3] + 290, X[3] + 175], [X[3] + 375, X[3] + 275]];
tok.forEach(([a, b]) => els.push({ type: 'arrow', x1: a, y1: 260, x2: b, y2: 395, color: 'yellow' }));
els.push({ type: 'text', x: X[3] + W / 2, y: 225, text: 'tokens go to their experts', color: 'white', align: 'center', size: 22 });
// talk + when
const talk = [
  ['Talk: never.', 'More copies =\nmore throughput.', 'When: the model fits.'],
  ['Talk: 2 all-reduces\nper layer, every step.', 'Faster tokens,\nneeds NVLink.', 'When: too big or too\nslow for 1 GPU.'],
  ['Talk: one small send\nper stage boundary.', 'Not faster per token,\nbubbles if few users.', 'When: more GPUs than\none server.'],
  ['Talk: 2 all-to-alls\nper MoE layer.', 'Hot experts make\nslow GPUs.', 'When: MoE models\n(Mixtral, DeepSeek-V3).'],
];
talk.forEach((t, i) => {
  els.push({ type: 'text', x: X[i] + W / 2, y: 625, text: t[0], color: 'yellow', align: 'center', size: 25 });
  els.push({ type: 'text', x: X[i] + W / 2, y: 705, text: t[1], color: 'white', align: 'center', size: 23 });
  els.push({ type: 'text', x: X[i] + W / 2, y: 780, text: t[2], color: 'grey', align: 'center', size: 22 });
});
els.push({ type: 'text', x: 30, y: 890, text: 'A fifth way, context parallel, splits one very long prompt across GPUs (ring attention). Big deployments combine all of them.', color: 'white', size: 27 });
export default { height: 950, elements: els };
