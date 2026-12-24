// Round-robin vs session/prefix-aware routing across replicas
const els = [
  { type: 'title', text: 'Routing decides the hit rate: round-robin vs sticky' },
];
function side(x0, title, color, assign, note1, note2) {
  els.push({ type: 'text', x: x0, y: 150, text: title, color, font: 'hand', size: 36 });
  els.push({ type: 'box', x: x0, y: 200, w: 200, h: 400, text: 'gateway\n/ router', color: 'white', size: 26 });
  const turns = ['A1', 'A2', 'A3', 'A4'];
  for (let r = 0; r < 4; r++) {
    const y = 190 + r * 110;
    els.push({ type: 'box', x: x0 + 520, y, w: 300, h: 90, color: 'grey', text: '' });
    els.push({ type: 'text', x: x0 + 535, y: y + 22, text: `replica ${r + 1}`, color: 'grey', size: 20 });
    const here = turns.filter((t, i) => assign[i] === r);
    if (here.length) els.push({ type: 'text', x: x0 + 670, y: y + 58, text: here.join('  '), color, size: 28, align: 'center' });
  }
  turns.forEach((t, i) => {
    const r = assign[i];
    els.push({ type: 'arrow', x1: x0 + 200, y1: 260 + i * 95, x2: x0 + 520, y2: 235 + r * 110, color, label: t, size: 22, lx: x0 + 232, ly: 232 + i * 95 });
  });
  els.push({ type: 'text', x: x0, y: 680, text: note1, color, size: 25 });
  els.push({ type: 'text', x: x0, y: 760, text: note2, color: 'white', size: 23 });
}
side(60, 'Round-robin', 'red', [0, 1, 2, 3],
  'Turn A2 lands on a replica that never\nsaw A1: its history is a cache miss.',
  'Sim, 30 turns, 8 replicas: hit rate ~75%,\n~6x more prefill tokens than sticky.');
els.push({ type: 'line', x1: 960, y1: 140, x2: 960, y2: 830, color: 'grey', dashed: true });
side(1010, 'Sticky (session or prefix hash)', 'green', [1, 1, 1, 1],
  'Every turn of session A goes to replica 2:\nthe whole history is already cached.',
  'Same sim: hit rate ~96%.\nRisk: one hot session can overload a replica.');
els.push({ type: 'text', x: 60, y: 890, text: 'Report MISS tokens (prefill work), not only hit rate: 75% vs 96% hits looks small, but it is ~6x the GPU prefill work.', color: 'yellow', size: 27 });
els.push({ type: 'text', x: 60, y: 940, text: 'Real systems: OpenAI routes by a hash of the prompt prefix (prompt_cache_key); llm-d, SGLang router and NVIDIA Dynamo route by KV cache state.', color: 'grey', size: 24 });
export default { height: 1000, elements: els };
