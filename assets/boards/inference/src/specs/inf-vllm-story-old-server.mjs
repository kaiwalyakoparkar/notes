// Lesson 5 story: Kettle Help on a simple Python server. Problem 1: reserved memory. Problem 2: the batch waits for its slowest answer.
const els = [{ type: 'title', text: 'Kettle Help on the old server: two ways it wasted the GPU' }];
// Panel 1: reserved notebooks
els.push({ type: 'text', x: 60, y: 150, text: 'Problem 1: every chat reserves a notebook for 4,096 tokens, but uses much less', color: 'red', size: 34 });
const X0 = 420, W = 1300;
const chats = [['chat 1', 600], ['chat 2', 300], ['chat 3', 1200], ['chat 4', 150]];
chats.forEach(([name, used], i) => {
  const y = 200 + i * 78;
  const u = Math.round(W * used / 4096);
  els.push({ type: 'text', x: 60, y: y + 28, text: `${name}: ${used.toLocaleString('en-US')} tokens`, color: 'grey', size: 26 });
  els.push({ type: 'box', x: X0, y, w: u, h: 56, color: 'blue', fill: 'solid', rounded: false, text: used >= 600 ? 'used' : '', size: 22 });
  els.push({ type: 'box', x: X0 + u, y, w: W - u, h: 56, color: 'grey', rounded: false, dashed: true, text: `reserved but empty (${Math.round(100 * (1 - used / 4096))}%)`, size: 22 });
});
els.push({ type: 'text', x: X0, y: 535, text: 'Example, Llama-3.1-8B: 4,096 x 128 KiB = 512 MiB reserved per chat. A 600-token chat uses 75 MiB. Waste: 85%.', color: 'red', size: 26 });
els.push({ type: 'line', x1: 40, y1: 590, x2: 1880, y2: 590, color: 'grey', dashed: true });
// Panel 2: static batch
els.push({ type: 'text', x: 60, y: 640, text: 'Problem 2: the batch of 4 leaves together, so short answers wait for the longest one', color: 'red', size: 34 });
const SX = 420, SW = 1100, MAX = 400;
const answers = [['"Opening hours?"', 20], ['"Refund for damaged items abroad?"', 400], ['"Track my order"', 80], ['"Change my email"', 150]];
answers.forEach(([q, n], i) => {
  const y = 690 + i * 72;
  const w = Math.round(SW * n / MAX);
  els.push({ type: 'text', x: 60, y: y + 26, text: q, color: 'grey', size: 22 });
  els.push({ type: 'box', x: SX, y, w, h: 52, color: 'green', fill: 'solid', rounded: false, text: n >= 80 ? `${n} tokens` : '', size: 22 });
  if (n < MAX) els.push({ type: 'box', x: SX + w, y, w: SW - w, h: 52, color: 'grey', rounded: false, dashed: true, text: `slot idle for ${MAX - n} steps`, size: 22 });
});
els.push({ type: 'box', x: 1590, y: 700, w: 270, h: 250, color: 'orange', text: 'Queue:\nnew chats\nwait until\nstep 400', size: 28 });
els.push({ type: 'arrow', x1: 1590, y1: 825, x2: SX + SW + 10, y2: 825, color: 'orange', dashed: true });
els.push({ type: 'text', x: 60, y: 1010, text: 'Kitchen: each guest gets a giant notebook "just in case", and a new table is seated only when the whole old table has finished.', color: 'white', size: 26 });
els.push({ type: 'text', x: 60, y: 1060, text: 'vLLM fixes problem 1 with PagedAttention and problem 2 with continuous batching.', color: 'green', size: 28 });
export default { height: 1120, elements: els };
