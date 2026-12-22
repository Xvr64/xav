// Repeats the gesture that rarely loses the WebGL contexts on the Profile, one cold Chrome at a time:
//   node dev/context-loss-repro.mjs [runs=6] [origin,origin...]
// Several origins (a build before and after a change) take turns. They must already be serving.
// CONTEXT_OUT holds each run's Chrome log and results.jsonl; SETTLE is the wait before the first wheel.
import { launch, sleep } from './fable-cdp.mjs';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const runs = Number(process.argv[2] || 6);
const origins = (process.argv[3] || 'http://127.0.0.1:5291').split(',');
const out = resolve(process.env.CONTEXT_OUT || 'node_modules/.cache/context-loss');
mkdirSync(out, { recursive: true });
const PROBE = `sessionStorage.setItem('xh-creation-seen-v1','1');
window.__loss={events:[],frames:[],put:null};
{const p=CanvasRenderingContext2D.prototype,put=p.putImageData;let count=0;p.putImageData=function(...a){__loss.put={at:Math.round(performance.now()),count:++count,size:this.canvas.width+'x'+this.canvas.height,cpu:!!this.getContextAttributes().willReadFrequently};return put.apply(this,a)}}
for(const type of ['webglcontextlost','webglcontextrestored'])addEventListener(type,e=>__loss.events.push({type,at:Math.round(performance.now()),canvas:[...document.querySelectorAll('canvas')].indexOf(e.target),put:__loss.put}),true);
{let last=0;const f=t=>{if(last&&t-last>100)__loss.frames.push([Math.round(t),Math.round(t-last)]);last=t;requestAnimationFrame(f)};requestAnimationFrame(f)}`;

for (let run = 0; run < runs; run++) {
  const id = Date.now(), origin = origins[run % origins.length];
  const log = resolve(out, `chrome-${id}.log`);
  const c = await launch({ port: 9700 + (run % 50), width: 880, height: 896, profile: `context-loss-${id}`, args: ['--enable-logging', `--log-file=${log}`, '--v=0', ...(process.env.CHROME_ARGS?.split(' ') ?? [])] });
  const result = { id, origin };
  try {
    await c.desktop(880, 896, 1);
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
    await c.goto(origin + '/#introduction');
    await sleep(Number(process.env.SETTLE || 2500));
    const wheel = async () => { result.wheels = [...(result.wheels ?? []), await c.evaluate('Math.round(performance.now())')]; await c.wheel(400, 440, 450); };
    await wheel();
    await sleep(3600);
    await wheel();
    await sleep(2500);
    Object.assign(result, await c.evaluate('__loss'), { errors: c.errors });
    // Wait longer for a restore only when something was lost
    if (result.events.length) { await sleep(8000); Object.assign(result, await c.evaluate('__loss')); }
  } catch (error) { result.failed = String(error); }
  await c.close();
  try { result.log = readFileSync(log, 'utf8').split(/\r?\n/).filter((l) => /gpu|gl_|angle|d3d|dxgi|context|watchdog/i.test(l)).slice(0, 25); } catch { /* no log */ }
  appendFileSync(resolve(out, 'results.jsonl'), JSON.stringify(result) + '\n');
  console.log(JSON.stringify({ ...result, log: result.events?.length ? result.log : result.log?.length }));
}
