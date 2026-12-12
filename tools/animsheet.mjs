#!/usr/bin/env node
// Close-up contact sheet of a move (or a scripted exchange) on a free camera. The AI brains are paused; moves are commanded directly.
//   SHOTS_PORT=5731 node tools/animsheet.mjs <name> [--c0 "0:jab,20:cross"] [--c1 "6:slipL"] [--a kodiak] [--b zephyr] [--gap 1.6]
//        [--n 12] [--every 3] [--start 0] [--az 90] [--dist 4.6] [--fov 26] [--cols 6] [--cell 360] [--react 1] [--pre "js"] [--look 1.25] [--sa balanced] [--sb balanced] [--shift 0]
// Frame i is taken after `start + i*every` sim steps from the first command. --az: camera azimuth around the pair (90 = side-on, 0 = from behind fighter 0, 45 = three-quarter).
// --pre runs in the page after the fighters are placed (`s` = scene, `f` = fighters), e.g. "s.world.tryClinch(f[0], f[1])" (clinch tests).
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ready, root } from './lib.mjs';
const args = process.argv.slice(2);
const name = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const N = +opt('n', 12), EVERY = +opt('every', 3), START = +opt('start', 0), AZ = +opt('az', 90), DIST = +opt('dist', 8.2), FOV = +opt('fov', 22), COLS = +opt('cols', 6);
const CELL = +opt('cell', 360), GAP = +opt('gap', 1.6), A = opt('a', 'kodiak'), B = opt('b', 'zephyr'), PRE = opt('pre', ''), LOOK = +opt('look', 1.3), SHIFT = +opt('shift', 0);
const C0 = opt('c0', ''), C1 = opt('c1', ''), SA = opt('sa', 'balanced'), SB = opt('sb', 'balanced'), REACT = opt('react', '1'), W = +opt('w', 1200), H = +opt('h', 675), QUALITY = opt('quality', 'low'), ASP = +opt('aspect', 1);
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
const { browser, page, logs } = await open(`scene=fight&a=${A}&b=${B}&seed=2&quality=${QUALITY}&difficulty=1&styleA=${SA}&styleB=${SB}`, W, H);
await ready(page, 120000);
await page.evaluate(() => __bb.setTimeScale(0));
await page.evaluate(([g, az, dist, fov, look, shift]) => {
  __bb.skipTo('fight');
  const s = __bb.scene();
  s.ai[0].paused = true; s.ai[1].paused = true; s.hud.setPhaseVisible(false); s.root.style.visibility = 'hidden';
  s.cam.setMode('free');
  const [a, b] = s.fighters;
  a.reset(-g / 2, 0, Math.PI / 2); b.reset(g / 2, 0, -Math.PI / 2);
  s.world.live = true;
  // free camera: azimuth measured from the -x -> +x fighting line (90 = looking along -z, side-on)
  const r = az * Math.PI / 180;
  const cx = shift, cz = Math.sin(r) * dist, cxx = cx - Math.cos(r) * dist;
  s.camera.position.set(cxx, look + 0.15, cz);
  s.camera.fov = fov; s.camera.updateProjectionMatrix();
  s.camera.lookAt(cx, look, 0);
  window.__camSpec = { cxx, cz, cx, look, fov };
}, [GAP, AZ, DIST, FOV, LOOK, SHIFT]);
if (PRE) await page.evaluate(`(() => { const s = __bb.scene(); const f = s.fighters; ${PRE} })()`);
await page.evaluate(() => __bb.step(60));
const parse = (str) => str ? str.split(',').map((x) => { const i = x.indexOf(':'); return { t: +x.slice(0, i), m: x.slice(i + 1) }; }) : [];
const cmds = [parse(C0), parse(C1)];
const files = [];
const total = START + (N - 1) * EVERY;
let step = 0;
const fire = async () => { for (let w = 0; w < 2; w++) for (const c of cmds[w]) if (c.t === step) await page.evaluate(([w, m]) => {
  const s = __bb.scene(); const f = s.fighters[w];
  // '!stun:hitHeavyA', '!stagger', '!down', '!downF', '!ko', '!hit:head:0.9' (physical hit reaction through the spring layer: part, force), '!clinch'
  if (m[0] === '!') { const [k, x, y] = m.slice(1).split(':');
    if (k === 'stun') f.enterStun(0.5, x); else if (k === 'stagger') f.enterStagger(); else if (k === 'down') { f.enterDown(false); s.world.rollGetUp?.(f); f.getUpAt = 2.2; } else if (k === 'downF') { f.enterDown(true); f.getUpAt = 2.2; } else if (k === 'ko') f.enterKO(false);
    else if (k === 'hit') { f.anim.react.hit(x, 0, 0.1, -1, +y, 0, 0.3); } else if (k === 'clinch') { s.world.tryClinch(s.fighters[0], s.fighters[1]); }
    else if (k === 'break') { s.world.breakClinch(f); }
  } else f.input.move = m; }, [w, c.m]); };
let nextShot = START;
for (step = 0; step <= total + 1; step++) {
  await fire();
  if (step === nextShot && files.length < N) {
    // keep the camera where it is: the scene's render may re-aim it
    await page.evaluate(() => { const s = __bb.scene(); const c = window.__camSpec; s.camera.position.set(c.cxx, c.look + 0.15, c.cz); s.camera.fov = c.fov; s.camera.updateProjectionMatrix(); s.camera.lookAt(c.cx, c.look, 0); });
    const f = join(out, `${name}_${String(files.length).padStart(2, '0')}.png`);
    await page.evaluate(() => __bb.step(0));
    await page.screenshot({ path: f });
    files.push(f);
    nextShot += EVERY;
  }
  await page.evaluate(() => __bb.step(1));
}
if (logs.length) console.log('LOGS', logs.slice(0, 4).join('\n'));
await browser.close();
const sheet = join(out, `${name}_sheet.png`);
spawnSync('python3', ['-I', '-c', `
from PIL import Image, ImageDraw
files = ${JSON.stringify(files)}
W,H = ${W},${H}; cell=${CELL}; asp=${ASP}
# crop: central region around the pair (aspect 1 = square; --aspect 1.6 = wider frames for pairs standing apart)
ch = int(H*0.92); cw = min(W, int(ch*asp)); cx0 = (W-cw)//2; cy0 = int(H*0.04)
cellw = int(cell*asp) if cw==int(ch*asp) else int(cell*cw/ch)
imgs=[Image.open(f).convert('RGB').crop((cx0,cy0,cx0+cw,cy0+ch)).resize((cellw,cell), Image.LANCZOS) for f in files]
cols=${COLS}; rows=(len(imgs)+cols-1)//cols
sheet=Image.new('RGB',(cols*cellw,rows*cell)); d=ImageDraw.Draw(sheet)
for i,im in enumerate(imgs):
    x,y=(i%cols)*cellw,(i//cols)*cell; sheet.paste(im,(x,y)); d.rectangle((x+2,y+2,x+78,y+16),fill=(0,0,0)); d.text((x+5,y+4),'t+%d (%dms)'%(${START}+i*${EVERY}, (${START}+i*${EVERY})*1000//60),fill=(255,220,90))
sheet.save(${JSON.stringify(sheet)})
`], { stdio: 'inherit' });
console.log(sheet);
