#!/usr/bin/env node
// Contact sheet of one part special with its FX, on a free camera that follows the pair. Brains are paused, the special is commanded directly.
//   SHOTS_PORT=5771 node tools/specialsheet.mjs <name> --move sp_piston [--a kodiak] [--b zephyr] [--gap 1.8] [--n 12] [--every 3] [--start 0]
//        [--az 90] [--dist 7] [--fov 24] [--look 1.2] [--cols 4] [--cell 420] [--aspect 1.5] [--quality low|high] [--w 1200 --h 800] [--pre "js"]
//        [--hold 0] [--ownB "js"]
// `a` / `b` are maker ids or build specs ("fists:kodiak,legs:zephyr"). `--move` is a move id (the fist specials also exist mirrored: sp_piston~).
// Frame i is taken after start + i*every sim steps from the command; the camera is placed on the perpendicular of the fighting line, `dist` from the midpoint.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ready, root } from './lib.mjs';
const args = process.argv.slice(2);
const name = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const MOVE = opt('move', 'sp_piston'), A = opt('a', 'kodiak'), B = opt('b', 'zephyr'), GAP = +opt('gap', 1.8);
const N = +opt('n', 12), EVERY = +opt('every', 3), START = +opt('start', 0), AZ = +opt('az', 90), DIST = +opt('dist', 7), FOV = +opt('fov', 24), LOOK = +opt('look', 1.2);
const COLS = +opt('cols', 4), CELL = +opt('cell', 420), ASP = +opt('aspect', 1.5), QUALITY = opt('quality', 'low'), W = +opt('w', 1200), H = +opt('h', 800), PRE = opt('pre', '');
const SEED = opt('seed', '2'), ACTOR = +opt('actor', 0), HOLDB = opt('holdb', '0') === '1', DIRCAM = opt('dircam', '0') === '1', PREROLL = +opt('preroll', 60);
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
const { browser, page, logs } = await open(`scene=fight&a=${encodeURIComponent(A)}&b=${encodeURIComponent(B)}&seed=${SEED}&quality=${QUALITY}&difficulty=1`, W, H);
await ready(page, 120000);
await page.evaluate(() => __bb.setTimeScale(0));
await page.evaluate(([g, az, dist, fov, look, dircam, actor, move]) => {
  __bb.skipTo('fight');
  const s = __bb.scene();
  s.ai[0].paused = true; s.ai[1].paused = true;
  s.hud.setPhaseVisible(false); s.root.style.visibility = 'hidden';
  if (!dircam) s.cam.setMode('free');
  const [a, b] = s.fighters;
  // actor 0 stands on the left looking +x; actor 1 mirrored
  a.reset(-g / 2, 0, Math.PI / 2); b.reset(g / 2, 0, -Math.PI / 2); s.world.live = true;
  for (const f of s.fighters) { f.energy = f.energyMax; f.specialCd = 0; }
  window.__spec = { actor, move, az, dist, fov, look };
}, [GAP, AZ, DIST, FOV, LOOK, DIRCAM, ACTOR, MOVE]);
if (PRE) await page.evaluate(`(() => { const s = __bb.scene(); const f = s.fighters; ${PRE} })()`);
await page.evaluate((n) => __bb.step(n), PREROLL);
const place = () => page.evaluate(() => {
  const s = __bb.scene(); const c = window.__spec; const [a, b] = s.fighters;
  if (s.cam.mode === 'free' || true) {
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, ang = Math.atan2(b.z - a.z, b.x - a.x), r = c.az * Math.PI / 180;
    const sep = Math.hypot(b.x - a.x, b.z - a.z); const dist = c.dist + Math.max(0, sep - 2) * 1.0;
    const dx = Math.cos(ang), dz = Math.sin(ang), px = -Math.sin(ang), pz = Math.cos(ang);
    if (!window.__dircam) {
      s.camera.position.set(mx + (-dx * Math.cos(r) + px * Math.sin(r)) * dist, c.look + 0.15, mz + (-dz * Math.cos(r) + pz * Math.sin(r)) * dist);
      s.camera.fov = c.fov; s.camera.updateProjectionMatrix(); s.camera.lookAt(mx, c.look, mz);
    }
  }
});
await page.evaluate((d) => { window.__dircam = d; }, DIRCAM);
const files = [];
const total = START + (N - 1) * EVERY;
for (let step = 0; step <= total; step++) {
  if (step === 0) await page.evaluate(() => { const s = __bb.scene(); const c = window.__spec; const f = s.fighters[c.actor]; f.energy = f.energyMax; f.specialCd = 0; f.input.move = c.move; });
  if (step >= START && (step - START) % EVERY === 0 && files.length < N) {
    await place();
    await page.evaluate(() => __bb.step(0));
    const f = join(out, `${name}_${String(files.length).padStart(2, '0')}.png`);
    await page.screenshot({ path: f });
    files.push(f);
  }
  await page.evaluate(() => __bb.step(1));
}
const info = await page.evaluate(() => { const s = __bb.scene(); return s.fighters.map((f) => ({ hp: +f.hpPct().toFixed(3), state: f.state, sp: [f.specialUses, f.specialHits] })); });
console.log('after:', JSON.stringify(info));
if (logs.length) console.log('LOGS', logs.slice(0, 6).join('\n'));
await browser.close();
const sheet = join(out, `${name}_sheet.png`);
spawnSync('python3', ['-I', '-c', `
from PIL import Image, ImageDraw
files = ${JSON.stringify(files)}
W,H = ${W},${H}; cell=${CELL}; asp=${ASP}
ch = int(H*0.94); cw = min(W, int(ch*asp)); cx0 = (W-cw)//2; cy0 = int(H*0.03)
cellw = int(cell*cw/ch)
imgs=[Image.open(f).convert('RGB').crop((cx0,cy0,cx0+cw,cy0+ch)).resize((cellw,cell), Image.LANCZOS) for f in files]
cols=${COLS}; rows=(len(imgs)+cols-1)//cols
sheet=Image.new('RGB',(cols*cellw,rows*cell)); d=ImageDraw.Draw(sheet)
for i,im in enumerate(imgs):
    x,y=(i%cols)*cellw,(i//cols)*cell; sheet.paste(im,(x,y)); d.rectangle((x+2,y+2,x+92,y+16),fill=(0,0,0)); d.text((x+5,y+4),'t+%d (%dms)'%(${START}+i*${EVERY}, (${START}+i*${EVERY})*1000//60),fill=(255,220,90))
sheet.save(${JSON.stringify(sheet)})
`], { stdio: 'inherit' });
console.log(sheet);
