#!/usr/bin/env node
// Joint-velocity probe: plays every move on a passive dummy and reports the worst single sim-step (1/60 s) LOCAL rotation of any
// animated joint (deg/frame), plus the worst WORLD rotation. RAW=1 turns the safety limiter off (authored velocities only).
// node tools/jointprobe.mjs [attacker] [victim] [moves,csv] [dist]
import { open, ready } from './lib.mjs';
const A = process.argv[2] ?? 'kodiak', B = process.argv[3] ?? 'zephyr';
const MV = (process.argv[4] ?? 'jab,cross,hook,uppercut,frontKick,roundhouse,lowKick,haymaker,piston,jet,buzzsaw,tesla,shoulder0,shoulder1,knockBack,knockFront,koBack,flinch,stagger,dodgeBack,dodgeL,dodgeSlip,block').split(',');
const D = +(process.argv[5] ?? 1.6);
const { browser, page, logs } = await open(`scene=fight&seed=2&quality=low&difficulty=1&a=${A}&b=${B}`, 480, 270);
await ready(page);
const RAW = process.env.RAW === '1';
await page.evaluate((raw) => { __bb.setTimeScale(0); __bb.skipTo('fight'); const s = __bb.scene(); s.ai[1].paused = true; for (const f of s.fighters) f.anim.rateLimit = !raw; }, RAW);
const NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'upperArmR', 'forearmL', 'forearmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
const rows = [];
for (const mv of MV) {
  const r = await page.evaluate(([mv, D, NAMES]) => {
    const s = __bb.scene(); const f = s.fighters[0]; const o = s.fighters[1];
    f.reset(-D / 2, 0, Math.PI / 2); o.reset(D / 2, 0, -Math.PI / 2);
    for (const x of s.fighters) { x.energy = x.energyMax; x.specialCd = 0; }
    __bb.step(30);
    if (mv.startsWith('shoulder')) { const side = mv === 'shoulder0' ? f.anim.sideOf(0) : f.anim.sideOf(1); s.world.forceDetach(0, side === 'L' ? 'armL' : 'armR'); __bb.step(10); f.startMove(mv); }
    else f.startMove(mv);
    const a = f.anim; const prev = a.currQ.map((q) => q.clone()); const maxL = {}; const maxW = {}; let frames = 0;
    const wprev = NAMES.map((_, i) => null);
    let worst = 0, worstJ = '', worstF = 0, worstW = 0, worstWJ = ''; const trace = [];
    for (let i = 0; i < 90; i++) {
      __bb.step(1);
      let fm = 0, fj = '';
      for (let j = 0; j < NAMES.length; j++) {
        const q = a.currQ[j]; const d = 2 * Math.acos(Math.min(1, Math.abs(prev[j].dot(q)))) * 57.29578;
        if (i > 0 && d > (maxL[NAMES[j]] ?? 0)) maxL[NAMES[j]] = d;
        if (i > 0 && d > worst) { worst = d; worstJ = NAMES[j]; worstF = i; }
        if (i > 0 && d > fm) { fm = d; fj = NAMES[j]; }
        prev[j].copy(q);
        const jo = a.joints[j]; jo.updateWorldMatrix(true, false); const wq = jo.getWorldQuaternion(new jo.quaternion.constructor());
        if (wprev[j]) { const dw = 2 * Math.acos(Math.min(1, Math.abs(wprev[j].dot(wq)))) * 57.29578; if (dw > worstW) { worstW = dw; worstWJ = NAMES[j]; } }
        wprev[j] = wq;
      }
      trace.push(`${i}:${f.runner.phase}:${f.runner.t.toFixed(2)}:${fj}${fm.toFixed(0)}`);
      frames++;
      if (f.state === 'idle' && i > 8) break;
    }
    const top = Object.entries(maxL).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, v]) => k + ':' + v.toFixed(0));
    return { trace, frames, lim: a.limited, local: +worst.toFixed(1), localJ: worstJ, localF: worstF, world: +worstW.toFixed(1), worldJ: worstWJ, top };
  }, [mv, D, NAMES]);
  rows.push([mv, r]);
  if (process.env.TRACE) console.log('   ' + r.trace.join('  '));
  console.log(mv.padEnd(11), `lim${String(r.lim).padStart(3)} local ${String(r.local).padStart(6)} (${r.localJ}@${r.localF})  world ${String(r.world).padStart(6)} (${r.worldJ})  top ${r.top.join(' ')}`);
}
if (logs.length) console.log('LOGS', logs.slice(0, 6).join('\n'));
await browser.close();
