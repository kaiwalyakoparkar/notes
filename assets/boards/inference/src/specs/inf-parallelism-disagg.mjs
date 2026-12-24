// Prefill/decode disaggregation.
const els = [{ type: 'title', text: 'Prefill/decode disaggregation: two pools, one KV transfer' }];
els.push({ type: 'box', x: 40, y: 300, w: 220, h: 130, text: 'Request\n2,000-token\nprompt', color: 'white', size: 26 });
els.push({ type: 'box', x: 330, y: 300, w: 200, h: 130, text: 'Router', color: 'yellow', size: 30, font: 'hand' });
els.push({ type: 'arrow', x1: 264, y1: 365, x2: 326, y2: 365, color: 'white' });
// prefill pool
els.push({ type: 'box', x: 610, y: 170, w: 440, h: 390, color: 'blue' });
els.push({ type: 'text', x: 830, y: 210, text: 'Prefill pool', color: 'blue', size: 34, font: 'hand', align: 'center' });
els.push({ type: 'text', x: 830, y: 255, text: 'compute-bound, big batches of tokens', color: 'white', size: 22, align: 'center' });
[0, 1].forEach((k) => els.push({ type: 'box', x: 650 + k * 200, y: 300, w: 160, h: 120, text: 'GPU\nprefill', color: 'blue', size: 24 }));
els.push({ type: 'text', x: 830, y: 500, text: 'tuned for TTFT', color: 'blue', size: 26, align: 'center' });
els.push({ type: 'arrow', x1: 534, y1: 365, x2: 606, y2: 365, color: 'yellow' });
// decode pool
els.push({ type: 'box', x: 1330, y: 170, w: 550, h: 390, color: 'green' });
els.push({ type: 'text', x: 1605, y: 210, text: 'Decode pool', color: 'green', size: 34, font: 'hand', align: 'center' });
els.push({ type: 'text', x: 1605, y: 255, text: 'bandwidth-bound, big batches of users', color: 'white', size: 22, align: 'center' });
[0, 1, 2].forEach((k) => els.push({ type: 'box', x: 1360 + k * 170, y: 300, w: 150, h: 120, text: 'GPU\ndecode', color: 'green', size: 24 }));
els.push({ type: 'text', x: 1605, y: 500, text: 'tuned for ITL', color: 'green', size: 26, align: 'center' });
// KV transfer
els.push({ type: 'arrow', x1: 1054, y1: 365, x2: 1326, y2: 365, color: 'pink', label: 'KV cache', size: 30 });
els.push({ type: 'text', x: 1190, y: 420, text: 'RDMA / NIXL', color: 'pink', size: 24, align: 'center', font: 'hand' });
// stream out
els.push({ type: 'arrow', x1: 1605, y1: 564, x2: 1605, y2: 650, color: 'green', label: 'tokens stream to the user', lx: 1605, ly: 690, size: 28 });
// cost box
els.push({ type: 'text', x: 60, y: 640, text: 'KV transfer for Llama-3.1-70B (327,680 bytes per token):', color: 'white', size: 27, bold: true });
els.push({ type: 'text', x: 60, y: 690, text: '2,000 tokens = 0.66 GB  ->  NVLink approx 1.5 ms,  InfiniBand NDR approx 13 ms,  100 GbE approx 52 ms', color: 'white', size: 25 });
els.push({ type: 'text', x: 60, y: 735, text: '32,000 tokens = 10.5 GB  ->  InfiniBand NDR approx 210 ms (8 NICs: approx 26 ms)', color: 'white', size: 25 });
els.push({ type: 'line', x1: 40, y1: 790, x2: 1880, y2: 790, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 840, text: 'Same GPUs for both: a long prefill joins the batch and every stream stalls (ITL spike).', color: 'red', size: 27 });
els.push({ type: 'text', x: 60, y: 890, text: 'Split pools: decode steps never carry prefill work. You pay with the transfer and a second pool to keep busy.', color: 'green', size: 27 });
export default { height: 950, elements: els };
