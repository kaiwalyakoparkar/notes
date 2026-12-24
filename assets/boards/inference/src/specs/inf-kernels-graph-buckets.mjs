// Lesson 10: CUDA graphs are captured per batch size; real batches are padded up to the next size
const els = [{ type: 'title', text: 'CUDA graphs: one recording per batch size, pad the rest' }];
els.push({ type: 'text', x: 70, y: 150, text: 'At startup the engine records (captures) a graph for a list of batch sizes, for example:', color: 'white', size: 28 });
[1, 2, 4, 8, 16, 24, 32].forEach((b, i) => els.push({ type: 'box', x: 70 + i * 250, y: 190, w: 210, h: 70, color: 'green', fill: 'solid', text: 'graph ' + b, size: 28 }));
const slots = (y, label, used, size, c) => {
  els.push({ type: 'text', x: 70, y: y + 25, text: label, color: 'white', size: 26, bold: true });
  for (let i = 0; i < size; i++) els.push({ type: 'box', x: 470 + i * 52, y, w: 44, h: 50, color: i < used ? c : 'white', fill: i < used ? 'solid' : undefined, dashed: i >= used, text: '', rounded: false });
  els.push({ type: 'text', x: 470 + size * 52 + 20, y: y + 25, text: (size - used) + ' empty slots', color: 'red', size: 24 });
};
slots(330, 'batch of 5 → graph 8', 5, 8, 'blue');
slots(430, 'batch of 17 → graph 24', 17, 24, 'blue');
els.push({ type: 'line', x1: 70, y1: 530, x2: 1850, y2: 530, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 580, text: 'What the recording costs (you see all three in the vLLM startup log):', color: 'white', size: 28, bold: true });
[['Startup time', '"Graph capturing finished\nin X secs" (+ torch.compile\nbefore it)', 'orange'], ['Memory', '"took Y GiB": it comes out\nof the KV cache, so fewer\nguest notebooks fit', 'red'], ['Padding', 'a batch runs in the next\ncaptured size; the empty\nslots still cost work', 'purple']].forEach(([t, d, c], i) => {
  els.push({ type: 'box', x: 70 + i * 600, y: 620, w: 560, h: 190, color: c, text: t + '\n' + d, size: 26 });
});
els.push({ type: 'text', x: 70, y: 860, text: '--enforce-eager skips all of this: faster startup, a little more KV cache, but slow small-batch decode.', color: 'blue', size: 27, bold: true });
export default { height: 910, elements: els };
