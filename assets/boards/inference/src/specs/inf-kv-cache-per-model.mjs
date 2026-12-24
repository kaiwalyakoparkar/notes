// KV cache per token (BF16) for real models. Model design, not model size, sets it.
const els = [{ type: 'title', text: 'Notebook size per token: read the config, not the model name' }];
const rows = [
  ['Llama 2 7B (MHA, 32 KV heads)', 512, 'red'],
  ['Llama-3.1-70B (GQA, 8 KV heads)', 320, 'orange'],
  ['Llama-3.1-8B (GQA, 8 KV heads)', 128, 'yellow'],
  ['Qwen3-1.7B (GQA, 8 KV heads)', 112, 'yellow'],
  ['DeepSeek-V3, 671B (MLA latent)', 69, 'green'],
  ['Qwen2.5-7B (GQA, 4 KV heads)', 56, 'green'],
  ['Qwen2.5-1.5B (GQA, 2 KV heads)', 28, 'green'],
];
rows.forEach(([name, kib, c], i) => {
  const y = 170 + i * 100;
  els.push({ type: 'text', x: 640, y: y + 32, align: 'right', size: 28, text: name });
  const w = Math.max(10, Math.round(1000 * kib / 512));
  els.push({ type: 'box', x: 670, y, w, h: 64, color: c, fill: 'solid', rounded: false });
  els.push({ type: 'text', x: 670 + w + 14, y: y + 32, size: 28, bold: true, color: c, text: kib + ' KiB' });
});
els.push({ type: 'text', x: 960, y: 900, align: 'center', size: 27, text: 'A 671B model can need less memory per token than an 8B model. A 1.7B model can need twice a 7B model.' });
els.push({ type: 'text', x: 960, y: 950, align: 'center', size: 25, color: 'grey', text: 'BF16 (2 bytes per value). FP8 KV cache halves every bar.' });
export default { height: 1000, elements: els };
