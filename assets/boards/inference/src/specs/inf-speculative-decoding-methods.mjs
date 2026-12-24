// Where do the draft tokens come from?
const els = [{ type: 'title', text: 'Five ways to get draft tokens' }];
const cards = [
  ['Draft model', 'green', 'a small LM of the same family\n(Llama-3.2-1B for 3.1-8B)', 'no training\nsame tokenizer needed', 'general text'],
  ['n-gram /\nprompt lookup', 'blue', 'copy the tokens that came\nafter the same n-gram\nin the prompt', 'no model, no GPU\nmemory, ~0 cost', 'code edits, RAG,\nsummaries, quotes'],
  ['Medusa heads', 'orange', 'extra output heads on the\ntarget: head i guesses\ntoken t+i', 'train the heads\n(target frozen)', 'one model to\ndeploy'],
  ['EAGLE / -2 / -3', 'pink', 'a 1-layer head that reads the\ntarget\'s hidden features and\ndrafts a TREE of tokens', 'train the head\n(hours of GPU)', 'best general\nspeedup today'],
  ['MTP', 'purple', 'modules trained WITH the\nmodel to predict t+2...\n(DeepSeek-V3)', 'comes with the\nmodel checkpoint', '2nd token accepted\n~85-90% (DeepSeek)'],
];
cards.forEach(([t, c, how, cost, best], i) => {
  const x = 60 + i * 366, w = 340;
  els.push({ type: 'box', x, y: 140, w, h: 110, text: t, color: c, font: 'hand', size: 32 });
  els.push({ type: 'text', x: x + w / 2, y: 340, text: how, color: 'white', size: 22, align: 'center' });
  els.push({ type: 'text', x: x + w / 2, y: 470, text: cost, color: 'grey', size: 22, align: 'center' });
  els.push({ type: 'text', x: x + w / 2, y: 570, text: best, color: c, size: 23, align: 'center' });
});
els.push({ type: 'line', x1: 60, y1: 640, x2: 1860, y2: 640, color: 'grey', dashed: true });
els.push({ type: 'text', x: 60, y: 690, text: 'All five use the SAME verify step: the target checks the drafts in one pass, and rejection sampling keeps the output exact.', color: 'yellow', size: 27 });
els.push({ type: 'text', x: 60, y: 740, text: 'vLLM --speculative-config "method":  draft_model · ngram · eagle · eagle3 · mtp · suffix   (Medusa: check your version)', color: 'white', size: 26 });
export default { height: 790, elements: els };
