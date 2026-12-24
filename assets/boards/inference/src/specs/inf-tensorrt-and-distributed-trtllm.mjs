// TensorRT-LLM: old engine-build flow vs current PyTorch flow.
const els = [
  { type: 'title', text: 'TensorRT-LLM: from "build an engine" to "serve the checkpoint"' },
  { type: 'text', x: 60, y: 160, text: '2023-2025: TensorRT backend (removed in release 1.2)', color: 'grey', size: 30, bold: true },
  { type: 'box', x: 60, y: 200, w: 330, h: 110, color: 'grey', text: 'HF checkpoint', size: 28 },
  { type: 'box', x: 470, y: 200, w: 380, h: 110, color: 'grey', text: 'convert_checkpoint.py\n(+ quantize)', size: 26 },
  { type: 'box', x: 930, y: 200, w: 420, h: 110, color: 'grey', text: 'trtllm-build\n(fixed GPU, max batch, max len)', size: 26 },
  { type: 'box', x: 1430, y: 200, w: 430, h: 110, color: 'grey', text: 'engine file\n-> Triton server backend', size: 26 },
  { type: 'arrow', x1: 390, y1: 255, x2: 465, y2: 255, color: 'grey' },
  { type: 'arrow', x1: 850, y1: 255, x2: 925, y2: 255, color: 'grey' },
  { type: 'arrow', x1: 1350, y1: 255, x2: 1425, y2: 255, color: 'grey' },
  { type: 'text', x: 60, y: 350, text: 'Pain: rebuild for every GPU type, every new max length, every TP size. A build of a big model took many minutes.', color: 'red', size: 26 },
  { type: 'line', x1: 60, y1: 400, x2: 1860, y2: 400, color: 'grey', dashed: true },
  { type: 'text', x: 60, y: 450, text: '1.0+ (2025): PyTorch backend is the default. 1.2+: the only backend.', color: 'green', size: 30, bold: true },
  { type: 'box', x: 60, y: 495, w: 330, h: 120, color: 'blue', text: 'HF checkpoint\n(BF16 / FP8 / NVFP4)', size: 26 },
  { type: 'box', x: 470, y: 495, w: 380, h: 120, color: 'purple', text: 'optional: ModelOpt\nquantize offline', size: 26 },
  { type: 'box', x: 930, y: 495, w: 420, h: 120, color: 'green', text: 'trtllm-serve <model>\n--config config.yaml', size: 26 },
  { type: 'box', x: 1430, y: 495, w: 430, h: 120, color: 'yellow', text: 'OpenAI API :8000\n/v1/chat/completions', size: 26 },
  { type: 'arrow', x1: 390, y1: 555, x2: 465, y2: 555, color: 'blue' },
  { type: 'arrow', x1: 850, y1: 555, x2: 925, y2: 555, color: 'purple' },
  { type: 'arrow', x1: 1350, y1: 555, x2: 1425, y2: 555, color: 'green' },
  { type: 'text', x: 60, y: 680, text: 'Inside trtllm-serve (same ideas as vLLM, NVIDIA-tuned kernels):', color: 'white', size: 28, bold: true },
];
const feats = [
  ['in-flight batching', '= continuous batching', 'teal'],
  ['paged KV cache', '+ block reuse (prefix cache)', 'blue'],
  ['FP8 / NVFP4 / INT4 AWQ', 'quantized GEMMs', 'purple'],
  ['speculative decoding', 'EAGLE-3, MTP, n-gram', 'orange'],
  ['disaggregated serving', 'prefill / decode split', 'pink'],
];
feats.forEach(([a, b, c], i) => els.push({ type: 'box', x: 60 + i * 362, y: 720, w: 340, h: 120, color: c, text: `${a}\n${b}`, size: 24 }));
els.push({ type: 'text', x: 60, y: 895, text: 'Kitchen: you used to print a fixed menu per kitchen. Now the chef cooks from the recipe book directly.', color: 'yellow', size: 27 });
export default { height: 950, elements: els };
