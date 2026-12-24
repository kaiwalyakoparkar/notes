// Why weight-only INT4 speeds up decode but not prefill
const els = [{ type: 'title', text: 'W4A16: big win for decode, small or none for prefill' }];
// left panel: decode
els.push({ type: 'text', x: 70, y: 160, text: 'Decode (batch 1-16): waiting on the pantry', color: 'green', font: 'hand', size: 36 });
els.push({ type: 'box', x: 70, y: 210, w: 220, h: 120, text: 'chef\n(GPU cores)\nmostly idle', color: 'white', size: 24 });
els.push({ type: 'box', x: 660, y: 190, w: 260, h: 160, text: 'pantry (HBM)\nBF16: 15.2 GB\nINT4: 5.6 GB', color: 'pink', size: 24 });
els.push({ type: 'arrow', x1: 660, y1: 240, x2: 290, y2: 240, color: 'pink', label: 'BF16: 15.2 GB per token', size: 24 });
els.push({ type: 'arrow', x1: 660, y1: 305, x2: 290, y2: 305, color: 'green', label: 'INT4: 5.6 GB per token', size: 24, ly: 330 });
els.push({ type: 'text', x: 70, y: 410, text: 'RTX 4090 (~1 TB/s) ceiling for Qwen2.5-7B:', color: 'white', size: 26 });
els.push({ type: 'text', x: 70, y: 455, text: 'BF16 ~66 tok/s   ->   INT4 ~180 tok/s', color: 'green', size: 30, bold: true });
els.push({ type: 'text', x: 70, y: 500, text: 'fewer bytes per trip = more trips per second', color: 'grey', size: 24 });
// divider
els.push({ type: 'line', x1: 960, y1: 150, x2: 960, y2: 560, color: 'grey', dashed: true });
// right panel: prefill
els.push({ type: 'text', x: 1010, y: 160, text: 'Prefill (1000s of tokens): chef is the limit', color: 'orange', font: 'hand', size: 36 });
els.push({ type: 'box', x: 1010, y: 210, w: 330, h: 120, text: 'chef busy:\n2 x params x tokens\nFLOPs', color: 'orange', size: 24 });
els.push({ type: 'box', x: 1560, y: 210, w: 300, h: 120, text: 'INT4 weight\nmust be unpacked\nto FP16 first', color: 'pink', size: 24 });
els.push({ type: 'arrow', x1: 1560, y1: 270, x2: 1340, y2: 270, color: 'pink', label: 'unpack', size: 24 });
els.push({ type: 'text', x: 1010, y: 410, text: 'Matmul still runs in FP16 on tensor cores:', color: 'white', size: 26 });
els.push({ type: 'text', x: 1010, y: 455, text: 'same FLOPs + unpack work = ~same speed', color: 'orange', size: 30, bold: true });
els.push({ type: 'text', x: 1010, y: 500, text: 'at high batch, W4A16 can be SLOWER than BF16', color: 'grey', size: 24 });
// bottom
els.push({ type: 'line', x1: 60, y1: 590, x2: 1860, y2: 590, color: 'grey', dashed: true });
els.push({ type: 'text', x: 70, y: 640, text: 'W8A8 FP8 is different: weights AND activations are FP8, so the matmul runs on FP8 tensor cores.', color: 'blue', size: 28 });
els.push({ type: 'text', x: 70, y: 690, text: 'H100: ~989 TFLOPS BF16 -> ~1,979 TFLOPS FP8 (dense). Prefill gets faster too. Needs Ada / Hopper / Blackwell.', color: 'white', size: 26 });
els.push({ type: 'text', x: 70, y: 750, text: 'Rule: weight-only quant buys decode speed + memory.  Weight + activation quant buys compute.', color: 'yellow', size: 30, bold: true });
export default { height: 810, elements: els };
