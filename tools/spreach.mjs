#!/usr/bin/env node
// Reach window of every part special on a stationary target: for each gap the special is commanded on a fresh pair (brains paused, cooldowns / energy reset)
// and the table says whether it hit (H), was blocked / whiffed (.), plus the first part hit.
//   SHOTS_PORT=5771 node tools/spreach.mjs [--a kodiak] [--b zephyr] [--gaps 1.0,1.4,...] [--moves sp_piston,...]
import { open, ready } from './lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const A = opt('a', 'kodiak'), B = opt('b', 'zephyr');
const GAPS = opt('gaps', '0.9,1.2,1.5,1.8,2.1,2.4,2.7,3.0,3.4,3.8,4.2,4.6').split(',').map(Number);
const MOVES = opt('moves', 'sp_piston,sp_jet,sp_saw,sp_tesla,sp_wreck,sp_quake,sp_knee,sp_blade,sp_sweep,sp_ram,sp_flame').split(',');
const { browser, page, logs } = await open(`scene=fight&a=${A}&b=${B}&seed=2&quality=low&difficulty=1`, 320, 180);
await ready(page, 120000);
const fresh = () => page.evaluate(async ([A, B]) => { await __bb.goto('fight', { a: A, b: B, seed: '2', difficulty: '1' }); __bb.setTimeScale(0); __bb.skipTo('fight'); const s = __bb.scene(); s.ai[0].paused = true; s.ai[1].paused = true; s.root.style.visibility = 'hidden'; }, [A, B]);
console.log('gap   ' + GAPS.map((g) => g.toFixed(1).padStart(5)).join(''));
for (const mv of MOVES) {
  let line = mv.padEnd(9);
  for (const g of GAPS) {
    await fresh();
    const r = await page.evaluate(([mv, g]) => {
      const s = __bb.scene(); const w = s.world; const [a, b] = s.fighters; const sp = s.director.specials;
      a.reset(-g / 2, 0, Math.PI / 2); b.reset(g / 2, 0, -Math.PI / 2);
      w.live = true; a.fightLive = b.fightLive = true; a.locked = b.locked = false; w.over = false;
      for (const f of [a, b]) { for (const k of Object.keys(f.hp)) f.hp[k] = f.maxHp[k]; f.energy = f.energyMax; f.poise = f.poiseMax; f.state = 'idle'; f.specialCd = 0; }
      sp.legReadyAt[0] = sp.legReadyAt[1] = 0;
      for (let i = 0; i < 30; i++) w.update(1 / 60);
      a.reset(-g / 2, 0, Math.PI / 2); b.reset(g / 2, 0, -Math.PI / 2);
      for (let i = 0; i < 20; i++) w.update(1 / 60);
      w.over = false;
      const hp0 = Object.values(b.hp).reduce((x, y) => x + y, 0);
      a.input.move = mv;
      const dbg = [a.state, a.resolveCmd(mv), a.energy, a.specialCd, a.detached.armL, a.detached.armR, a.detached.legL, a.detached.legR, a.hp.armL, a.locked, w.over]; let started = false;
      for (let i = 0; i < 150; i++) { w.update(1 / 60); if (a.state === 'move') started = true; }
      const hp1 = Object.values(b.hp).reduce((x, y) => x + y, 0);
      return { started, dbg, dmg: Math.round(hp0 - hp1), moved: Math.hypot(b.x - g / 2, b.z) };
    }, [mv, g]);
    if (!r.started && process.env.DBG) console.log(mv, g, JSON.stringify(r.dbg));
    line += (r.started ? (r.dmg > 5 ? String(r.dmg).padStart(5) : '    .') : '    -');
  }
  console.log(line);
}
if (logs.length) console.log('LOGS', logs.slice(0, 5).join('\n'));
await browser.close();
