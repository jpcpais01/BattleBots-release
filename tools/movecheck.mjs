#!/usr/bin/env node
// Close-up contact sheets of single moves on a passive partner, on a pinned camera shot (the AI brains are paused, the move is commanded directly).
//   node tools/movecheck.mjs <out-name> <moveId> [--n 12] [--every 3] [--start 2] [--who 0] [--shot side] [--cols 6] [--react 1]
// --react 1: the partner is hit by the move as usual; --react 0 keeps it still. Output: tools/shots/<out-name>_sheet.png
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { open, ready, root } from './lib.mjs';
const args = process.argv.slice(2);
const name = args[0], move = args[1];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const N = +opt('n', 12), EVERY = +opt('every', 3), START = +opt('start', 2), WHO = +opt('who', 0), SHOT = opt('shot', 'side'), COLS = +opt('cols', 6), SC = opt('scale', '0.5'), GAP = +opt('gap', 1.5);
const A = opt('a', 'kodiak'), B = opt('b', 'zephyr');
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
const { browser, page, logs } = await open(`scene=fight&a=${A}&b=${B}&seed=2&quality=low&difficulty=1`, 640, 360);
await ready(page, 120000);
await page.evaluate(() => __bb.setTimeScale(0));
await page.evaluate((shot) => { __bb.skipTo('fight'); const s = __bb.scene(); s.ai[0].paused = true; s.ai[1].paused = true; s.hud.setPhaseVisible(false); s.cam.bc.pin = shot; }, SHOT);
await page.evaluate(([g]) => { const s = __bb.scene(); const [a, b] = s.fighters; a.x = -g / 2; b.x = g / 2; a.z = b.z = 0; }, [GAP]);
await page.evaluate(() => __bb.step(50));
await page.evaluate(([who, move]) => { const s = __bb.scene(); s.fighters[who].input.move = move; }, [WHO, move]);
const files = [];
for (let k = 0; k < N; k++) {
  await page.evaluate((n) => __bb.step(n), k === 0 ? START : EVERY);
  const f = join(out, `${name}_${String(k).padStart(2, '0')}.png`);
  await page.screenshot({ path: f });
  files.push(f);
}
if (logs.length) console.log('LOGS', logs.slice(0, 4).join('\n'));
await browser.close();
spawnSync('python3', ['-c', `
from PIL import Image, ImageDraw
files = ${JSON.stringify(files)}
imgs=[Image.open(f).convert('RGB').crop((70,60,570,330)) for f in files]
s=${SC}
imgs=[im.resize((int(im.width*s),int(im.height*s))) for im in imgs]
w,h=imgs[0].size; cols=${COLS}; rows=(len(imgs)+cols-1)//cols
sheet=Image.new('RGB',(cols*w,rows*h)); d=ImageDraw.Draw(sheet)
for i,im in enumerate(imgs):
    x,y=(i%cols)*w,(i//cols)*h; sheet.paste(im,(x,y)); d.text((x+4,y+3),'t+%d'%(i*${EVERY}+${START}),fill=(255,220,90))
sheet.save(${JSON.stringify(join(out, '${name}_sheet.png'.replace('${name}', name)))})
`]);
console.log('ok');
