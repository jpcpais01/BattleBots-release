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
const N = +opt('n', 12), EVERY = +opt('every', 3), START0 = +opt('start', 0), AZ = +opt('az', 90), DIST = +opt('dist', 8.2), FOV = +opt('fov', 22), COLS = +opt('cols', 6);
const CELL = +opt('cell', 360), GAP = +opt('gap', 1.6), A = opt('a', 'kodiak'), B = opt('b', 'zephyr'), PRE = opt('pre', ''), LOOK = +opt('look', 1.3), SHIFT = +opt('shift', 0);
const C0 = opt('c0', ''), C1 = opt('c1', ''), SA = opt('sa', 'balanced'), SB = opt('sb', 'balanced'), REACT = opt('react', '1'), W = +opt('w', 1200), H = +opt('h', 675), QUALITY = opt('quality', 'low'), ASP = +opt('aspect', 1), CLEAN = opt('clean', '1'), LIVE = opt('live', '0') === '1', FOLLOW = opt('follow', '0') === '1', HIT = +opt('hit', 0), PREROLL = +opt('preroll', 40), SEED = opt('seed', '2');
let START = START0;
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
if (LIVE && HIT > 0) {
  // find the frame of the HIT-th landed hit in a first, tiny pass (the sim is deterministic), then re-run to just before it
  const p1 = await open(`scene=fight&a=${A}&b=${B}&seed=${SEED}&quality=low&difficulty=1&styleA=${SA}&styleB=${SB}`, 320, 180);
  await ready(p1.page, 120000);
  await p1.page.evaluate(() => { __bb.setTimeScale(0); __bb.skipTo('fight'); __bb.step(60); });
  const F = await p1.page.evaluate((k) => { const s = __bb.scene(); for (let i = 0; i < 20000; i++) { __bb.step(1); if (s.world.hitCount >= k) return i; } return -1; }, HIT);
  await p1.browser.close();
  START = Math.max(0, F - PREROLL);
  console.log('hit', HIT, 'at step', F, '-> start', START);
}
const { browser, page, logs } = await open(`scene=fight&a=${A}&b=${B}&seed=${SEED}&quality=${QUALITY}&difficulty=1&styleA=${SA}&styleB=${SB}`, W, H);
await ready(page, 120000);
await page.evaluate(() => __bb.setTimeScale(0));
await page.evaluate(([g, az, dist, fov, look, shift, CLEAN, LIVE]) => {
  __bb.skipTo('fight');
  const s = __bb.scene();
  if (!LIVE) { s.ai[0].paused = true; s.ai[1].paused = true; } s.hud.setPhaseVisible(false); s.root.style.visibility = 'hidden';
  s.cam.setMode('free');
  if (CLEAN === '1') {
    // plain backdrop for reading poses: crowd, stands, screens and barrier are hidden (ring floor, sky and fighters stay)
    for (const o of s.scene.children) {
      if (!o.isMesh || ['contactShadows', 'cables', 'particles', 'trails'].includes(o.name) || !o.geometry) continue;
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      if (bb.max.x >= 50 || bb.max.y - bb.min.y < 0.5) continue;
      o.visible = false;
    }
  }
  const [a, b] = s.fighters;
  if (!LIVE) { a.reset(-g / 2, 0, Math.PI / 2); b.reset(g / 2, 0, -Math.PI / 2); s.world.live = true; }
  // free camera: azimuth measured from the -x -> +x fighting line (90 = looking along -z, side-on)
  const r = az * Math.PI / 180;
  const cx = shift, cz = Math.sin(r) * dist, cxx = cx - Math.cos(r) * dist;
  s.camera.position.set(cxx, look + 0.15, cz);
  s.camera.fov = fov; s.camera.updateProjectionMatrix();
  s.camera.lookAt(cx, look, 0);
  window.__camSpec = { cxx, cz, cx, look, fov };
}, [GAP, AZ, DIST, FOV, LOOK, SHIFT, CLEAN, LIVE]);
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
    else if (k === 'grapple') { const [a, b] = s.fighters; if (a.state !== 'clinch') s.world.tryClinch(a, b); const ok = s.world.gs.start(a, b, x); console.log('grapple', x, ok); }
  } else f.input.move = m; }, [w, c.m]); };
let nextShot = START;
if (LIVE) {
  // a real fight: no scripted commands, step in bulk and shoot every EVERY steps
  await page.evaluate((n) => __bb.step(n), START);
  const placeShot = async (i) => {
    await page.evaluate(([AZ, DIST]) => { const s = __bb.scene(); const c = window.__camSpec; const [a, b] = s.fighters; const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; const ang = Math.atan2(b.z - a.z, b.x - a.x); const r = AZ * Math.PI / 180;
      const sep = Math.hypot(b.x - a.x, b.z - a.z); const dist = DIST + Math.max(0, sep - 2) * 1.2;
      const dx = Math.cos(ang), dz = Math.sin(ang), px = -Math.sin(ang), pz = Math.cos(ang);
      s.camera.position.set(mx + (-dx * Math.cos(r) + px * Math.sin(r)) * dist, c.look + 0.15, mz + (-dz * Math.cos(r) + pz * Math.sin(r)) * dist);
      s.camera.fov = c.fov; s.camera.updateProjectionMatrix(); s.camera.lookAt(mx, c.look, mz); }, [AZ, DIST]);
    const f = join(out, `${name}_${String(i).padStart(2, '0')}.png`);
    await page.evaluate(() => __bb.step(0));
    await page.screenshot({ path: f });
    files.push(f);
  };
  for (let i = 0; i < N; i++) { await placeShot(i); await page.evaluate((n) => __bb.step(n), EVERY); }
  nextShot = 1e9;
}
for (step = 0; step <= (LIVE ? -1 : total + 1); step++) {
  await fire();
  if (step === nextShot && files.length < N) {
    // keep the camera where it is: the scene's render may re-aim it
    await page.evaluate(([LIVE, AZ, DIST]) => { const s = __bb.scene(); const c = window.__camSpec;
      if (LIVE) {
        // follow the pair: camera on the perpendicular of the fighting line (azimuth AZ measured from that line), looking at the midpoint
        const [a, b] = s.fighters; const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; const ang = Math.atan2(b.z - a.z, b.x - a.x); const r = AZ * Math.PI / 180;
        const sep = Math.hypot(b.x - a.x, b.z - a.z); const dist = DIST + Math.max(0, sep - 2) * 1.2;
        const dx = Math.cos(ang), dz = Math.sin(ang), px = -Math.sin(ang), pz = Math.cos(ang);
        s.camera.position.set(mx + (-dx * Math.cos(r) + px * Math.sin(r)) * dist, c.look + 0.15, mz + (-dz * Math.cos(r) + pz * Math.sin(r)) * dist);
        s.camera.fov = c.fov; s.camera.updateProjectionMatrix(); s.camera.lookAt(mx, c.look, mz);
      } else { s.camera.position.set(c.cxx, c.look + 0.15, c.cz); s.camera.fov = c.fov; s.camera.updateProjectionMatrix(); s.camera.lookAt(c.cx, c.look, 0); } }, [LIVE || FOLLOW, AZ, DIST]);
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
