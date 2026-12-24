// RadixAttention: a radix tree of token prefixes, shared nodes, LRU eviction
const els = [
  { type: 'title', text: 'RadixAttention: one tree of prefixes, shared by every request' },
  // root
  { type: 'circle', cx: 160, cy: 470, d: 110, text: 'root', color: 'white', font: 'hand', size: 30 },
  // shared system prompt node
  { type: 'box', x: 300, y: 400, w: 380, h: 140, text: 'System prompt +\n20 tool schemas\n(6,000 tokens)', color: 'green', size: 26 },
  { type: 'arrow', x1: 215, y1: 470, x2: 300, y2: 470, color: 'white' },
  // branches: three agent sessions
  { type: 'box', x: 800, y: 170, w: 360, h: 110, text: 'session A: repo summary\n(1,500 tokens)', color: 'blue', size: 24 },
  { type: 'box', x: 800, y: 415, w: 360, h: 110, text: 'session B: repo summary\n(1,800 tokens)', color: 'purple', size: 24 },
  { type: 'box', x: 800, y: 660, w: 360, h: 110, text: 'support bot: FAQ\n(900 tokens)', color: 'orange', size: 24 },
  { type: 'arrow', x1: 680, y1: 440, x2: 800, y2: 225, color: 'green' },
  { type: 'arrow', x1: 680, y1: 470, x2: 800, y2: 470, color: 'green' },
  { type: 'arrow', x1: 680, y1: 500, x2: 800, y2: 715, color: 'green' },
  // leaves A
  { type: 'box', x: 1280, y: 130, w: 300, h: 80, text: 'A turn 1 + tool result', color: 'blue', size: 22 },
  { type: 'box', x: 1280, y: 240, w: 300, h: 80, text: 'A turn 2 (running)', color: 'blue', size: 22, fill: 'solid', fillColor: '#173a5c', textColor: 'white' },
  { type: 'arrow', x1: 1160, y1: 210, x2: 1280, y2: 170, color: 'blue' },
  { type: 'arrow', x1: 1160, y1: 240, x2: 1280, y2: 280, color: 'blue' },
  // leaves B
  { type: 'box', x: 1280, y: 430, w: 300, h: 80, text: 'B turn 1 (running)', color: 'purple', size: 22, fill: 'solid', fillColor: '#3a2a5c', textColor: 'white' },
  { type: 'arrow', x1: 1160, y1: 470, x2: 1280, y2: 470, color: 'purple' },
  // leaves support
  { type: 'box', x: 1280, y: 620, w: 300, h: 80, text: 'Q: "where is my order?"', color: 'orange', size: 22 },
  { type: 'box', x: 1280, y: 730, w: 300, h: 80, text: 'Q: "refund for shoes?"', color: 'grey', size: 22 },
  { type: 'arrow', x1: 1160, y1: 700, x2: 1280, y2: 660, color: 'orange' },
  { type: 'arrow', x1: 1160, y1: 730, x2: 1280, y2: 770, color: 'grey' },
  // legend / notes on the right
  { type: 'text', x: 1620, y: 270, text: 'filled =\nin use\n(locked)', color: 'white', size: 24 },
  { type: 'text', x: 1620, y: 770, text: 'oldest leaf,\nnot in use:\nevicted\nfirst (LRU)', color: 'grey', size: 24 },
  // explanation
  { type: 'text', x: 60, y: 880, text: 'Each edge holds the KV cache of its tokens. A new request walks the tree, reuses the longest matching path, and adds a leaf.', color: 'white', size: 26 },
  { type: 'text', x: 60, y: 925, text: 'The 6,000-token green node is stored ONCE for every session. Eviction removes leaves only, never a node that a running request uses.', color: 'green', size: 26 },
  { type: 'text', x: 60, y: 970, text: 'Kitchen: one master recipe book at the front, each table adds its own sticky notes; the oldest unused sticky notes go in the bin first.', color: 'grey', size: 25 },
];
export default { height: 1030, elements: els };
