// MHA vs GQA vs MQA vs MLA: how many K/V heads each token stores.
const els = [{ type: 'title', text: 'Fewer K/V heads, smaller notebook' }];
const cols = [
  { x: 40, name: 'MHA', ex: 'Llama 2 7B: 32 q, 32 kv heads', q: 8, kv: 8, c: 'red', note: 'every query head\nhas its own K/V', size: '512 KiB / token' },
  { x: 510, name: 'GQA', ex: 'Llama-3.1-8B: 32 q, 8 kv heads', q: 8, kv: 2, c: 'green', note: 'a group of query\nheads shares one K/V', size: '128 KiB / token' },
  { x: 980, name: 'MQA', ex: 'PaLM, Character.ai', q: 8, kv: 1, c: 'blue', note: 'all query heads\nshare one K/V', size: '1 head: ÷32 vs MHA' },
  { x: 1450, name: 'MLA', ex: 'DeepSeek-V3 (671B params)', q: 8, kv: 0, c: 'purple', note: 'store one small latent,\nrebuild K/V from it', size: '~69 KiB / token' },
];
for (const c of cols) {
  const cx = c.x + 215;
  els.push({ type: 'text', x: cx, y: 160, align: 'center', size: 48, font: 'hand', color: c.c, text: c.name });
  els.push({ type: 'text', x: cx, y: 200, align: 'center', size: 24, color: 'grey', text: c.ex });
  // query heads
  for (let i = 0; i < c.q; i++) els.push({ type: 'box', x: c.x + 20 + i * 50, y: 268, w: 40, h: 40, color: 'yellow', rounded: false });
  els.push({ type: 'text', x: cx, y: 245, align: 'center', size: 22, color: 'yellow', text: 'query heads' });
  if (c.kv > 0) {
    const n = c.kv, w = (400 - (n - 1) * 10) / n;
    for (let i = 0; i < n; i++) {
      const x = c.x + 20 + i * (w + 10);
      els.push({ type: 'box', x, y: 440, w, h: 60, color: c.c, fill: 'hachure', hachureGap: 10, rounded: false });
      // lines from query heads to this kv head
      const per = c.q / n;
      for (let j = 0; j < per; j++) {
        const qx = c.x + 40 + (i * per + j) * 50;
        els.push({ type: 'line', x1: qx, y1: 310, x2: x + w / 2, y2: 438, color: 'grey', stroke: 1.5 });
      }
    }
    els.push({ type: 'text', x: cx, y: 530, align: 'center', size: 22, color: c.c, text: `${n} K/V head${n > 1 ? 's' : ''} cached` });
  } else {
    els.push({ type: 'box', x: c.x + 120, y: 440, w: 190, h: 60, color: c.c, fill: 'hachure', hachureGap: 10, rounded: false });
    els.push({ type: 'arrow', x1: c.x + 215, y1: 438, x2: c.x + 215, y2: 312, color: 'grey', label: 'up-project', size: 22, lx: c.x + 320, ly: 380 });
    els.push({ type: 'text', x: cx, y: 530, align: 'center', size: 22, color: c.c, text: '1 latent (512 + 64) cached' });
  }
  els.push({ type: 'text', x: cx, y: 610, align: 'center', size: 26, color: 'white', text: c.note });
  els.push({ type: 'box', x: c.x + 40, y: 680, w: 350, h: 70, color: c.c, text: c.size, textColor: c.c, size: 28, bold: true });
}
els.push({ type: 'text', x: 960, y: 830, align: 'center', size: 30, color: 'white', text: 'Each step down cuts the KV cache. GQA with 8 KV heads instead of 64 makes Llama 70B cache 8× smaller.' });
els.push({ type: 'text', x: 960, y: 885, align: 'center', size: 26, color: 'grey', text: 'Drawing shows 8 query heads for clarity. Real models: Llama-3.1-8B has 32 query heads and 8 KV heads.' });
export default { height: 940, elements: els };
