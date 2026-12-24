// Lesson 6 story: two new asks for Kettle
const els = [{ type: 'title', text: 'Two new asks for Kettle' }];
// Ask 1
els.push({ type: 'text', x: 60, y: 150, text: 'Ask 1: Kettle Agent tool calls must always be valid JSON', color: 'red', size: 32 });
els.push({ type: 'box', x: 60, y: 200, w: 840, h: 170, color: 'blue', text: 'Model output today:\nSure! Here is the JSON:\n{"tool": "run_tests", "args": {"path": "src/"', size: 26 });
els.push({ type: 'arrow', x1: 480, y1: 370, x2: 480, y2: 440, color: 'red' });
els.push({ type: 'box', x: 60, y: 440, w: 840, h: 90, color: 'red', fill: 'solid', text: 'json.loads() fails: extra words, missing closing braces', size: 26 });
els.push({ type: 'arrow', x1: 480, y1: 530, x2: 480, y2: 600, color: 'red' });
els.push({ type: 'box', x: 60, y: 600, w: 840, h: 110, color: 'orange', text: 'Retry the whole call: more time, more tokens,\nand the user watches the agent stall', size: 26 });
els.push({ type: 'arrow', x1: 60, y1: 655, x2: 60, y2: 290, via: [10, 470], color: 'orange', dashed: true });
els.push({ type: 'text', x: 60, y: 770, text: 'Fix in this lesson: constrained decoding (SGLang, xgrammar).\nThe engine can only pick tokens that keep the JSON valid.', color: 'green', size: 26 });
// Ask 2
els.push({ type: 'line', x1: 960, y1: 140, x2: 960, y2: 860, color: 'grey', dashed: true });
els.push({ type: 'text', x: 1020, y: 150, text: 'Ask 2: a privacy-focused customer wants Kettle on laptops', color: 'red', size: 32 });
els.push({ type: 'box', x: 1020, y: 200, w: 840, h: 170, color: 'teal', text: 'Laptop (Mac, unified memory)\nKettle runs a small local model\nNo prompt leaves the machine', size: 28 });
els.push({ type: 'box', x: 1020, y: 420, w: 400, h: 150, color: 'yellow', text: 'Which engine?\nWhich file format?\nHow fast?', size: 26 });
els.push({ type: 'box', x: 1460, y: 420, w: 400, h: 150, color: 'yellow', text: 'What about a\nquestion that is too\nhard or too long?', size: 26 });
els.push({ type: 'arrow', x1: 1220, y1: 370, x2: 1220, y2: 420, color: 'grey' });
els.push({ type: 'arrow', x1: 1660, y1: 370, x2: 1660, y2: 420, color: 'grey' });
els.push({ type: 'box', x: 1020, y: 620, w: 840, h: 110, color: 'green', text: 'Laptop mode: llama.cpp / Ollama / MLX with a GGUF or MLX file.\nCloud fallback (HTTP 424) only where the customer allows it.', size: 24 });
els.push({ type: 'text', x: 1020, y: 770, text: 'Same pattern as your own local0 router:\nlocal first, escalate with a reason you can measure.', color: 'green', size: 26 });
els.push({ type: 'text', x: 60, y: 900, text: 'Kitchen: ask 1 is a stencil that the cook must write through. Ask 2 is a home kitchen: a huge pantry, a slower walk, one cook.', color: 'grey', size: 26 });
export default { height: 960, elements: els };
