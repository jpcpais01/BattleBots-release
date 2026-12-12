#!/usr/bin/env node
// Hit-rate probe: every attack on a passive dummy at 1.4 / 1.6 / 1.8 m (centre to centre), for several attacker/victim builds.
// node tools/hitprobe.mjs [pairs csv a:b,...] [dists csv]
import { open, ready } from './lib.mjs';
const pairs = (process.argv[2] ?? 'kodiak:zephyr,zephyr:kodiak,talon:aegis,scrapyard:volta,aegis:talon').split(',').map((s) => s.split(':'));
const DISTS = (process.argv[3] ?? '1.4,1.6,1.8').split(',').map(Number);
const MV = ['jab', 'cross', 'hook', 'uppercut', 'frontKick', 'roundhouse', 'lowKick', 'special', 'shoulder0', 'shoulder1'];
const { browser, page, logs } = await open(`scene=fight&seed=2&quality=low&difficulty=1&a=${pairs[0][0]}&b=${pairs[0][1]}`, 320, 180);
await ready(page);
const table = {};
for (const [A, B] of pairs) {
  await page.evaluate(async ([A, B]) => { await __bb.goto('fight', { a: A, b: B, seed: '2', difficulty: '1', theme: 'rustbelt' }); __bb.setTimeScale(0); __bb.skipTo('fight'); __bb.scene().ai[1].paused = true; }, [A, B]);
  for (const D of DISTS) for (const mv of MV) {
    const r = await page.evaluate(([mv, D]) => {
      const s = __bb.scene(); const f = s.fighters[0]; const o = s.fighters[1];
      // restore a pristine pair each trial (armR etc. may have been detached by an earlier shoulder trial)
      f.reset(-D / 2, 0, Math.PI / 2); o.reset(D / 2, 0, -Math.PI / 2);
      for (const x of s.fighters) { x.energy = x.energyMax; x.specialCd = 0; x.poise = x.poiseMax; x.hp.head = x.maxHp.head; x.hp.chest = x.maxHp.chest; }
      __bb.step(20);
      const h0 = s.world.hitCount; let moveId = mv;
      if (mv === 'special') moveId = f.specialId();
      if (mv.startsWith('shoulder')) { const side = mv === 'shoulder0' ? f.anim.sideOf(0) : f.anim.sideOf(1); s.world.forceDetach(0, side === 'L' ? 'armL' : 'armR'); __bb.step(12); f.startMove(mv); }
      else f.startMove(moveId);
      const hitLog = [];
      for (let i = 0; i < 80; i++) { __bb.step(1); if (s.world.hitCount > h0 && !hitLog.length) hitLog.push(i); if (f.state === 'idle' && i > 8) break; }
      const res = { hit: s.world.hitCount - h0, f: hitLog[0] ?? -1, name: moveId };
      // a trial may end the match (head KO) or detach parts: rebuild the scene before the next one
      res.needReload = s.world.over || Object.values(f.detached).some(Boolean) || Object.values(o.detached).some(Boolean);
      return res;
    }, [mv, D]);
    if (r && r.needReload) await page.evaluate(async ([A, B]) => { await __bb.goto('fight', { a: A, b: B, seed: '2', difficulty: '1', theme: 'rustbelt' }); __bb.setTimeScale(0); __bb.skipTo('fight'); __bb.scene().ai[1].paused = true; }, [A, B]);
    const key = `${A}>${B}`; table[key] ??= {}; table[key][mv] ??= {}; table[key][mv][D] = r ? (r.hit > 0 ? 1 : 0) : -1;
  }
  console.log(`${A}>${B}`.padEnd(18), MV.map((m) => m.slice(0, 8).padEnd(9) + DISTS.map((D) => (table[`${A}>${B}`][m][D] > 0 ? 'H' : '.')).join('')).join(' '));
}
console.log('\nMOVE hit rate over builds:');
for (const mv of MV) {
  let s = ''; for (const D of DISTS) { let n = 0, h = 0; for (const k of Object.keys(table)) { n++; if (table[k][mv][D] > 0) h++; } s += ` ${D}m:${h}/${n}`; }
  console.log(mv.padEnd(11), s);
}
if (logs.length) console.log('LOGS', logs.slice(0, 6).join('\n'));
await browser.close();
