#!/usr/bin/env node
// Strike audit: every strike on a stationary target, with both arms / one arm / one leg gone, at several gaps.
// Reports per case: hit yes/no, fist-to-target surface distance at the moment of the hit (or the minimum distance if it missed), the arm extension
// (hand distance / arm length) at the closest point, and elbow flex. Flags: hit with contact gap > 6 cm ("hit without visible contact"), miss with min gap < 3 cm ("contact without a hit").
//   SHOTS_PORT=5761 node tools/strikeprobe.mjs [--a kodiak] [--b zephyr] [--gaps 1.5,1.8,2.1] [--moves jab,cross,...] [--cfgs both,armL,armR]
import { open, ready } from './lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const A = opt('a', 'kodiak'), B = opt('b', 'zephyr');
const GAPS = opt('gaps', '1.5,1.8,2.1').split(',').map(Number);
const MOVES = opt('moves', 'jab,cross,hook,uppercut,frontKick,roundhouse,lowKick').split(',');
const CFGS = opt('cfgs', 'both,armL,armR').split(',');
const { browser, page, logs } = await open(`scene=fight&a=${A}&b=${B}&seed=2&quality=low&difficulty=1`, 320, 180);
await ready(page, 120000);
const rows = [];
for (const cfg of CFGS) {
await page.evaluate(async ([A, B]) => { await __bb.goto('fight', { a: A, b: B, seed: '2', difficulty: '1' }); __bb.setTimeScale(0); __bb.skipTo('fight'); const s = __bb.scene(); s.ai[0].paused = true; s.ai[1].paused = true; s.root.style.visibility = 'hidden'; }, [A, B]);
for (const mv of MOVES) for (const g of GAPS) {
  const r = await page.evaluate(([cfg, mv, g]) => {
    const s = __bb.scene(); const w = s.world; const [a, b] = s.fighters;
    // fresh fighters each case: reset hp / detach state by rebuilding is expensive, so detach once per cfg and restore via a flag
    a.reset(-g / 2, 0, Math.PI / 2); b.reset(g / 2, 0, -Math.PI / 2);
    w.live = true; a.fightLive = b.fightLive = true; a.locked = b.locked = false; w.over = false;
    for (const f of [a, b]) { for (const k of Object.keys(f.hp)) f.hp[k] = f.maxHp[k]; f.energy = f.energyMax; f.poise = f.poiseMax; f.state = 'idle'; }
    if (cfg !== 'both' && !a.detached[cfg]) w.forceDetach(0, cfg);
    if (cfg === 'both' && (a.detached.armL || a.detached.armR)) return { skip: true };
    for (let i = 0; i < 50; i++) w.update(1 / 60);
    a.reset(-g / 2, 0, Math.PI / 2); b.reset(g / 2, 0, -Math.PI / 2);
    for (let i = 0; i < 40; i++) w.update(1 / 60);
    w.over = false;
    const m0 = w.hitCount;
    a.input.move = mv;
    let hitAt = -1, gapAtHit = 0, minGap = 9, minAt = 0, extAtMin = 0, flexAtMin = 0, hitPart = '', usedMove = '';
    const dist = (p, cp, r) => { // point to capsule surface
      const abx = cp.bx - cp.ax, aby = cp.by - cp.ay, abz = cp.bz - cp.az; const apx = p.x - cp.ax, apy = p.y - cp.ay, apz = p.z - cp.az;
      const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / (abx * abx + aby * aby + abz * abz || 1)));
      const dx = p.x - (cp.ax + abx * t), dy = p.y - (cp.ay + aby * t), dz = p.z - (cp.az + abz * t);
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - cp.r;
    };
    for (let i = 0; i < 100; i++) {
      w.update(1 / 60);
      const cm = a.runner.cm;
      if (cm && !usedMove && a.state === 'move') usedMove = cm.id;
      if (!cm || a.state !== 'move') { if (i > 3 && usedMove) break; continue; }
      const h = cm.def.hit; if (!h) continue;
      const si = a.srcIndex(h.src); const p = a.srcPos[si]; const rs = a.srcR[si] * (h.radius ?? 1);
      let md = 9; for (const cp of b.hurt) if (cp.alive) md = Math.min(md, dist(p, cp, cp.r) - rs);
      if (a.runner.active || a.runner.hitConnected) {
        if (md < minGap) { minGap = md; minAt = i; const lim = si < 2 ? si : -1; if (lim >= 0) { extAtMin = a.anim.dbgArm[lim][3]; flexAtMin = a.anim.dbgArm[lim][4]; } }
      }
      if (hitAt < 0 && w.hitCount > m0) { hitAt = i; gapAtHit = md; hitPart = b.hurt.length ? '' : ''; }
    }
    return { used: usedMove, hit: hitAt >= 0, gapAtHit, minGap, minAt, ext: extAtMin, flex: flexAtMin, dmg: b.damageTaken };
  }, [cfg, mv, g]);
  if (r.skip) continue;
  rows.push({ cfg, mv, g, ...r });
  const flag = (r.hit && r.gapAtHit > 0.06) ? ' <-- HIT WITHOUT CONTACT' : (!r.hit && r.minGap < 0.03) ? ' <-- CONTACT WITHOUT HIT' : '';
  console.log(cfg.padEnd(5), mv.padEnd(10), 'gap', g.toFixed(1), '->', (r.used || '-').padEnd(10), r.hit ? 'HIT ' : 'miss', 'gap@hit', r.hit ? (r.gapAtHit * 100).toFixed(1) + 'cm' : '-', 'minGap', (r.minGap * 100).toFixed(1) + 'cm', 'ext', r.ext.toFixed(2), 'flex', (r.flex * 57.3).toFixed(0), flag);
}
}
const sum = {};
for (const r of rows) { const k = r.cfg + ':' + (r.used.startsWith('shoulder') ? 'shoulder' : r.used); const q = (sum[k] ??= { n: 0, hit: 0 }); q.n++; if (r.hit) q.hit++; }
console.log('HIT RATES', Object.entries(sum).map(([k, v]) => `${k} ${v.hit}/${v.n}`).join(' | '));
if (logs.length) console.log('LOGS', logs.slice(0, 4).join('\n'));
await browser.close();
