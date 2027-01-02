// One moment as a filmstrip: N frames at exact times on the moment's own clock (moments.ts,
// registerFilm), on the real page, laid out as one contact sheet per width. Stills judge a motion's
// composition and rhythm; they say nothing about its frame pacing.
//   node dev/phase2.mjs film <skin|breach|instrument|ship|song|shoal> [widths=1440,390] [frames=12] [from=0] [to=duration]
import { browser, jpg, out, server } from './phase2-lib.mjs';
import { launch, sleep } from './fable-cdp.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const VIEWS = { 1440: { width: 1440, height: 900 }, 768: { width: 768, height: 1024, touch: true }, 390: { width: 390, height: 844, touch: true }, 320: { width: 320, height: 740, touch: true } };

export default async function film() {
  const moment = process.argv[3];
  const widths = (process.argv[4] || '1440,390').split(',');
  const frames = Number(process.argv[5] || 12);
  assert.ok(moment, 'name a moment (moments.ts)');
  await server('after');
  for (const w of widths) {
    const view = VIEWS[w];
    assert.ok(view, `no viewport for ${w}`);
    const c = await browser({ ...view, path: `/?moments=${moment}` });
    try {
      const has = `window.__moments?.['${moment}']`;
      // Moments load with their chapter: go to it first, then wait for its clock
      const chapter = { skin: 'work', breach: 'contact', instrument: 'interests', ship: 'experience', song: 'languages', shoal: 'skills' }[moment];
      const arrive = `(()=>{const e=document.getElementById('${chapter}');scrollTo(0,Math.round(e.getBoundingClientRect().top+scrollY));})()`;
      for (let i = 0; i < 60 && !(await c.evaluate(`!!${has}`)); i++) { if (i % 10 === 0) await c.evaluate(arrive); await sleep(250); }
      assert.equal(await c.evaluate(`!!${has}`), true, `${moment} never registered a film: ${JSON.stringify(c.errors)}`);
      await c.evaluate(arrive);
      await sleep(3000);
      const duration = await c.evaluate(`${has}.duration`);
      const from = Number(process.argv[6] ?? 0), to = Number(process.argv[7] ?? duration);
      const cells = [];
      for (let k = 0; k < frames; k++) {
        const t = from + ((to - from) * k) / Math.max(1, frames - 1);
        await c.evaluate(`${has}.seek(${t})`);
        await sleep(650);
        cells.push({ t, file: await jpg(c, `film/${moment}-${w}/${String(k).padStart(2, '0')}`, 80) });
      }
      await c.evaluate(`${has}.seek(null)`);
      console.log('FILM', moment, w, 'errors', JSON.stringify(c.errors));
      await sheet(cells, view, `film/${moment}-${w}`);
    } finally { await c.close(); }
  }
}

/** The frames on one page, each with its second, photographed by the browser itself. */
async function sheet(cells, view, name) {
  const wide = view.width > view.height;
  const cols = wide ? 3 : 6, cellW = wide ? 640 : 300, cellH = Math.round((cellW * view.height) / view.width);
  const html = `<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(${cols},${cellW}px);gap:6px;font:14px monospace">${cells
    .map(({ t, file }) => `<div style="position:relative"><img style="display:block;width:${cellW}px;height:${cellH}px" src="data:image/jpeg;base64,${readFileSync(file).toString('base64')}"><b style="position:absolute;left:6px;bottom:6px;color:#fff;background:#000a;padding:2px 5px">${t.toFixed(2)}s</b></div>`).join('')}`;
  const width = cols * (cellW + 6), height = Math.ceil(cells.length / cols) * (cellH + 6);
  // By process, not by chance: films made side by side must not photograph each other's sheet
  const c = await launch({ port: 9760 + (process.pid % 90), profile: `film-${Date.now()}` });
  try {
    await c.desktop(width, height);
    const file = resolve(out, name + '.html');
    mkdirSync(resolve(file, '..'), { recursive: true });
    writeFileSync(file, html);
    await c.goto('file://' + file);
    await sleep(300);
    console.log('SHEET', await jpg(c, name, 82));
  } finally { await c.close(); }
}
