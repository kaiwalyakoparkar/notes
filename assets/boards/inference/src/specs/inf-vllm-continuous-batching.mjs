// Static batching vs continuous (iteration-level) batching on a 4-slot GPU
const C = { A: 'blue', B: 'green', C: 'pink', D: 'orange', E: 'purple', F: 'teal', G: 'yellow', H: 'red' };
const X0 = 300, CW = 108, CH = 52;
const els = [{ type: 'title', text: 'Static batching vs continuous batching (4 slots)' }];
function panel(y0, title, color, slots, steps, note) {
  els.push({ type: 'text', x: 60, y: y0, text: title, color, font: 'hand', size: 36 });
  for (let s = 0; s < 4; s++) {
    els.push({ type: 'text', x: 150, y: y0 + 70 + s * 64, text: `slot ${s + 1}`, color: 'grey', size: 24 });
    for (let t = 0; t < 14; t++) {
      const who = slots[s][t];
      const x = X0 + t * CW, y = y0 + 45 + s * 64;
      if (who === '.') els.push({ type: 'box', x, y, w: CW - 10, h: CH, color: '#444', rounded: false, text: 'idle', size: 18, textColor: '#777' });
      else if (who !== ' ') els.push({ type: 'box', x, y, w: CW - 10, h: CH, color: C[who], fill: 'solid', fillColor: '#111', rounded: false, text: who, size: 24 });
    }
  }
  els.push({ type: 'text', x: X0, y: y0 + 330, text: note, color, size: 26 });
}
// static: batch 1 = A3 B8 C5 D2, all slots wait until step 8; batch 2 = E4 F6 G3 H5, steps 9-14
const S = [
  'AAA.....EEEE..',
  'BBBBBBBBFFFFFF',
  'CCCCC...GGG...',
  'DD......HHHHH.',
];
// continuous: a free slot takes the next waiting request at the next step
const K = [
  'AAAFFFFFF     ',
  'BBBBBBBB      ',
  'CCCCCGGG      ',
  'DDEEEEHHHHH   ',
];
panel(150, 'Static: the batch leaves together', 'red', S, 14, 'Short requests finish, but their slot stays idle until the longest one ends. 8 requests take 14 steps.');
panel(560, 'Continuous (Orca, vLLM): schedule every step', 'green', K, 14, 'A slot frees -> the next waiting request joins at the next step. Same 8 requests take 11 steps. No slot is idle while a request waits.');
// step axis
for (let t = 0; t < 14; t++) els.push({ type: 'text', x: X0 + t * CW + 44, y: 975, text: String(t + 1), color: 'grey', size: 22, align: 'center' });
els.push({ type: 'text', x: X0 + 7 * CW, y: 1015, text: 'decode step (one token for every running request)', color: 'grey', size: 24, align: 'center' });
els.push({ type: 'text', x: 60, y: 1075, text: 'Output lengths: A=3, B=8, C=5, D=2, E=4, F=6, G=3, H=5 tokens. Kitchen: a free stove takes the next order now, not after the whole table is served.', color: 'white', size: 25 });
export default { height: 1130, elements: els };
