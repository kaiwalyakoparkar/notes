// Board renderer: clean diagram style (white background, pastel boxes, thin dark borders, straight lines).
// Usage:  node render.mjs specs/<name>.mjs [more specs...]   (or no args = render all specs)
// Output: ../<name>.png  (1920 px wide). Prints layout warnings (text overflow / overlap) per board.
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
html,body{margin:0;background:#fff;overflow:hidden}
</style></head><body>
<svg id="s" xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${spec.height}"></svg>
<pre id="warn"></pre>
<script>
const spec=${JSON.stringify(spec)};
const FONT='"Helvetica Neue", Helvetica, Arial, sans-serif';
// Named colours: fill = pastel shape fill, ink = readable text/line colour on white.
const T={
  blue:{fill:'#a3dcfa',ink:'#1565a8'}, yellow:{fill:'#fbe05a',ink:'#8a6a00'}, orange:{fill:'#fdbb7a',ink:'#b35400'},
  red:{fill:'#f98a63',ink:'#c0392b'}, pink:{fill:'#f9b4d0',ink:'#b8326e'}, green:{fill:'#b5e6a2',ink:'#2e7d32'},
  purple:{fill:'#d4c4fb',ink:'#6a3fb5'}, teal:{fill:'#9ee6dc',ink:'#00796b'}, grey:{fill:'#cdd3dc',ink:'#5f6368'},
  white:{fill:'#ffffff',ink:'#333333'},
};
const BORDER='#3a3a3a', LINE='#555555', TEXT='#222222', TITLE='#1f2937';
const cx=document.createElement('canvas').getContext('2d');
function rgb(c){cx.fillStyle='#000';cx.fillStyle=c;const v=cx.fillStyle;
  if(v[0]==='#')return[1,3,5].map(i=>parseInt(v.slice(i,i+2),16)).concat(1);
  const m=v.match(/[\\d.]+/g).map(Number);return[m[0],m[1],m[2],m[3]??1]}
const hex=a=>'#'+a.slice(0,3).map(x=>Math.round(Math.max(0,Math.min(255,x))).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const lum=a=>(0.2126*a[0]+0.7152*a[1]+0.0722*a[2])/255;
// Custom colours were picked for a black background: bright ones get darker for ink, dark ones lighter for fills.
function hsl(a){const[r,g,b]=a.map(x=>x/255),mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;let h=0,s=0;
  if(d){s=d/(1-Math.abs(2*l-1));h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h*=60;if(h<0)h+=360}return[h,s,l]}
function fromHsl(h,s,l){const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;
  const[r,g,b]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];return hex([r,g,b].map(v=>(v+m)*255))}
// Custom colours were picked for a black background: keep the hue, move lightness (dark ink, light fill).
function ink(c){if(!c)return TEXT;if(T[c])return T[c].ink;const[h,s,l]=hsl(rgb(c));return l<=0.4?hex(rgb(c)):fromHsl(h,Math.min(s,0.7),0.36)}
function fillOf(c){if(T[c])return T[c].fill;const a=rgb(c);const[h,s,l]=hsl(a);
  if(s<0.12)return l<0.2?'#ffffff':fromHsl(h,s,Math.max(l,0.85)); // black/grey knock-outs become white/light grey
  return fromHsl(h,Math.max(s,0.55),0.82)}
const lineInk=c=>(!c||c==='white'||c==='grey')?LINE:ink(c);
const textInk=c=>(!c||c==='white')?TEXT:c==='grey'?'#6b7280':ink(c);

const svg=document.getElementById('s');const NS='http://www.w3.org/2000/svg';
const el=(tag,attrs)=>{const n=document.createElementNS(NS,tag);for(const k in attrs)n.setAttribute(k,attrs[k]);svg.appendChild(n);return n};
const texts=[];
function txt(e,x,y,anchor,color,box){
  const lines=String(e.text).split('\\n');const size=(e.size||30)*0.92;
  const t=el('text',{'font-family':FONT,'font-size':size,'font-weight':e.bold||e.title?700:400,fill:color,'text-anchor':anchor});
  const lh=size*1.28;const y0=y-(lines.length-1)*lh/2;
  lines.forEach((l,i)=>{const s=document.createElementNS(NS,'tspan');s.setAttribute('x',x);s.setAttribute('y',y0+i*lh);s.setAttribute('dominant-baseline','middle');s.textContent=l;t.appendChild(s)});
  texts.push({node:t,box,text:String(e.text).slice(0,40)});
}
function arrowHead(x1,y1,x2,y2,color){const a=Math.atan2(y2-y1,x2-x1),L=16,s=0.42;
  el('path',{d:'M'+x2+' '+y2+' L'+(x2-L*Math.cos(a-s))+' '+(y2-L*Math.sin(a-s))+' L'+(x2-L*Math.cos(a+s))+' '+(y2-L*Math.sin(a+s))+' Z',fill:color})}
const dash=e=>e.dashed?{'stroke-dasharray':'10 7'}:{};
function shapeStyle(e){const filled=!!e.fill;const base=e.fillColor||e.color||'white';
  let f=fillOf(base);if(!filled&&base!=='white')f=hex(mix(rgb(f),[255,255,255],0.6)); // outline boxes get a light tint
  return{fill:f,stroke:filled||base==='white'?BORDER:ink(base),'stroke-width':1.6}}
function inBoxText(e){return e.textColor&&e.textColor!=='white'?ink(e.textColor):TEXT}
const draw={
  title:e=>txt({...e,size:e.size||52,title:true},spec.width/2,e.y||70,'middle',TITLE),
  text:e=>txt(e,e.x,e.y,e.align==='center'?'middle':e.align==='right'?'end':'start',textInk(e.textColor||e.color)),
  box:e=>{const r=e.rounded===false?0:Math.min(10,e.w/6,e.h/4);
    el('rect',{x:e.x,y:e.y,width:e.w,height:e.h,rx:r,...shapeStyle(e),...dash(e)});
    if(e.text!=null)txt(e,e.x+e.w/2,e.y+e.h/2,'middle',inBoxText(e),e)},
  circle:e=>{el('circle',{cx:e.cx,cy:e.cy,r:e.d/2,...shapeStyle(e),...dash(e)});
    if(e.text!=null)txt(e,e.cx,e.cy,'middle',inBoxText(e),{x:e.cx-e.d/2,y:e.cy-e.d/2,w:e.d,h:e.d})},
  line:e=>el('line',{x1:e.x1,y1:e.y1,x2:e.x2,y2:e.y2,stroke:e.color==='grey'?'#9aa0a6':lineInk(e.color),'stroke-width':e.color==='grey'?1.4:1.8,...dash(e)}),
  arrow:e=>{const c=lineInk(e.color);const st={stroke:c,'stroke-width':1.8,fill:'none',...dash(e)};
    if(e.via){const[vx,vy]=e.via;el('path',{d:'M'+e.x1+' '+e.y1+' Q'+(2*vx-(e.x1+e.x2)/2)+' '+(2*vy-(e.y1+e.y2)/2)+' '+e.x2+' '+e.y2,...st});arrowHead(vx,vy,e.x2,e.y2,c);if(e.both)arrowHead(vx,vy,e.x1,e.y1,c)}
    else{el('line',{x1:e.x1,y1:e.y1,x2:e.x2,y2:e.y2,...st});arrowHead(e.x1,e.y1,e.x2,e.y2,c);if(e.both)arrowHead(e.x2,e.y2,e.x1,e.y1,c)}
    if(e.label!=null){const mx=e.via?(e.x1+2*e.via[0]+e.x2)/4:(e.x1+e.x2)/2,my=e.via?(e.y1+2*e.via[1]+e.y2)/4:(e.y1+e.y2)/2;
      txt({...e,text:e.label,size:e.size||26},e.lx??mx,e.ly??(my-22),'middle',e.textColor?textInk(e.textColor):TEXT)}},
};
for(const e of spec.elements){if(!draw[e.type])throw new Error('unknown type '+e.type);draw[e.type](e)}
// Layout check: text outside its box or the canvas, and text on text.
const W=[];const bb=texts.map(t=>({...t,b:t.node.getBBox()}));
for(const t of bb){const b=t.b;
  if(b.x<0||b.y<0||b.x+b.width>spec.width||b.y+b.height>spec.height)W.push('off-canvas: '+t.text);
  if(t.box&&(b.width>t.box.w-6||b.height>t.box.h+4))W.push('overflows box ('+Math.round(b.width)+'>'+t.box.w+'): '+t.text)}
for(let i=0;i<bb.length;i++)for(let j=i+1;j<bb.length;j++){const a=bb[i].b,c=bb[j].b;
  const ox=Math.min(a.x+a.width,c.x+c.width)-Math.max(a.x,c.x),oy=Math.min(a.y+a.height,c.y+c.height)-Math.max(a.y,c.y);
  if(ox>4&&oy>4)W.push('text overlap: "'+bb[i].text+'" / "'+bb[j].text+'"')}
document.getElementById('warn').textContent=JSON.stringify(W);
</script></body></html>`;

const args = process.argv.slice(2);
const files = args.length ? args.map((a) => resolve(a)) : readdirSync(join(here, 'specs')).filter((f) => f.endsWith('.mjs')).map((f) => join(here, 'specs', f));
const flags = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--virtual-time-budget=2000'];
// ponytail: one retry, headless Chrome sometimes fails to start when run many times in a row
const run = (args, opts) => { try { return execFileSync(CHROME, args, opts); } catch { return execFileSync(CHROME, args, opts); } };
for (const f of files) {
  const spec = { width: 1920, ...(await import(pathToFileURL(f).href + '?t=' + Date.now())).default };
  if (!spec.height || !Array.isArray(spec.elements)) throw new Error(`${f}: needs height and elements`);
  const name = basename(f, '.mjs');
  const html = join(tmp, `${name}.html`);
  writeFileSync(html, page(spec));
  const out = join(here, '..', `${name}.png`);
  run([...flags, `--window-size=${spec.width},${spec.height}`, `--screenshot=${out}`, pathToFileURL(html).href], { stdio: 'ignore' });
  const dom = run([...flags, '--dump-dom', pathToFileURL(html).href], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  const warn = JSON.parse((dom.match(/<pre id="warn">([\s\S]*?)<\/pre>/) || [, '[]'])[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>') || '[]');
  console.log(`${warn.length ? 'WARN' : 'ok  '} ${name}${warn.length ? '\n  - ' + warn.join('\n  - ') : ''}`);
}
