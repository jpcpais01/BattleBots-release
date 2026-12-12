#!/usr/bin/env node
// Contact probe over full AI-vs-AI fights: body interpenetration (all hurt capsules, by part class), root pops and spacing.
//   node tools/contactprobe.mjs "kodiak:zephyr,talon:aegis" [--seeds 2] [--steps 3600]
// pen = (rA + rB) - capsule distance, counted while both fighters stand (lyingAmt < 0.3). T = head/chest/core, A = arm/fist, L = leg.
// A fist inside the opponent's torso during an active strike frame counts in 'hitAT' (a landing punch), not in 'AT'.
// pop = root horizontal acceleration over 30 m/s^2 for one step (a visible snap); spacing = root distance while both stand.
import { open, ready } from './lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const pairs = (args[0] ?? 'kodiak:zephyr').split(',').map((s) => s.split(':'));
const SEEDS = Number(opt('seeds', 2)), STEPS = Number(opt('steps', 3600)), VIS = Number(opt('vis', 1));
const { browser, page, logs } = await open('scene=fight&quality=low&difficulty=3', 320, 180);
await ready(page);
await page.evaluate(() => __bb.setTimeScale(0));
const tot = {};
for (const [a, b] of pairs) {
  for (let s = 1; s <= SEEDS; s++) {
    const st = await page.evaluate(async ([a, b, s, STEPS, VIS]) => {
      await __bb.goto('fight', { a, b, seed: String(s), difficulty: '3', theme: 'rustbelt' });
      __bb.setTimeScale(0); __bb.skipTo('fight');
      const sc = __bb.scene();
      const cls = (p) => (p === 'head' || p === 'chest' || p === 'core') ? 'T' : (p === 'legL' || p === 'legR') ? 'L' : 'A';
      const segDist = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) => {
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = dx - cx, vy = dy - cy, vz = dz - cz, wx = ax - cx, wy = ay - cy, wz = az - cz;
        const A = ux * ux + uy * uy + uz * uz, B = ux * vx + uy * vy + uz * vz, C = vx * vx + vy * vy + vz * vz, D = ux * wx + uy * wy + uz * wz, E = vx * wx + vy * wy + vz * wz;
        const den = A * C - B * B; let sN, sD = den, tN, tD = den;
        if (den < 1e-9) { sN = 0; sD = 1; tN = E; tD = C; } else { sN = B * E - C * D; tN = A * E - B * D; if (sN < 0) { sN = 0; tN = E; tD = C; } else if (sN > sD) { sN = sD; tN = E + B; tD = C; } }
        if (tN < 0) { tN = 0; if (-D < 0) sN = 0; else if (-D > A) sN = sD; else { sN = -D; sD = A; } } else if (tN > tD) { tN = tD; if (-D + B < 0) sN = 0; else if (-D + B > A) sN = sD; else { sN = -D + B; sD = A; } }
        const sc_ = Math.abs(sN) < 1e-9 ? 0 : sN / sD, tc = Math.abs(tN) < 1e-9 ? 0 : tN / tD;
        const px = wx + sc_ * ux - tc * vx, py = wy + sc_ * uy - tc * vy, pz = wz + sc_ * uz - tc * vz;
        return Math.sqrt(px * px + py * py + pz * pz);
      };
      const st = { tags: {}, frames: 0, stand: 0, pops: 0, popMax: 0, spacing: 0, close: 0, pen: {}, worst: 0, worstAt: '' };
      const prevV = [[0, 0], [0, 0]], prevP = [null, null];
      const orig = sc.world.update.bind(sc.world);
      let fr = 0;
      sc.world.update = (dt) => {
        orig(dt); fr++;
        const [fa, fb] = sc.fighters;
        st.frames++;
        for (let i = 0; i < 2; i++) {
          const f = sc.fighters[i];
          const p = [f.x, f.z];
          if (prevP[i]) {
            const vx = (p[0] - prevP[i][0]) / dt, vz = (p[1] - prevP[i][1]) / dt;
            const acc = Math.hypot(vx - prevV[i][0], vz - prevV[i][1]) / dt;
            if (acc > 30 && f.state !== "ko") { st.pops++; if (acc > 60) st.pops60 = (st.pops60 || 0) + 1; if (acc > st.popMax) st.popMax = acc; }
            prevV[i] = [vx, vz];
          }
          prevP[i] = p;
        }
        if (fa.lyingAmt() > 0.3 || fb.lyingAmt() > 0.3) return;
        st.stand++;
        const dd = Math.hypot(fa.x - fb.x, fa.z - fb.z);
        st.spacing += dd; if (dd < fa.radius + fb.radius + 0.25) st.close++;
        const frameWorst = {};
        for (let side = 0; side < 2; side++) {
          const A = sc.fighters[side], B = sc.fighters[1 - side];
          const striking = A.state === 'move' && A.runner.active;
          for (const ha of A.hurt) {
            if (!ha.alive) continue;
            for (const hb of B.hurt) {
              if (!hb.alive) continue;
              const ca = cls(ha.part), cb = cls(hb.part);
              if (side === 1 && ca === cb) continue; // symmetric pairs counted once
              let key = ca + cb; if (key === 'TA') key = 'AT'; if (key === 'TL') key = 'LT'; if (key === 'AL') key = 'LA';
              if (key === 'AT' && ca === 'A' && striking) key = 'hitAT';
              const pen = (ha.r + hb.r) * VIS - segDist(ha.ax, ha.ay, ha.az, ha.bx, ha.by, ha.bz, hb.ax, hb.ay, hb.az, hb.bx, hb.by, hb.bz);
              if (pen > (frameWorst[key] ?? 0)) frameWorst[key] = pen;
              if (pen > 0.1 && (key === 'AT' || key === 'AA' || key === 'LL' || key === 'TT')) { const tg = key + ' ' + ha.id + '/' + hb.id + ' ' + A.state + ':' + (A.moveId || '') + ' vs ' + B.state + ':' + (B.moveId || ''); st.tags[tg] = (st.tags[tg] || 0) + 1; }
              if (pen > st.worst && key !== 'hitAT') { st.worst = pen; st.worstAt = fr + ' ' + key + ' ' + ha.id + '/' + hb.id + ' ' + A.state + ':' + A.moveId + ' vs ' + B.state + ':' + B.moveId; }
            }
          }
        }
        for (const k in frameWorst) {
          const e = (st.pen[k] ??= { f5: 0, f10: 0, sum: 0 });
          const v = frameWorst[k];
          if (v > 0.05) e.f5++; if (v > 0.1) e.f10++; e.sum += v;
        }
      };
      __bb.step(STEPS);
      sc.world.update = orig;
      return st;
    }, [a, b, s, STEPS, VIS]);
    const pen = Object.entries(st.pen).map(([k, e]) => `${k}: >5cm ${(100 * e.f5 / st.stand).toFixed(1)}% >10cm ${(100 * e.f10 / st.stand).toFixed(1)}%`).join(' | ');
    console.log(`${a} v ${b} s${s}: stand ${st.stand}/${st.frames} spacing ${(st.spacing / st.stand).toFixed(2)}m close ${(100 * st.close / st.stand).toFixed(0)}% pops ${st.pops} (max ${st.popMax.toFixed(0)}) worst ${st.worst.toFixed(2)} @ ${st.worstAt}\n   ${pen}`);
    if (process.env.TAGS) console.log(Object.entries(st.tags).sort((a, b) => b[1] - a[1]).slice(0, 12).map((x) => '     ' + x[1] + ' ' + x[0]).join('\n'));
    for (const [k, e] of Object.entries(st.pen)) { const t = (tot[k] ??= { f5: 0, f10: 0, n: 0 }); t.f5 += e.f5; t.f10 += e.f10; }
    (tot._ ??= { stand: 0, pops: 0, p60: 0 }); tot._.stand += st.stand; tot._.pops += st.pops; tot._.p60 += st.pops60 || 0;
  }
}
console.log('TOTAL', Object.entries(tot).filter(([k]) => k !== '_').map(([k, e]) => `${k} >5cm ${(100 * e.f5 / tot._.stand).toFixed(1)}% >10cm ${(100 * e.f10 / tot._.stand).toFixed(1)}%`).join(' | '), '| pops/min', (tot._.pops / (tot._.stand / 3600)).toFixed(1), 'pops60/min', (tot._.p60 / (tot._.stand / 3600)).toFixed(1));
if (logs.length) console.log('LOGS', logs.slice(0, 5).join('\n'));
await browser.close();
