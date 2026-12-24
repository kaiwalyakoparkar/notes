// vLLM V1 architecture tour: one request from HTTP to GPU and back
export default {
  height: 1060,
  elements: [
    { type: 'title', text: 'vLLM V1: where one request goes' },
    // client
    { type: 'box', x: 60, y: 170, w: 260, h: 130, text: 'Client\n(chat app,\nlocal0, curl)', color: 'white', size: 26 },
    { type: 'arrow', x1: 320, y1: 235, x2: 440, y2: 235, color: 'white', label: 'HTTP', size: 24 },
    // API server process
    { type: 'box', x: 440, y: 130, w: 520, h: 330, color: 'blue', text: '' },
    { type: 'text', x: 465, y: 165, text: 'Process 1: API server', color: 'blue', font: 'hand', size: 32 },
    { type: 'box', x: 470, y: 205, w: 460, h: 70, text: 'OpenAI API server: /v1/chat/completions', color: 'blue', size: 22 },
    { type: 'box', x: 470, y: 290, w: 460, h: 70, text: 'tokenize prompt  ->  token IDs', color: 'blue', size: 24 },
    { type: 'box', x: 470, y: 375, w: 460, h: 70, text: 'detokenize + stream tokens back (SSE)', color: 'blue', size: 24 },
    // ZMQ
    { type: 'arrow', x1: 960, y1: 300, x2: 1100, y2: 300, color: 'yellow', both: true, label: 'ZMQ', size: 24 },
    // Engine core
    { type: 'box', x: 1100, y: 130, w: 760, h: 450, color: 'green', text: '' },
    { type: 'text', x: 1125, y: 165, text: 'Process 2: EngineCore (busy loop)', color: 'green', font: 'hand', size: 32 },
    { type: 'box', x: 1130, y: 205, w: 340, h: 150, text: 'Scheduler\nwho runs this step,\nhow many tokens each', color: 'green', size: 24 },
    { type: 'box', x: 1500, y: 205, w: 330, h: 150, text: 'KV cache manager\nfree blocks, block\ntables, prefix hashes', color: 'orange', size: 24 },
    { type: 'arrow', x1: 1470, y1: 280, x2: 1500, y2: 280, color: 'white', both: true },
    { type: 'text', x: 1480, y: 410, text: 'loop:  schedule  ->  execute model  ->  update requests', color: 'green', size: 26, align: 'center' },
    { type: 'box', x: 1130, y: 450, w: 700, h: 100, text: 'Executor: sends the step to one worker per GPU', color: 'purple', size: 24 },
    // workers
    { type: 'arrow', x1: 1480, y1: 550, x2: 1480, y2: 640, color: 'purple' },
    { type: 'box', x: 1100, y: 640, w: 760, h: 250, color: 'pink', text: '' },
    { type: 'text', x: 1125, y: 675, text: 'Worker (one per GPU)', color: 'pink', font: 'hand', size: 32 },
    { type: 'box', x: 1130, y: 715, w: 700, h: 70, text: 'Model runner: build input batch, CUDA graphs', color: 'pink', size: 24 },
    { type: 'box', x: 1130, y: 800, w: 340, h: 70, text: 'model forward pass', color: 'pink', size: 24 },
    { type: 'box', x: 1490, y: 800, w: 340, h: 70, text: 'sampler: next token', color: 'pink', size: 24 },
    // GPU memory
    { type: 'box', x: 440, y: 640, w: 520, h: 250, color: 'yellow', text: '' },
    { type: 'text', x: 465, y: 675, text: 'GPU memory (HBM) = pantry', color: 'yellow', font: 'hand', size: 30 },
    { type: 'box', x: 470, y: 715, w: 460, h: 70, text: 'weights (one shared copy)', color: 'blue', size: 24 },
    { type: 'box', x: 470, y: 800, w: 460, h: 70, text: 'KV cache blocks (all notebooks)', color: 'orange', size: 24 },
    { type: 'arrow', x1: 1100, y1: 765, x2: 960, y2: 765, color: 'white', both: true, label: 'reads', size: 24 },
    { type: 'text', x: 60, y: 960, text: 'Two processes: the HTTP side never blocks the GPU loop. The scheduler and KV cache manager decide; workers only execute.', color: 'white', size: 28 },
    { type: 'text', x: 60, y: 1010, text: 'Kitchen: the API server is the front desk, the EngineCore is the head chef with the order board, workers are the cooks.', color: 'grey', size: 26 },
  ],
};
