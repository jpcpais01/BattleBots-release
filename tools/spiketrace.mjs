#!/usr/bin/env node
// Lists the frames where any joint turns more than THR degrees in one sim step (limiter off) and what the fighter was doing.
//   SHOTS_PORT=5731 node tools/spiketrace.mjs a:b [seed] [thr] [steps]
import { open, ready } from './lib.mjs';
const [a, b] = (process.argv[2] ?? 'kodiak:zephyr').split(':');
const seed = process.argv[3] ?? '1', THR = Number(process.argv[4] ?? 40), STEPS = Number(process.argv[5] ?? 5400);
const { browser, page, logs } = await open('scene=fight&quality=low&difficulty=3', 320, 180);
await ready(page);
await page.evaluate(() => __bb.setTimeScale(0));
await page.evaluate(async ([a, b, s]) => { await __bb.goto('fight', { a, b, seed: s, difficulty: '3', theme: 'rustbelt' }); __bb.setTimeScale(0); __bb.skipTo('fight'); }, [a, b, seed]);
await page.evaluate((THR) => {
  const sc = __bb.scene();
  for (const f of sc.fighters) f.anim.rateLimit = false;
  const NM = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'uaR', 'faL', 'faR', 'hL', 'hR', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR'];
  const prevQ = sc.fighters.map((f) => f.anim.currQ.map((q) => q.clone()));
  const lastMove = ['', ''];
  const lastSerial = [-1, -1];
  const process_dbg = true; const __ch = window.__CH ?? {}; const ev = []; const ring = [[], []];
  let frame = 0;
  const orig = sc.world.update.bind(sc.world);
  sc.world.update = (dt) => {
    orig(dt); frame++;
    for (let fi = 0; fi < 2; fi++) {
      const f = sc.fighters[fi]; const a = f.anim; const q = a.currQ;
      if (f.runner.serial !== lastSerial[fi]) { lastSerial[fi] = f.runner.serial; lastMove[fi] = f.runner.cm?.id ?? ''; }
      if (f.state === 'ko') { for (let j = 0; j < 17; j++) prevQ[fi][j].copy(q[j]); continue; }
      ring[fi].push(a.dbgArm.map((d) => Array.from(d).map((x) => +x.toFixed(2))).concat([[f.runner.t.toFixed(3), a.aim[0].toArray().map((x) => +x.toFixed(2)).join(','), a.aimValid[0], a.aimHold[0], f.hurt.length ? f.opp.hurt.filter((h) => h.id === 'head').map((h) => [h.ax, h.ay, h.az].map((x) => +x.toFixed(2)).join(',')).join('') : '', f.x.toFixed(2) + ',' + f.z.toFixed(2) + ' yaw ' + f.yaw.toFixed(2)]])); if (ring[fi].length > 5) ring[fi].shift();
      let worst = 0, wj = '';
      for (let j = 0; j < 17; j++) { const d = 2 * Math.acos(Math.min(1, Math.abs(prevQ[fi][j].dot(q[j])))) * 57.29578; prevQ[fi][j].copy(q[j]); if (d > worst) { worst = d; wj = NM[j]; } }
      if (worst > THR && ev.length < 400) ev.push({ fr: frame, who: fi, d: Math.round(worst), j: wj, st: f.state, mv: f.moveId, t: +f.runner.t.toFixed(3), blend: +(a.blendT ?? 0).toFixed(3), bd: +(a.blendDur ?? 0).toFixed(3), aimK: [+a.aimK[0].toFixed(2), +a.aimK[1].toFixed(2)], kickK: [+a.kickK[0].toFixed(2), +a.kickK[1].toFixed(2)], aimV: a.aimValid.map((x) => +x), hold: a.aimHold.map((x) => +x), prevMv: lastMove[fi], hc: +f.runner.hitConnected, ph: f.runner.phase, opp: f.opp.state + ':' + f.opp.moveId, oev: +f.opp.evades(f.moveId), heldF: a.aimHeld.map((x) => +x), aimLocal0: a.aimLocal[0].toArray().map((x) => +x.toFixed(2)), aimLocal1: a.aimLocal[1].toArray().map((x) => +x.toFixed(2)), aimW0: a.aim[0].toArray().map((x) => +x.toFixed(2)), aimW1: a.aim[1].toArray().map((x) => +x.toFixed(2)), dbg: (process_dbg && worst > 40) ? ring[fi].slice() : undefined });
    }
  };
  window.__ev = ev;
}, THR);
for (let i = 0; i < STEPS; i += 900) { await page.evaluate((n) => __bb.step(n), 900); if (await page.evaluate(() => !!__bb.getState().details.outcome)) break; }
const ev = await page.evaluate(() => window.__ev);
console.log('events', ev.length);
for (const e of ev.slice(0, 80)) { const d = e.dbg; delete e.dbg; console.log(JSON.stringify(e)); if (d) for (const r of d) console.log('    arm0', JSON.stringify(r[0]), 'arm1', JSON.stringify(r[1]), 't', r[2].join(' | ')); }
if (logs.length) console.log('LOGS', logs.slice(0, 4).join('\n'));
await browser.close();
