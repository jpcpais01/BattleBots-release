#!/usr/bin/env node
// Fixed side-camera contact sheets of moves on a passive dummy.
// node tools/moveshot.mjs <tag> <a> <b> <moves csv> [--every 3] [--n 12] [--dist 1.6] [--cam x,y,z,tx,ty,tz] [--crop x,y,w,h] [--cols 4] [--scale 0.5] [--pre js] [--w 960 --h 540] [--quality high]
// move syntax: move id (startMove) | press:jab|heavy|kick|special:fwd:side | js:<code with s,f,o in scope>
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ready, root } from './lib.mjs';
const args = process.argv.slice(2);
const [tag, A, B, MOVESL] = args;
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const EVERY = +opt('every', 3), N = +opt('n', 12), DIST = +opt('dist', 1.6), COLS = +opt('cols', 4), SCALE = +opt('scale', 0.5), PRE = opt('pre', '');
const CAM = opt('cam', '0,1.35,4.0,0,1.15,0'), CROP = opt('crop', '170,40,620,480'), W = +opt('w', 960), H = +opt('h', 540), Q = opt('quality', 'high');
const out = join(root, 'tools', 'shots'); mkdirSync(out, { recursive: true });
const { browser, page, logs } = await open(`scene=fight&seed=2&quality=${Q}&difficulty=1&a=${A}&b=${B}`, W, H);
await ready(page);
await page.evaluate(() => { __bb.setTimeScale(0); __bb.skipTo('fight'); __bb.freeze(true); const s = __bb.scene(); s.gl.post.pulseChroma = () => {}; s.ai[1].paused = true; if (s.ai[0]) s.ai[0].paused = true; s.hud.setPhaseVisible(false); s.controls.setVisible(false); });
await page.evaluate((cam) => { const s = __bb.scene(); if (cam === 'game') return; const c = cam.split(',').map(Number); s.cam.update = () => { s.camera.position.set(c[0], c[1], c[2]); s.camera.lookAt(c[3], c[4], c[5]); s.camera.fov = 40; s.camera.updateProjectionMatrix(); }; }, CAM);
for (const mv of MOVESL.split(',')) {
  await page.evaluate(([mv, dist, pre]) => {
    const s = __bb.scene(); const f = s.fighters[0], o = s.fighters[1];
    f.reset(-dist / 2, 0, Math.PI / 2); o.reset(dist / 2, 0, -Math.PI / 2);
    for (const x of s.fighters) { x.energy = x.energyMax; x.specialCd = 0; x.poise = x.poiseMax; }
    if (pre) eval(pre);
    __bb.step(24);
    if (mv.startsWith('press:')) { const [_, k, fwd, side] = mv.split(':'); f.input.fwd = +(fwd || 0); f.input.side = +(side || 0); f.input['press' + k[0].toUpperCase() + k.slice(1)] = true; }
    else if (mv.startsWith('js:')) eval(mv.slice(3));
    else f.startMove(mv);
  }, [mv, DIST, PRE]);
  const files = [];
  for (let k = 0; k < N; k++) {
    await page.evaluate((n) => __bb.step(n), k === 0 ? 1 : EVERY);
    const fn = join(out, `${tag}_${mv.replace(/[^a-zA-Z0-9]/g, '')}_${String(k).padStart(2, '0')}.png`);
    await page.screenshot({ path: fn }); files.push(fn);
  }
  const st = await page.evaluate(() => __bb.scene().fighters.map((f) => `${f.state}/${f.runner.cm?.def.id ?? '-'}`).join(' '));
  console.log(mv, st, 'hits', await page.evaluate(() => __bb.getState().details.hits));
  const sheet = join(out, `${tag}_${mv.replace(/[^a-zA-Z0-9]/g, '')}_SHEET.png`);
  spawnSync('python3', ['-I', '-c', `
import sys
from PIL import Image, ImageDraw
files=${JSON.stringify(files)}; cx,cy,cw,ch=${CROP.split(',').map(Number).join(',')}; s=${SCALE}; cols=${COLS}
imgs=[Image.open(f).convert('RGB').crop((cx,cy,cx+cw,cy+ch)) for f in files]
imgs=[im.resize((int(im.width*s),int(im.height*s))) for im in imgs]
w,h=imgs[0].size; rows=(len(imgs)+cols-1)//cols
sh=Image.new('RGB',(cols*w,rows*h)); d=ImageDraw.Draw(sh)
for i,im in enumerate(imgs):
    x,y=(i%cols)*w,(i//cols)*h; sh.paste(im,(x,y)); d.text((x+4,y+3),'f%d'%(1+max(0,i-0)*${EVERY}-(${EVERY}-1 if i>0 else 0)),fill=(255,220,90))
sh.save(${JSON.stringify(sheet)})
`]);
  console.log('wrote', sheet);
}
if (logs.length) console.log('LOGS', logs.slice(0, 6).join('\n'));
await browser.close();
