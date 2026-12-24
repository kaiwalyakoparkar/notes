// DistServe: colocated vs disaggregated, goodput.
const els = [{ type: 'title', text: 'DistServe: split prefill and decode, optimise goodput' }];
els.push({ type: 'text', x: 60, y: 150, text: 'Colocated: one GPU does both', color: 'red', size: 28, bold: true });
const seq = [['decode', 'green', 120], ['decode', 'green', 120], ['PREFILL (long prompt)', 'orange', 420], ['decode', 'green', 120], ['decode', 'green', 120]];
let x = 60;
seq.forEach(([t, c, w]) => { els.push({ type: 'box', x, y: 190, w, h: 80, color: c, text: t, size: 22 }); x += w + 10; });
els.push({ type: 'text', x: 60, y: 325, text: 'Every running decode stalls while a prefill runs: ITL spikes.\nTuning for TTFT hurts TPOT, and the other way round.', color: 'red', size: 24 });
els.push({ type: 'text', x: 1060, y: 150, text: 'Disaggregated: separate GPU pools', color: 'green', size: 28, bold: true });
els.push({ type: 'box', x: 1060, y: 190, w: 360, h: 120, color: 'orange', text: 'prefill GPUs\n(own TP / batch)', size: 24 });
els.push({ type: 'box', x: 1500, y: 190, w: 360, h: 120, color: 'green', text: 'decode GPUs\n(own TP / batch)', size: 24 });
els.push({ type: 'arrow', x1: 1420, y1: 250, x2: 1495, y2: 250, color: 'pink', label: 'KV', lx: 1458, ly: 222 });
els.push({ type: 'text', x: 1060, y: 350, text: 'No interference. Each phase gets its own parallelism.', color: 'green', size: 24 });
els.push({ type: 'line', x1: 60, y1: 400, x2: 1860, y2: 400, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 450, text: 'Goodput = requests per second that meet BOTH SLOs (e.g. TTFT < 1 s and TPOT < 50 ms), per GPU.', color: 'yellow', size: 28 });
els.push({ type: 'box', x: 60, y: 490, w: 860, h: 130, color: 'grey', text: 'throughput counts every request,\neven the ones that missed the SLO', size: 26 });
els.push({ type: 'box', x: 1000, y: 490, w: 860, h: 130, color: 'yellow', text: 'goodput counts only requests\nthe user was happy with', size: 26 });
els.push({ type: 'text', x: 60, y: 680, text: 'Headline (OSDI 2024): 7.4x more requests or 12.6x tighter SLO vs state of the art, with > 90% of requests in SLO.', color: 'yellow', size: 26 });
export default { height: 730, elements: els };
