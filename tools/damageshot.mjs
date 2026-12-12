#!/usr/bin/env node
// Damage progression sheet: node tools/damageshot.mjs <tag> <attackerBot> <victimBot> [levels csv 0,0.25,0.45,0.7,0.95] [--w 960 --h 540] [--scale 0.5] [--cols 5] [--hits 6]
// Sets every part of the victim to the given damage fraction (hp and shader), plays 1.2 s so smoke/sparks/flicker emit, then screenshots.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ready, root } from './lib.mjs';
const args = process.argv.slice(2);
const [tag, A, B, LV] = args;
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const W = +opt('w', 960), H = +opt('h', 540), SCALE = +opt('scale', 0.5), COLS = +opt('cols', 5), HITS = +opt('hits', 6);
const CROP = opt('crop', '520,40,820,500').split(',').map(Number);
const levels = (LV && !LV.startsWith('--') ? LV : '0,0.25,0.45,0.7,0.95').split(',').map(Number);
const out = join(root, 'tools', 'shots'); mkdirSync(out, { recursive: true });
const { browser, page, logs } = await open(`scene=fight&seed=3&quality=high&difficulty=1&a=${A}&b=${B}`, W, H);
await ready(page);
await page.evaluate(() => { __bb.setTimeScale(0); __bb.skipTo('fight'); __bb.step(30); __bb.freeze(true); const s = __bb.scene(); s.gl.post.pulseChroma = () => {}; s.ai[1].paused = true; if (s.ai[0]) s.ai[0].paused = true; for (const e of document.querySelectorAll('.bb-vs, .bb-result')) e.remove(); });
const files = [];
for (const v of levels) {
  await page.evaluate(([v, HITS]) => {
    const s = __bb.scene(); const f = s.fighters[1];
    for (const k of Object.keys(f.hp)) { if (f.maxHp[k] > 0 && !f.detached[k]) { f.hp[k] = f.maxHp[k] * (1 - v); f.syncDamage(k); } }
    // scatter impacts over the body so the dent / scorch layers show what a real fight leaves behind
    f.bot.clearHits();
    for (let i = 0; i < Math.round(HITS * v * 2); i++) for (const slot of ['chest', 'head', 'core', 'arms', 'legs']) f.bot.hitPart(slot, 'both', 0.5 + 0.4 * v);
    const g = s.gl.render; s.gl.render = () => {}; for (let i = 0; i < 220; i++) __bb.step(1); s.gl.render = g; __bb.step(1);
  }, [v, HITS]);
  const fn = join(out, `${tag}_${String(Math.round(v * 100)).padStart(3, '0')}.png`);
  await page.screenshot({ path: fn }); files.push(fn);
}
const sheet = join(out, `${tag}_SHEET.png`);
spawnSync('python3', ['-I', '-c', `
from PIL import Image, ImageDraw
files=${JSON.stringify(files)}; lv=${JSON.stringify(levels)}; s=${SCALE}; cols=${COLS}
imgs=[Image.open(f).convert('RGB').crop(tuple(${JSON.stringify(CROP)})) for f in files]
imgs=[im.resize((int(im.width*s),int(im.height*s))) for im in imgs]
w,h=imgs[0].size; rows=(len(imgs)+cols-1)//cols
sh=Image.new('RGB',(cols*w,rows*h)); d=ImageDraw.Draw(sh)
for i,im in enumerate(imgs):
    x,y=(i%cols)*w,(i//cols)*h; sh.paste(im,(x,y)); d.text((x+4,y+3),'dmg %d%%'%int(lv[i]*100),fill=(255,220,90))
sh.save(${JSON.stringify(sheet)})
`]);
console.log('wrote', sheet);
if (logs.length) console.log('LOGS', logs.slice(0, 6).join('\n'));
await browser.close();
