// Name confusion: Triton language vs Triton Inference Server vs Dynamo vs NIM vs TRT-LLM.
const els = [
  { type: 'title', text: 'Five NVIDIA-world names, five different things' },
];
const rows = [
  ['Triton (language)', 'OpenAI project. A Python-like language to write GPU kernels.', 'a recipe card for one tray (Lesson 15)', 'teal'],
  ['TensorRT-LLM', 'NVIDIA LLM engine: tuned kernels, in-flight batching, paged KV.', 'the engine: the kitchen itself', 'green'],
  ['Triton Inference Server', 'A model server (2018+). Many model types, one process.', 'one restaurant with many menus', 'blue'],
  ['NVIDIA Dynamo', 'Distributed LLM framework (2025). Runs vLLM / SGLang / TRT-LLM workers.', 'the head office that runs many kitchens', 'yellow'],
  ['NIM', 'Prebuilt containers per model, engine + tuned config. Paid support.', 'a meal kit: kitchen + recipe, in a box', 'purple'],
];
rows.forEach(([n, what, pic, c], i) => {
  const y = 140 + i * 150;
  els.push({ type: 'box', x: 60, y, w: 460, h: 120, color: c, fill: 'solid', text: n, size: 28, bold: true });
  els.push({ type: 'box', x: 560, y, w: 820, h: 120, color: 'white', text: what, size: 24 });
  els.push({ type: 'box', x: 1420, y, w: 440, h: 120, color: c, text: pic, size: 23 });
});
els.push({ type: 'text', x: 60, y: 920, text: 'Same word "Triton", two unrelated projects. Say "Triton kernel" or "Triton server" out loud in an interview.', color: 'red', size: 26 });
export default { height: 970, elements: els };
