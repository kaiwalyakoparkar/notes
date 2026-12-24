// Board renderer: hand-drawn style PNGs that match the other boards in assets/boards/ai.
// Usage:  node render.mjs specs/<name>.mjs [more specs...]   (or no args = render all specs)
// Output: ../<name>.png  (1920 px wide, black background)
// Spec format: see README.md next to this file.
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const tmp = join(here, '.tmp');
mkdirSync(tmp, { recursive: true });

const page = (spec) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Hand;src:url(vendor/Virgil.woff2)}
@font-face{font-family:Clean;font-weight:500;src:url(vendor/Nunito-500.woff2)}
@font-face{font-family:Clean;font-weight:700;src:url(vendor/Nunito-700.woff2)}
html,body{margin:0;background:#000;overflow:hidden}
</style><script src="vendor/rough.js"></script></head><body>
<svg id="s" xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}"></svg>
<script>
const spec=${JSON.stringify(spec)};
const C={yellow:'#ffe34d',blue:'#5cb8ff',green:'#7ee36f',pink:'#ff6fb5',white:'#f1f1f1',orange:'#ffa94d',purple:'#c29bff',red:'#ff6b6b',grey:'#8a8a8a',teal:'#3fe0d0'};
const col=c=>C[c]||c||C.white;
const svg=document.getElementById('s');const rc=rough.svg(svg);const NS='http://www.w3.org/2000/svg';
let seed=7;const o=(e,extra={})=>({seed:seed++,roughness:e.roughness??1.1,bowing:1,strokeWidth:e.stroke??2.5,stroke:col(e.color),...extra});
function txt(e,x,y,anchor){
  const lines=String(e.text).split('\\n');const size=e.size||30;const font=e.font==='hand'?'Hand':'Clean';
  const t=document.createElementNS(NS,'text');t.setAttribute('font-family',font);t.setAttribute('font-size',size);
  t.setAttribute('font-weight',e.bold?700:500);t.setAttribute('fill',col(e.textColor||e.color));t.setAttribute('text-anchor',anchor);
  const lh=size*1.3;const y0=y-(lines.length-1)*lh/2;
  lines.forEach((l,i)=>{const s=document.createElementNS(NS,'tspan');s.setAttribute('x',x);s.setAttribute('y',y0+i*lh);s.setAttribute('dominant-baseline','middle');s.textContent=l;t.appendChild(s)});
  svg.appendChild(t);
}
const fillOpt=e=>e.fill?{fill:col(e.fillColor||e.color),fillStyle:e.fill==='solid'?'solid':'hachure',hachureGap:e.hachureGap||9,fillWeight:1.6}:{};
function rbox(e){const r=e.rounded===false?0:Math.min(22,e.w/6,e.h/4);const{x,y,w,h}=e;
  return 'M'+(x+r)+' '+y+' L'+(x+w-r)+' '+y+' Q'+(x+w)+' '+y+' '+(x+w)+' '+(y+r)+' L'+(x+w)+' '+(y+h-r)+' Q'+(x+w)+' '+(y+h)+' '+(x+w-r)+' '+(y+h)+' L'+(x+r)+' '+(y+h)+' Q'+x+' '+(y+h)+' '+x+' '+(y+h-r)+' L'+x+' '+(y+r)+' Q'+x+' '+y+' '+(x+r)+' '+y+' Z'}
function head(x1,y1,x2,y2,e){const a=Math.atan2(y2-y1,x2-x1),L=20,s=0.45;
  svg.appendChild(rc.linearPath([[x2-L*Math.cos(a-s),y2-L*Math.sin(a-s)],[x2,y2],[x2-L*Math.cos(a+s),y2-L*Math.sin(a+s)]],o(e)))}
const draw={
  title:e=>txt({...e,font:'hand',size:e.size||56,color:e.color||'yellow'},spec.width/2,e.y||70,'middle'),
  text:e=>txt({...e,font:e.font||'clean'},e.x,e.y,e.align==='center'?'middle':e.align==='right'?'end':'start'),
  box:e=>{svg.appendChild(rc.path(rbox(e),o(e,fillOpt(e))));if(e.text!=null)txt({...e,font:e.font||'clean'},e.x+e.w/2,e.y+e.h/2,'middle')},
  circle:e=>{svg.appendChild(rc.circle(e.cx,e.cy,e.d,o(e,fillOpt(e))));if(e.text!=null)txt({...e,font:e.font||'clean'},e.cx,e.cy,'middle')},
  line:e=>svg.appendChild(rc.line(e.x1,e.y1,e.x2,e.y2,o(e,e.dashed?{strokeLineDash:[14,10]}:{}))),
  arrow:e=>{const d=e.dashed?{strokeLineDash:[12,9]}:{};
    if(e.via){svg.appendChild(rc.curve([[e.x1,e.y1],e.via,[e.x2,e.y2]],o(e,d)));head(e.via[0],e.via[1],e.x2,e.y2,e);if(e.both)head(e.via[0],e.via[1],e.x1,e.y1,e)}
    else{svg.appendChild(rc.line(e.x1,e.y1,e.x2,e.y2,o(e,d)));head(e.x1,e.y1,e.x2,e.y2,e);if(e.both)head(e.x2,e.y2,e.x1,e.y1,e)}
    if(e.label!=null){const mx=e.via?(e.x1+2*e.via[0]+e.x2)/4:(e.x1+e.x2)/2,my=e.via?(e.y1+2*e.via[1]+e.y2)/4:(e.y1+e.y2)/2;const lx=e.lx??mx,ly=e.ly??(my-24);txt({...e,text:e.label,font:e.font||'hand',size:e.size||26,color:e.textColor||e.color},lx,ly,'middle')}},
};
document.fonts.ready.then(()=>{for(const e of spec.elements){if(!draw[e.type])throw new Error('unknown type '+e.type);draw[e.type](e)}});
</script></body></html>`;

const args = process.argv.slice(2);
const files = args.length ? args.map((a) => resolve(a)) : readdirSync(join(here, 'specs')).filter((f) => f.endsWith('.mjs')).map((f) => join(here, 'specs', f));
for (const f of files) {
  const spec = { width: 1920, ...(await import(pathToFileURL(f).href + '?t=' + Date.now())).default };
  if (!spec.height || !Array.isArray(spec.elements)) throw new Error(`${f}: needs height and elements`);
  const name = basename(f, '.mjs');
  const html = join(here, `.tmp-${name}.html`); // must sit next to vendor/ for relative font URLs
  writeFileSync(html, page(spec));
  const out = join(here, '..', `${name}.png`);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', `--window-size=${spec.width},${spec.height}`, '--virtual-time-budget=4000', `--screenshot=${out}`, pathToFileURL(html).href], { stdio: 'ignore' });
  execFileSync('/bin/mv', [html, join(tmp, basename(html))]); // keep src/ clean; .tmp/ is gitignored
  console.log('wrote', out);
}
