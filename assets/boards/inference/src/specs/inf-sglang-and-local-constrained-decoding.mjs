// Constrained decoding: grammar -> state machine -> token mask, plus jump-forward
const els = [
  { type: 'title', text: 'Structured output: a state machine masks the vocabulary' },
  { type: 'text', x: 60, y: 150, text: 'Schema:  { "name": string, "age": integer }', color: 'yellow', size: 30 },
  // states
  { type: 'circle', cx: 140, cy: 330, d: 110, text: 'S0', color: 'white', font: 'hand', size: 32 },
  { type: 'circle', cx: 700, cy: 330, d: 110, text: 'S1', color: 'blue', font: 'hand', size: 32 },
  { type: 'circle', cx: 1260, cy: 330, d: 110, text: 'S2', color: 'pink', font: 'hand', size: 32 },
  { type: 'circle', cx: 1760, cy: 330, d: 110, text: 'end', color: 'green', font: 'hand', size: 30 },
  { type: 'arrow', x1: 195, y1: 330, x2: 645, y2: 330, color: 'green', label: '{"name": "', size: 30, ly: 290 },
  { type: 'arrow', x1: 755, y1: 330, x2: 1205, y2: 330, color: 'green', label: '", "age": ', size: 30, ly: 290 },
  { type: 'arrow', x1: 1315, y1: 330, x2: 1705, y2: 330, color: 'green', label: '}', size: 34, ly: 290 },
  // self loops shown as curved arrows
  { type: 'arrow', x1: 670, y1: 280, x2: 730, y2: 280, via: [700, 175], color: 'blue' },
  { type: 'text', x: 750, y: 215, text: 'any string char', color: 'blue', size: 24 },
  { type: 'arrow', x1: 1230, y1: 280, x2: 1290, y2: 280, via: [1260, 175], color: 'pink' },
  { type: 'text', x: 1310, y: 215, text: 'digit 0-9', color: 'pink', size: 24 },
  { type: 'text', x: 960, y: 440, text: 'Green edges have only ONE legal path: the engine writes them with no model choice (jump-forward, compressed FSM).', color: 'green', size: 26, align: 'center' },
  { type: 'line', x1: 40, y1: 500, x2: 1880, y2: 500, color: 'grey', dashed: true },
  // mask at S2
  { type: 'text', x: 60, y: 560, text: 'At state S2 (one digit already written), the model proposes its top tokens. The mask keeps only legal ones:', color: 'white', size: 28 },
];
const cands = [['"forty"', 0.31, false], ['42', 0.27, true], ['abc', 0.12, false], ['3', 0.11, true], ['null', 0.08, false], ['}', 0.06, true]];
cands.forEach(([t, p, ok], i) => {
  const x = 80 + i * 300, y = 620;
  els.push({ type: 'box', x, y, w: 250, h: 100, text: `${t}\np = ${p}`, color: ok ? 'green' : 'red', size: 26 });
  els.push({ type: 'text', x: x + 125, y: y + 140, text: ok ? 'allowed' : 'masked (-inf)', color: ok ? 'green' : 'red', size: 24, align: 'center' });
});
els.push({ type: 'text', x: 60, y: 840, text: 'Sampling happens only among the green tokens, so the output is valid JSON every time. No retry loop, no "please answer in JSON".', color: 'white', size: 27 });
els.push({ type: 'text', x: 60, y: 890, text: 'Engines: xgrammar (default in SGLang, chosen by "auto" in vLLM), Outlines, llguidance. llama.cpp uses GBNF grammars for the same job.', color: 'grey', size: 25 });
export default { height: 950, elements: els };
