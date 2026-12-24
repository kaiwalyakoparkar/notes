// Voice agent: 300 ms from end of speech to first audio.
const els = [{ type: 'title', text: 'Voice agent: 300 ms from "user stops" to "agent speaks"' }];
const X0 = 80, PX = 5.4;   // px per ms
const segs = [
  ['ASR final', 50, 'blue'], ['net', 20, 'grey'], ['LLM TTFT', 110, 'green'], ['first words', 40, 'teal'], ['TTS first audio', 60, 'purple'], ['net', 20, 'grey'],
];
let t = 0;
segs.forEach(([n, ms, c]) => {
  els.push({ type: 'box', x: X0 + t * PX, y: 200, w: ms * PX - 6, h: 110, color: c, text: ms >= 40 ? `${n}\n${ms} ms` : `${ms}`, size: ms >= 40 ? 24 : 20 });
  t += ms;
});
els.push({ type: 'arrow', x1: X0, y1: 360, x2: X0 + 300 * PX, y2: 360, color: 'yellow', label: '300 ms total', lx: X0 + 150 * PX, ly: 395 });
els.push({ type: 'text', x: X0, y: 160, text: 'end of user speech (after endpointing)', color: 'white', size: 24 });
els.push({ type: 'text', x: X0 + 300 * PX, y: 160, text: 'first audio byte', color: 'white', size: 24, align: 'right' });
els.push({ type: 'line', x1: 40, y1: 450, x2: 1880, y2: 450, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 500, text: 'How the LLM fits in 110 ms + 40 ms:', color: 'green', size: 28, bold: true });
const tips = [
  ['small model\n(8B FP8: ~2.4 ms/token\nweight read on H100)', 'green'],
  ['prefix cache per call\n(sticky routing:\nonly new words prefill)', 'yellow'],
  ['low utilisation\n(40-60%): queueing\nkills the tail', 'orange'],
  ['stream to TTS at\nthe first phrase,\nnot the full answer', 'teal'],
  ['ASR + LLM + TTS\nin one region,\nideally one node', 'purple'],
];
tips.forEach(([tt, c], i) => els.push({ type: 'box', x: 60 + i * 362, y: 540, w: 340, h: 160, color: c, text: tt, size: 23 }));
els.push({ type: 'text', x: 60, y: 760, text: 'Barge-in: the user interrupts -> cancel the generation, free its KV cache, keep the prefix cached for the next turn.', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 805, text: 'Measure p95 voice-to-voice latency, not average TTFT. One 2 s stall per call feels broken.', color: 'pink', size: 26 });
export default { height: 850, elements: els };
