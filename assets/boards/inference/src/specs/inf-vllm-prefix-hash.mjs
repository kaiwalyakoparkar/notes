// Lesson 5: prefix caching by chained block hashes; a changed first token breaks every later block
const els = [{ type: 'title', text: 'Prefix caching: each full block gets a hash that depends on everything before it' }];
const X0 = 330, BW = 250, GAP = 40;
const labels = ['sys 0-15', 'sys 16-31', 'tools 32-47', 'tools 48-63', 'question 64-79'];
function row(y, name, colors, marks, tags) {
  els.push({ type: 'text', x: 60, y: y + 45, text: name, color: 'grey', size: 26 });
  labels.forEach((l, i) => {
    const x = X0 + i * (BW + GAP);
    els.push({ type: 'box', x, y, w: BW, h: 90, color: colors[i], fill: 'solid', rounded: false, text: `${tags ? tags[i] : l}\nh${i}`, size: 24 });
    if (i > 0) els.push({ type: 'arrow', x1: x - GAP, y1: y + 45, x2: x - 2, y2: y + 45, color: 'grey' });
    if (marks) els.push({ type: 'text', x: x + BW / 2, y: y + 120, text: marks[i], color: marks[i] === 'hit' ? 'green' : 'red', size: 26, bold: true, align: 'center' });
  });
}
els.push({ type: 'text', x: 60, y: 150, text: 'hash(block i) = H( hash(block i-1), token IDs in block i, extra keys )', color: 'blue', size: 30 });
row(200, 'Request 1\n(fills cache)', ['green', 'green', 'teal', 'teal', 'yellow']);
row(370, 'Request 2\n(new question)', ['green', 'green', 'teal', 'teal', 'orange'], ['hit', 'hit', 'hit', 'hit', 'MISS -> stop']);
els.push({ type: 'text', x: X0, y: 540, text: 'Only tokens from 64 onward need prefill. The lookup stops at the first miss.', color: 'green', size: 26 });
els.push({ type: 'line', x1: 40, y1: 590, x2: 1880, y2: 590, color: 'grey', dashed: true });
row(630, 'Request 3\n(timestamp\nat the top)', ['red', 'red', 'red', 'red', 'red'], ['MISS', 'miss', 'miss', 'miss', 'miss'], ['14:03:27 + sys', 'sys 16-31', 'tools 32-47', 'tools 48-63', 'question 64-79']);
els.push({ type: 'text', x: X0, y: 800, text: 'One changed token in block 0 changes h0, and h0 is inside h1, h2, h3 ... so nothing matches.', color: 'red', size: 26 });
els.push({ type: 'text', x: 60, y: 870, text: 'Only full blocks are cached: a 1,000-token shared prefix -> 62 blocks x 16 = 992 tokens can hit, the last 8 are computed again.', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 920, text: 'Rule for Kettle and for every provider: stable content first, changing content last.', color: 'green', size: 28 });
export default { height: 980, elements: els };
