// Lesson 12: the five-minute triage from "slow" to a cause.
const els = [{ type: 'title', text: 'Five-minute triage: from "it feels slow" to the cause' }];
els.push({ type: 'box', x: 760, y: 140, w: 400, h: 80, text: '"Kettle feels slow"', color: 'blue', fill: 'solid', size: 28 });
els.push({ type: 'box', x: 710, y: 280, w: 500, h: 90, text: 'Slow first word (TTFT)\nor a stuttering stream (ITL)?', color: 'yellow', fill: 'solid', size: 25 });
els.push({ type: 'arrow', x1: 960, y1: 220, x2: 960, y2: 278 });
// TTFT branch
els.push({ type: 'arrow', x1: 710, y1: 325, x2: 480, y2: 420, label: 'TTFT', lx: 560, ly: 350 });
els.push({ type: 'box', x: 160, y: 420, w: 560, h: 90, text: 'Queue time p95 high?\nvllm:request_queue_time_seconds', color: 'yellow', fill: 'solid', size: 24 });
els.push({ type: 'arrow', x1: 300, y1: 510, x2: 230, y2: 590, label: 'yes', lx: 230, ly: 540 });
els.push({ type: 'box', x: 40, y: 590, w: 400, h: 130, text: 'Overload: check waiting\nrequests and KV use.\nAdd replicas, shed load', color: 'red', fill: 'solid', size: 23 });
els.push({ type: 'arrow', x1: 580, y1: 510, x2: 650, y2: 590, label: 'no', lx: 650, ly: 540 });
els.push({ type: 'box', x: 480, y: 590, w: 420, h: 130, text: 'Prefill is the time.\nPrefix cache hit rate\nfell after a deploy?', color: 'orange', fill: 'solid', size: 23 });
els.push({ type: 'arrow', x1: 690, y1: 720, x2: 690, y2: 780 });
els.push({ type: 'box', x: 450, y: 780, w: 480, h: 100, text: 'Diff the prompt: something\nunique now sits at the start', color: 'red', fill: 'solid', size: 23 });
// ITL branch
els.push({ type: 'arrow', x1: 1210, y1: 325, x2: 1440, y2: 420, label: 'ITL', lx: 1360, ly: 350 });
els.push({ type: 'box', x: 1140, y: 420, w: 640, h: 90, text: 'Preemptions? KV use at 1.0?\nOne replica slower than the rest?', color: 'yellow', fill: 'solid', size: 24 });
els.push({ type: 'arrow', x1: 1300, y1: 510, x2: 1220, y2: 590 });
els.push({ type: 'box', x: 1000, y: 590, w: 420, h: 130, text: 'KV cache full:\nlong prompts, lower\n--max-num-seqs, FP8 KV', color: 'red', fill: 'solid', size: 23 });
els.push({ type: 'arrow', x1: 1620, y1: 510, x2: 1680, y2: 590 });
els.push({ type: 'box', x: 1460, y: 590, w: 420, h: 130, text: 'Outlier replica:\nmanual flags, a hot GPU.\nCheck tokens/s per replica', color: 'red', fill: 'solid', size: 23 });
els.push({ type: 'text', x: 1000, y: 820, text: 'Go from the user to the hardware:\ngateway -> engine -> GPU. Look at nvidia-smi last.', size: 25, color: 'grey' });
export default { height: 920, elements: els };
