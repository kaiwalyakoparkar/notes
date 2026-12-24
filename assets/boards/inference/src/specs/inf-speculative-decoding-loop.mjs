// One speculative decoding step with a worked token example
const els = [{ type: 'title', text: 'One speculative step: draft 4, verify in 1 pass' }];
els.push({ type: 'text', x: 60, y: 150, text: 'context so far:  "Thanks for contacting support. Your order"', color: 'white', size: 28 });
// draft row
els.push({ type: 'text', x: 60, y: 235, text: '1. draft model\n(small, fast)', color: 'green', font: 'hand', size: 30 });
const toks = ['has', 'been', 'shipped', 'today'];
toks.forEach((t, i) => {
  els.push({ type: 'box', x: 380 + i * 250, y: 195, w: 200, h: 80, text: t, color: 'green', size: 30 });
  if (i) els.push({ type: 'arrow', x1: 330 + i * 250, y1: 235, x2: 378 + i * 250, y2: 235, color: 'green' });
});
els.push({ type: 'text', x: 1400, y: 235, text: '4 cheap passes,\none token each', color: 'grey', size: 24 });
// verify row
els.push({ type: 'text', x: 60, y: 400, text: '2. target model\n(big)', color: 'blue', font: 'hand', size: 30 });
els.push({ type: 'box', x: 380, y: 345, w: 1200, h: 110, text: 'ONE forward pass over all 4 draft positions at once (like a tiny prefill)', color: 'blue', size: 28, fill: 'hachure', hachureGap: 14, textColor: 'white' });
toks.forEach((t, i) => els.push({ type: 'arrow', x1: 480 + i * 250, y1: 278, x2: 480 + i * 250, y2: 343, color: 'grey' }));
els.push({ type: 'text', x: 1610, y: 400, text: 'cost ≈ 1 normal\ndecode step', color: 'grey', size: 24 });
// result row
els.push({ type: 'text', x: 60, y: 565, text: '3. compare\nposition by\nposition', color: 'yellow', font: 'hand', size: 30 });
const res = [['has', 'accept', 'green'], ['been', 'accept', 'green'], ['delivered', 'reject: use\ntarget token', 'red'], ['today', 'thrown away', 'grey']];
res.forEach(([t, s, c], i) => {
  els.push({ type: 'arrow', x1: 480 + i * 250, y1: 458, x2: 480 + i * 250, y2: 515, color: 'grey' });
  els.push({ type: 'box', x: 380 + i * 250, y: 518, w: 200, h: 80, text: t, color: c, size: 30 });
  els.push({ type: 'text', x: 480 + i * 250, y: 640, text: s, color: c, size: 24, align: 'center' });
});
els.push({ type: 'line', x1: 60, y1: 710, x2: 1860, y2: 710, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 760, text: 'Output of this step:  "has been delivered"  =  2 accepted + 1 correction  =  3 tokens for 1 big pass', color: 'yellow', size: 30, bold: true });
els.push({ type: 'text', x: 60, y: 815, text: 'If all 4 are accepted, the same pass also gives a 5th "bonus" token. Worst case: 0 accepted, you still get 1 token.', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 865, text: 'Kitchen: the junior chef preps 4 steps; the head chef checks all 4 in one glance and redoes the first wrong one.', color: 'grey', size: 26 });
export default { height: 920, elements: els };
