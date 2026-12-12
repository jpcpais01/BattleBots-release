#!/usr/bin/env node
// Stretcher-gag (or --stage victory) contact sheet: node tools/stretchshot.mjs <tag> <loserBot> <times csv (s)> [--winner kodiak] [--seed 2] [--gesture Peace] [--stage stretcher|victory] [--w 960 --h 540] [--cols 4] [--scale 0.5] [--pre js]
// Plays the stretcher stage deterministically (loop frozen) and screenshots at the given stage times.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ready, root } from './lib.mjs';
const args = process.argv.slice(2);
const [tag, LOSER, TIMES] = args;
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const W = +opt('w', 960), H = +opt('h', 540), COLS = +opt('cols', 4), SCALE = +opt('scale', 0.5), SEED = opt('seed', '2'), WIN = opt('winner', 'kodiak'), PRE = opt('pre', '');
const out = join(root, 'tools', 'shots'); mkdirSync(out, { recursive: true });
const { browser, page, logs } = await open(`scene=fight&seed=${SEED}&quality=high&difficulty=1&a=${WIN}&b=${LOSER}`, W, H);
await ready(page);
await page.evaluate(([pre, GEST, STAGE]) => {
  __bb.setTimeScale(0); __bb.skipTo('fight'); __bb.step(30); __bb.freeze(true);
  const s = __bb.scene(); s.gl.post.pulseChroma = () => {}; s.ai[1].paused = true; if (s.ai[0]) s.ai[0].paused = true;
  if (pre) eval(pre);
  __bb.scene().stretcher.forceGesture = GEST; __bb.skipTo(STAGE); __bb.step(1);
  for (const e of document.querySelectorAll('.bb-vs, .bb-result')) e.remove();
}, [PRE, opt('gesture', 'Peace'), opt('stage', 'stretcher')]);
const files = []; let cur = 0;
for (const T of TIMES.split(',').map(Number)) {
  const want = Math.round(T * 60);
  const n = Math.max(0, want - cur);
  // one scene render per sim step (camera smoothing / stage timers advance per render) but only the last one hits the GPU
  if (n) await page.evaluate((n) => { const g = __bb.scene().gl; const r = g.render; g.render = () => {}; for (let i = 0; i < n - 1; i++) __bb.step(1); g.render = r; __bb.step(1); }, n);
  cur = Math.max(cur, want);
  const fn = join(out, `${tag}_${String(Math.round(T * 100)).padStart(4, '0')}.png`);
  await page.screenshot({ path: fn }); files.push(fn);
}
const sheet = join(out, `${tag}_SHEET.png`);
spawnSync('python3', ['-I', '-c', `
from PIL import Image, ImageDraw
files=${JSON.stringify(files)}; times=${JSON.stringify(TIMES.split(',').map(Number))}; s=${SCALE}; cols=${COLS}
imgs=[Image.open(f).convert('RGB') for f in files]
imgs=[im.resize((int(im.width*s),int(im.height*s))) for im in imgs]
w,h=imgs[0].size; rows=(len(imgs)+cols-1)//cols
sh=Image.new('RGB',(cols*w,rows*h)); d=ImageDraw.Draw(sh)
for i,im in enumerate(imgs):
    x,y=(i%cols)*w,(i//cols)*h; sh.paste(im,(x,y)); d.text((x+4,y+3),'t=%.2f'%times[i],fill=(255,220,90))
sh.save(${JSON.stringify(sheet)})
`]);
console.log('wrote', sheet);
if (logs.length) console.log('LOGS', logs.slice(0, 6).join('\n'));
await browser.close();
