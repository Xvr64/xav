// Loses the ocean's and the whales' WebGL contexts on purpose and photographs the page before,
// during and after, at 1440, 880 and 390 px on the cover (light blue), the Profile
// (navy), the Profile with its photos out (the whales' canvas is then only ever cleared) and Contact:
//   node dev/context-loss-verify.mjs [origin] [widths=1440,880,390] [sites=cover,introduction,photos,contact]
// Each canvas alone and both together (WEBGL_lose_context), then a real GPU process crash. On the last
// site a second crash follows: Chrome may then refuse the page its contexts for good.
// The origin must already be serving. CONTEXT_OUT receives the PNGs and verify-<widths>-<sites>.json;
// widths or sites given to separate processes can run side by side.
import { launch, sleep } from './fable-cdp.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const origin = process.argv[2] || 'http://127.0.0.1:5292';
const widths = (process.argv[3] || '1440,880,390').split(',').map(Number);
const sites = (process.argv[4] || 'cover,introduction,photos,contact').split(',');
const out = resolve(process.env.CONTEXT_OUT || 'node_modules/.cache/context-loss');
mkdirSync(out, { recursive: true });
const HEIGHT = { 1440: 900, 880: 896, 390: 844 };
const PROBE = `try{sessionStorage.setItem('xh-creation-seen-v1','1')}catch{/* about:blank */}
window.__loss={events:[],ext:new Map()};
{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...a){const c=get.call(this,type,...a);
if(c&&/webgl/.test(type)&&!__loss.ext.has(this))__loss.ext.set(this,c.getExtension('WEBGL_lose_context'));return c}}
for(const type of ['webglcontextlost','webglcontextrestored'])addEventListener(type,e=>__loss.events.push(type.slice(12)+':'+(e.target.dataset.whaleRenderer?'whales':'ocean')),true);
window.__canvas={ocean:()=>document.querySelector('[data-ascii-ocean]'),whales:()=>document.querySelector('[data-whale-renderer]')};`;

/** Colour of the frame: share of black pixels, mean colour, and ink (mean distance from the local water, so glyphs count). */
const MEASURE = (data) => `(async()=>{const i=await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob());
const c=new OffscreenCanvas(i.width,i.height),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);const d=x.getImageData(0,0,i.width,i.height).data;
let black=0,ink=0;const m=[0,0,0],n=d.length/4;
for(let p=0;p<d.length;p+=4){if(d[p]+d[p+1]+d[p+2]<6)black++;for(let k=0;k<3;k++)m[k]+=d[p+k];
if(p%(i.width*4)>=16)ink+=Math.abs(d[p+1]-d[p-15])}
return{black:+(black/n).toFixed(4),mean:m.map(v=>Math.round(v/n)),ink:+(ink/n).toFixed(2)}})()`;

const report = [];
for (const width of widths) {
  const port = 8000 + width + Math.max(0, ['cover', 'introduction', 'photos', 'contact'].indexOf(sites[0]));
  const c = await launch({ port, width, height: HEIGHT[width], profile: `context-verify-${port}-${Date.now()}` });
  try {
    if (width < 768) await c.mobile(width, HEIGHT[width], 2); else await c.desktop(width, HEIGHT[width], 1);
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
    const look = async (name) => {
      const { data } = await c.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(resolve(out, name + '.png'), Buffer.from(data, 'base64'));
      return c.evaluate(MEASURE(data));
    };
    for (const site of sites) {
      await c.goto('about:blank');
      await c.goto(`${origin}/${{ cover: '', photos: '#introduction' }[site] ?? '#' + site}`);
      for (let i = 0; i < 40 && !(await c.evaluate('__loss.ext.size===2')); i++) await sleep(200);
      await sleep(3000);
      if (site === 'photos') {
        await (width < 768 ? c.swipe(300) : c.wheel(400, width / 2, 450));
        for (let i = 0; i < 60 && !(await c.evaluate(`document.querySelector('[data-plates]')?.dataset.plates==='revealed'`)); i++) await sleep(200);
        await sleep(300);
      }
      for (const lose of [['ocean'], ['whales'], ['ocean', 'whales'], ['gpu crash'], ...(site === sites.at(-1) ? [['second gpu crash']] : [])]) {
        const row = { width, site, lose: lose.join('+') };
        if (site === 'photos') row.plates = await c.evaluate(`document.querySelector('[data-plates]')?.dataset.plates`);
        const name = `${width}-${site}-${row.lose.replace(/\W/g, '-')}`;
        await c.evaluate('__loss.events.length=0');
        row.before = await look(name + '-1-before');
        const crash = lose[0].endsWith('gpu crash');
        if (crash) {
          // The extension cannot say what a dead GPU process does: end it, and see what comes back alone
          const browser = new WebSocket((await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);
          await new Promise((r) => { browser.onopen = r; });
          browser.send(JSON.stringify({ id: 1, method: 'Browser.crashGpuProcess' }));
          await sleep(4000);
          browser.close();
        } else {
          await c.evaluate(`${JSON.stringify(lose)}.forEach(k=>__loss.ext.get(__canvas[k]()).loseContext())`);
          await sleep(400);
          row.during = await look(name + '-2-lost');
          row.hidden = await c.evaluate(`['ocean','whales'].filter(k=>getComputedStyle(__canvas[k]()).visibility==='hidden')`);
          await c.evaluate(`${JSON.stringify(lose)}.forEach(k=>__loss.ext.get(__canvas[k]()).restoreContext())`);
          await sleep(1300);
        }
        row.after = await look(name + '-3-restored');
        row.stillHidden = await c.evaluate(`['ocean','whales'].filter(k=>getComputedStyle(__canvas[k]()).visibility==='hidden')`);
        row.events = await c.evaluate('__loss.events');
        report.push(row);
        console.log(JSON.stringify(row));
      }
    }
    if (c.errors.length) console.log(width, 'errors', c.errors);
  } finally { await c.close(); }
}
writeFileSync(resolve(out, `verify-${widths.join("_")}-${sites.join("_")}.json`), JSON.stringify(report, null, 2));
