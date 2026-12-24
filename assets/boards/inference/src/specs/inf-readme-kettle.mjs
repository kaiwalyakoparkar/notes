// Home page story board: who Kettle is (the story) and the kitchen key (the pictures).
const els = [{ type: 'title', text: 'Meet Kettle: the story and the pictures' }];

// Left: the story
els.push({ type: 'text', x: 60, y: 160, text: 'The story: you join Kettle as its first inference engineer', color: 'blue', size: 32, bold: true });
els.push({ type: 'box', x: 60, y: 230, w: 260, h: 110, text: 'Users\n(support + coders)', color: 'blue', fill: 'solid' });
els.push({ type: 'box', x: 430, y: 200, w: 300, h: 80, text: 'Kettle Help\nsupport chatbot', color: 'yellow', fill: 'solid', size: 26 });
els.push({ type: 'box', x: 430, y: 300, w: 300, h: 80, text: 'Kettle Agent\ncoding agent', color: 'yellow', fill: 'solid', size: 26 });
els.push({ type: 'arrow', x1: 320, y1: 270, x2: 425, y2: 240 });
els.push({ type: 'arrow', x1: 320, y1: 300, x2: 425, y2: 340 });
els.push({ type: 'box', x: 840, y: 230, w: 260, h: 110, text: 'Kettle\'s own GPUs\n(the kitchen)', color: 'red', fill: 'solid' });
els.push({ type: 'arrow', x1: 730, y1: 240, x2: 835, y2: 270 });
els.push({ type: 'arrow', x1: 730, y1: 340, x2: 835, y2: 305 });
const beats = [
  '1:  "Kettle is slow!"  →  measure it',
  '2:  128k context, only 3 users fit  →  KV cache',
  '5:  memory wasted, users queue  →  vLLM',
  '7:  same 8k prompt every turn  →  prefix caching',
  '11:  Black Friday rush  →  the gateway',
  '12:  3 a.m. page  →  dashboards',
  '13:  a 70B model that does not fit  →  multi-GPU',
];
els.push({ type: 'text', x: 60, y: 430, text: 'Each lesson starts with a problem at Kettle and ends when you fix it:', size: 28 });
beats.forEach((b, i) => els.push({ type: 'text', x: 80, y: 490 + i * 52, text: 'Lesson ' + b, size: 27, color: 'grey' }));

// Divider
els.push({ type: 'line', x1: 1180, y1: 150, x2: 1180, y2: 880, color: 'grey', dashed: true });

// Right: the kitchen key
els.push({ type: 'text', x: 1240, y: 160, text: 'The pictures: a restaurant kitchen', color: 'green', size: 32, bold: true });
const key = [
  ['chef', 'GPU cores (fast maths)', 'orange'],
  ['pantry shelf', 'HBM / VRAM (GPU memory)', 'pink'],
  ['walk to the pantry', 'memory bandwidth', 'pink'],
  ['recipe book', 'model weights (one copy)', 'purple'],
  ['guest\'s notebook', 'that request\'s KV cache', 'teal'],
  ['dinner rush', 'traffic spike', 'red'],
];
key.forEach(([k, v, c], i) => {
  const y = 215 + i * 108;
  els.push({ type: 'box', x: 1240, y, w: 270, h: 78, text: k, color: c, fill: 'solid', size: 27 });
  els.push({ type: 'arrow', x1: 1515, y1: y + 39, x2: 1570, y2: y + 39 });
  els.push({ type: 'text', x: 1585, y: y + 39, text: v, size: 25 });
});
export default { height: 900, elements: els };
