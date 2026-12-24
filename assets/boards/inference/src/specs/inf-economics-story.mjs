// Lesson 18 story: the CFO's two questions, and the numbers that answer them.
const els = [
  { type: 'title', text: 'The CFO asks: what does one Kettle Agent task cost?' },
  { type: 'box', x: 60, y: 140, w: 860, h: 150, color: 'blue', text: '"What does ONE Kettle Agent task cost?"\n"And why did the bill jump when the team\nconnected more MCP servers?"', size: 26 },
  { type: 'box', x: 1000, y: 140, w: 860, h: 150, color: 'red', text: 'Your job in this lesson:\ntokens -> GPU-seconds -> dollars', size: 28, bold: true },
  { type: 'text', x: 60, y: 360, text: 'One 40-turn coding task (a medium bug fix):', color: 'white', size: 27, bold: true },
  { type: 'box', x: 60, y: 400, w: 420, h: 150, color: 'yellow', text: '~3.6M input tokens\n(re-read every turn)', size: 26 },
  { type: 'box', x: 520, y: 400, w: 420, h: 150, color: 'green', text: '24,000 output tokens\ninput : output = ~150 : 1', size: 26 },
  { type: 'box', x: 980, y: 400, w: 420, h: 150, color: 'red', fill: 'solid', text: 'Sonnet 5.5, no cache\n$7.46 per task', size: 26 },
  { type: 'box', x: 1440, y: 400, w: 420, h: 150, color: 'green', fill: 'solid', text: 'with prompt caching\n$0.99 per task', size: 26 },
  { type: 'text', x: 60, y: 620, text: 'The MCP surprise:', color: 'white', size: 27, bold: true },
  { type: 'box', x: 60, y: 660, w: 560, h: 150, color: 'purple', text: '20 MCP servers x 6 tools\nx ~350 tokens per tool', size: 26 },
  { type: 'arrow', x1: 630, y1: 735, x2: 720, y2: 735, color: 'grey' },
  { type: 'box', x: 730, y: 660, w: 560, h: 150, color: 'orange', fill: 'solid', text: '42,000 tokens\nbefore the user says "hello"', size: 27 },
  { type: 'arrow', x1: 1300, y1: 735, x2: 1390, y2: 735, color: 'grey' },
  { type: 'box', x: 1400, y: 660, w: 460, h: 150, color: 'red', text: 'sent again on\nEVERY turn', size: 28, bold: true },
  { type: 'text', x: 60, y: 880, text: 'Kitchen: every guest gets the full 120-page menu read aloud before each course, even the guests who always order soup.', color: 'white', size: 25 },
];
export default { height: 930, elements: els };
