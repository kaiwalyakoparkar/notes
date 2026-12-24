// PagedAttention: contiguous reservation vs paged blocks + block table.
const els = [{ type: 'title', text: 'PagedAttention: the KV cache as virtual memory pages' }];
els.push({ type: 'text', x: 60, y: 150, text: 'Before: reserve max length per request, contiguous', color: 'red', size: 28, bold: true });
const rowsA = [[5, 'A'], [3, 'B'], [7, 'C']];
rowsA.forEach(([used, n], r) => {
  for (let i = 0; i < 12; i++) els.push({ type: 'box', x: 60 + i * 66, y: 190 + r * 80, w: 58, h: 58, color: i < used ? 'red' : 'grey', fill: i < used ? 'hachure' : undefined, text: '' });
  els.push({ type: 'text', x: 870, y: 219 + r * 80, text: `req ${n}`, color: 'white', size: 24, font: 'hand' });
});
els.push({ type: 'text', x: 60, y: 465, text: 'grey = reserved, never used.\nPaper: only 20.4%-38.2% of KV memory held real tokens.', color: 'red', size: 24 });
els.push({ type: 'text', x: 1010, y: 150, text: 'vLLM: 16-token blocks anywhere + a block table', color: 'green', size: 28, bold: true });
// block table
els.push({ type: 'box', x: 1010, y: 190, w: 330, h: 230, color: 'yellow', text: 'block table\nreq A: 7, 2\nreq B: 4\nreq C: 0, 5', size: 26 });
// physical blocks grid
const owner = { 7: 'A', 2: 'A', 4: 'B', 0: 'C', 5: 'C' };
for (let i = 0; i < 8; i++) {
  const x = 1400 + (i % 4) * 115, y = 190 + Math.floor(i / 4) * 125;
  const o = owner[i];
  els.push({ type: 'box', x, y, w: 100, h: 105, color: o ? 'green' : 'grey', text: o ? `block ${i}\nreq ${o}` : `block ${i}\nfree`, size: 22, textColor: o ? 'white' : 'grey' });
}
els.push({ type: 'arrow', x1: 1340, y1: 300, x2: 1395, y2: 300, color: 'yellow' });
els.push({ type: 'text', x: 1010, y: 465, text: 'Waste only in the last block of each request.\nShared prefixes = shared blocks.', color: 'green', size: 24 });
els.push({ type: 'line', x1: 60, y1: 530, x2: 1860, y2: 530, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 580, text: 'Headline (SOSP 2023): 2-4x throughput at the same latency vs FasterTransformer and Orca.', color: 'yellow', size: 28 });
els.push({ type: 'text', x: 60, y: 630, text: 'Kitchen: stop giving each guest a whole shelf "in case". Give pages of a shared notebook, one at a time.', color: 'white', size: 26 });
export default { height: 680, elements: els };
