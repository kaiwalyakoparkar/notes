// Lesson 6: one GGUF file, and how to read a quant name like Q4_K_M
const els = [{ type: 'title', text: 'GGUF: one file holds the whole model. Q4_K_M tells you how it was packed' }];
const parts = [['header: magic "GGUF", version', 'grey', 70], ['metadata: architecture, layers, heads, context length,\ntokenizer vocab + merges, chat template, quant type', 'blue', 120], ['tensor info: name, shape, type, offset for every tensor', 'purple', 70], ['tensor data: the weights, aligned so the file\ncan be memory-mapped (read straight from disk)', 'green', 170]];
els.push({ type: 'text', x: 60, y: 150, text: 'model.gguf', color: 'white', size: 32, bold: true });
let y = 190;
parts.forEach(([t, c, h]) => { els.push({ type: 'box', x: 60, y, w: 820, h, color: c, fill: 'solid', rounded: false, text: t, size: 23 }); y += h + 10; });
els.push({ type: 'text', x: 60, y: y + 30, text: 'Hugging Face folder = config.json + tokenizer.json + tokenizer_config.json\n+ generation_config.json + several .safetensors files. GGUF = one file.', color: 'grey', size: 22 });
// Quant name decoder
els.push({ type: 'text', x: 980, y: 150, text: 'Reading the name', color: 'white', size: 32, bold: true });
const pieces = [['Q4', 'orange', '4-bit weights'], ['K', 'teal', 'K-quant: super-blocks\nof 256 weights'], ['M', 'pink', 'Medium mix of\ntensor types']];
pieces.forEach(([p, c, n], i) => {
  const x = 980 + i * 300;
  els.push({ type: 'box', x, y: 200, w: 260, h: 110, color: c, fill: 'solid', text: p, size: 52, bold: true });
  els.push({ type: 'text', x: x + 130, y: 370, text: n, color: c, size: 24, align: 'center' });
});
els.push({ type: 'text', x: 1260, y: 255, text: '_', color: 'grey', size: 40, align: 'center' });
els.push({ type: 'text', x: 1560, y: 255, text: '_', color: 'grey', size: 40, align: 'center' });
els.push({ type: 'box', x: 980, y: 440, w: 860, h: 190, color: 'teal', text: 'Q4_K: each super-block of 256 = 8 sub-blocks of 32 weights.\nEach sub-block has its own scale and minimum (6 bits each),\nplus one FP16 scale for the whole super-block.\nScales + the M mix of higher types: Q4_K_M averages ≈ 4.8-4.9 bits, not 4.', size: 23 });
els.push({ type: 'box', x: 980, y: 650, w: 860, h: 90, color: 'pink', text: 'M: some sensitive tensors stay at a higher type (for example Q6_K),\nthe rest use Q4_K. _S = smaller mix, _L = larger mix.', size: 23 });
els.push({ type: 'line', x1: 40, y1: 780, x2: 1880, y2: 780, color: 'grey', dashed: true });
// Size bars for Llama-3.1-8B
els.push({ type: 'text', x: 60, y: 825, text: 'Llama-3.1-8B-Instruct (8.03B params), file size vs a 16 GB Mac. Check: 8.03e9 x 4.85 bits / 8 = 4.87 GB', color: 'blue', size: 26 });
const PX = 85; const sizes = [['F16', 16.1, 'red'], ['Q8_0', 8.5, 'orange'], ['Q6_K', 6.6, 'yellow'], ['Q5_K_M', 5.7, 'green'], ['Q4_K_M', 4.9, 'green']];
sizes.forEach(([n, gb, c], i) => {
  const yy = 870 + i * 62;
  els.push({ type: 'text', x: 60, y: yy + 24, text: n, color: 'grey', size: 24 });
  els.push({ type: 'box', x: 220, y: yy, w: Math.round(gb * PX), h: 48, color: c, fill: 'solid', rounded: false, text: `~${gb} GB`, size: 22 });
});
els.push({ type: 'line', x1: 220 + 16 * PX, y1: 860, x2: 220 + 16 * PX, y2: 1185, color: 'red', dashed: true });
els.push({ type: 'text', x: 220 + 16 * PX + 15, y: 1000, text: '16 GB Mac:\nall memory, with\nno room for macOS\nor context', color: 'red', size: 22 });
export default { height: 1220, elements: els };
