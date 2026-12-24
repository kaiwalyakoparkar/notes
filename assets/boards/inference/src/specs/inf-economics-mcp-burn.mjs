// MCP token burn: tool schemas in every request -> GPU seconds -> dollars.
const els = [{ type: 'title', text: 'MCP token burn: tool schemas ride along on every turn' }];
const chain = [
  ['20 MCP servers\nx 6 tools\nx ~350 tokens', 'blue'],
  ['= 42,000 tokens\nin EVERY request', 'yellow'],
  ['70B model prefill:\n~8-17 H100-seconds\nper uncached turn', 'orange'],
  ['x 1M turns / day\n= ~96-192 H100s\nbusy all day', 'red'],
];
chain.forEach(([t, c], i) => {
  els.push({ type: 'box', x: 60 + i * 465, y: 160, w: 400, h: 170, color: c, text: t, size: 27 });
  if (i < 3) els.push({ type: 'arrow', x1: 462 + i * 465, y1: 245, x2: 523 + i * 465, y2: 245, color: 'grey' });
});
els.push({ type: 'text', x: 60, y: 380, text: 'Prefix cache hit: the prefill compute goes away, but the cost does not:', color: 'green', size: 28, bold: true });
els.push({ type: 'box', x: 60, y: 420, w: 860, h: 130, color: 'green', text: 'KV cache of the schemas: 42k x 320 KiB = ~13.8 GB\nof HBM per replica (BF16 KV, Llama-70B shape)', size: 25 });
els.push({ type: 'box', x: 1000, y: 420, w: 860, h: 130, color: 'green', text: 'every decode step re-reads it per request:\nbatch 32 on 4 x H100 = ~33 ms extra per step', size: 25 });
els.push({ type: 'text', x: 60, y: 610, text: 'On the API bill (Sonnet 5.5, Dec 2026): $0.084 per turn uncached, $0.0042 per turn cached, for the schemas alone.', color: 'yellow', size: 26 });
els.push({ type: 'line', x1: 60, y1: 660, x2: 1860, y2: 660, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 705, text: 'Fixes, in order of effort:', color: 'white', size: 28, bold: true });
const fixes = [['stable order,\ntools first\n(cache hits)', 'teal'], ['tool search /\nlazy loading\n(~85% fewer tokens)', 'purple'], ['shorter schemas,\nfewer params', 'blue'], ['scope servers\nper agent / task\n(MCP gateway)', 'orange'], ['route simple\nturns to a\nsmall model', 'pink']];
fixes.forEach(([t, c], i) => els.push({ type: 'box', x: 60 + i * 362, y: 740, w: 340, h: 150, color: c, text: t, size: 24 }));
els.push({ type: 'text', x: 60, y: 945, text: 'Kitchen: every order ticket staples the full 40-page menu of every supplier. The chef reads it each time.', color: 'white', size: 26 });
export default { height: 990, elements: els };
