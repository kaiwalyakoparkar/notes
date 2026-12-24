// Lesson 4 story board: the CTO's two questions, the method, the answer.
const els = [{ type: 'title', text: 'Two questions from the CTO, one reproducible answer' }];
els.push({ type: 'box', x: 60, y: 180, w: 520, h: 150, color: 'blue', text: '"How many users can\none GPU serve?"', textColor: 'blue', size: 30 });
els.push({ type: 'box', x: 60, y: 380, w: 520, h: 150, color: 'red', text: '"What does one million\ntokens cost us?"', textColor: 'red', size: 30 });
els.push({ type: 'box', x: 700, y: 180, w: 520, h: 350, color: 'yellow', text: 'rent one GPU (~$0.30-0.80/h)\nvllm serve Qwen2.5-1.5B\n\nsweep: 3 workload shapes\n× concurrency 1 / 4 / 16 / 64\n= 12 runs, saved as files', textColor: 'yellow', size: 28 });
els.push({ type: 'arrow', x1: 585, y1: 255, x2: 695, y2: 300, color: 'blue' });
els.push({ type: 'arrow', x1: 585, y1: 455, x2: 695, y2: 410, color: 'red' });
els.push({ type: 'box', x: 1340, y: 180, w: 520, h: 350, color: 'green', text: 'for each shape:\n\nthe operating point\n(highest goodput that meets the SLO)\n\nreq/s per GPU at the SLO\n$ per 1M output tokens there', textColor: 'green', size: 27 });
els.push({ type: 'arrow', x1: 1225, y1: 355, x2: 1335, y2: 355, color: 'green' });
els.push({ type: 'line', x1: 60, y1: 600, x2: 1860, y2: 600, color: 'grey', dashed: true });
els.push({ type: 'text', x: 960, y: 660, align: 'center', size: 29, text: 'Before: nobody at Kettle has a number. After: a repo, a CSV, four charts and a table anyone can re-run.' });
els.push({ type: 'text', x: 960, y: 715, align: 'center', size: 26, color: 'grey', text: 'Predict first (bandwidth ceiling, KV pool), then measure, then compare. Write down the environment.' });
export default { height: 770, elements: els };
