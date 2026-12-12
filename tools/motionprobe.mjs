#!/usr/bin/env node
// Motion probe over full AI-vs-AI fights: worst / p99.9 joint rotation per sim step (deg), the rate-limiter activity and foot skating.
//   node tools/motionprobe.mjs "kodiak:zephyr,talon:aegis" [--seeds 2] [--steps 5400] [--raw 1]
// Foot skate = a grounded foot sole (y < 4 cm) moving faster than 0.3 m/s while the bot is in locomotion (not hit, not in a strike lunge).
import { open, ready } from './lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const pairs = (args[0] ?? 'kodiak:zephyr').split(',').map((s) => s.split(':'));
const SEEDS = Number(opt('seeds', 2)), STEPS = Number(opt('steps', 5400)), RAW = opt('raw', '0') === '1';
const { browser, page, logs } = await open('scene=fight&quality=low&difficulty=3' + (process.env.EXTRA ?? ''), 320, 180);
await ready(page);
await page.evaluate(() => __bb.setTimeScale(0));
const NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'upperArmR', 'forearmL', 'forearmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
let all = { jerk8: 0, jerk14: 0, jerkSum: 0, per: {}, frames: 0, over30: 0, over36: 0, over40: 0, worst: 0, worstJ: '', worstMove: '', skateF: 0, groundF: 0, skateMax: 0, limited: 0, req: 0, hist: new Array(80).fill(0) };
for (const [a, b] of pairs) {
  for (let s = 1; s <= SEEDS; s++) {
    await page.evaluate(async ([a, b, s, raw]) => {
      await __bb.goto('fight', { a, b, seed: String(s), difficulty: '3', theme: 'rustbelt' });
      __bb.setTimeScale(0); __bb.skipTo('fight');
      const sc = __bb.scene();
      for (const f of sc.fighters) f.anim.rateLimit = !raw;
      const st = { jerk8: 0, jerk14: 0, jerkSum: 0, frames: 0, over30: 0, over36: 0, over40: 0, worst: 0, worstJ: '', worstMove: '', skateF: 0, groundF: 0, skateMax: 0, hist: new Array(80).fill(0), per: {} };
      const prevQ = sc.fighters.map((f) => f.anim.currQ.map((q) => q.clone()));
      const prevFoot = sc.fighters.map(() => [null, null]);
      const prevD = sc.fighters.map(() => new Array(17).fill(0));
      const V = sc.fighters[0].bot.root.position.clone();
      const orig = sc.world.update.bind(sc.world);
      sc.world.update = (dt) => {
        orig(dt);
        for (let fi = 0; fi < 2; fi++) {
          const f = sc.fighters[fi]; const q = f.anim.currQ;
          for (let j = 0; j < 17; j++) {
            const d = 2 * Math.acos(Math.min(1, Math.abs(prevQ[fi][j].dot(q[j])))) * 57.29578;
            prevQ[fi][j].copy(q[j]);
            const jr = Math.abs(d - prevD[fi][j]); prevD[fi][j] = d;
            if (f.state === 'ko') continue;
            st.jerkSum += jr; if (jr > 8) st.jerk8++; if (jr > 14) st.jerk14++;
            st.frames++;
            st.hist[Math.min(79, Math.floor(d))]++;
            if (d > 30) st.over30++; if (d > 36) st.over36++; if (d > 40) st.over40++;
            const mk = f.moveId || ('~' + f.state);
            const pm = (st.per[mk] ??= { n: 0, max: 0, j: '', over40: 0 });
            pm.n++; if (d > pm.max) { pm.max = d; pm.j = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'uaR', 'faL', 'faR', 'hL', 'hR', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR'][j]; } if (d > 40) pm.over40++;
            if (d > st.worst) { st.worst = d; st.worstJ = ['pelvis', 'spine', 'chest', 'neck', 'head', 'uaL', 'uaR', 'faL', 'faR', 'hL', 'hR', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR'][j]; st.worstMove = f.state + ':' + f.moveId; }
          }
          if (f.state === 'idle' || (f.state === 'move' && f.runner.cm && f.runner.cm.def.kind !== 'strike' && f.runner.cm.def.kind !== 'special' && f.runner.cm.def.kind !== 'dodge')) {
            for (let k = 0; k < 2; k++) {
              const foot = f.bot.sockets[k === 0 ? 'foot.L.sole' : 'foot.R.sole'];
              foot.getWorldPosition(V);
              const pf = prevFoot[fi][k];
              const lf = f.anim.loco.feet[f.anim.idxOf(k === 0 ? 'L' : 'R')];
              // only a foot the locomotion layer holds PLANTED counts (a swinging foot skimming the floor is a step, not a slide)
              if (pf && V.y < 0.012 && pf.y < 0.012 && lf.planted && f.anim.loco.air < 0.05) {
                st.groundF++;
                const sp = Math.hypot(V.x - pf.x, V.z - pf.z) / dt;
                if (sp > 0.3) st.skateF++;
                if (sp > st.skateMax) st.skateMax = sp;
              }
              prevFoot[fi][k] = { x: V.x, y: V.y, z: V.z };
            }
          } else prevFoot[fi][0] = prevFoot[fi][1] = null;
        }
      };
      window.__mp = st;
    }, [a, b, s, RAW]);
    for (let i = 0; i < STEPS; i += 900) {
      await page.evaluate((n) => __bb.step(n), 900);
      const done = await page.evaluate(() => !!__bb.getState().details.outcome);
      if (done) break;
    }
    const st = await page.evaluate(() => { const sc = __bb.scene(); return { ...window.__mp, limited: sc.fighters.reduce((t, f) => t + f.anim.limited, 0), req: Math.max(...sc.fighters.map((f) => f.anim.maxRequested)) * 57.29578, o: sc.world.outcome?.method }; });
    all.jerk8 += st.jerk8; all.jerk14 += st.jerk14; all.jerkSum += st.jerkSum; all.frames += st.frames; all.over30 += st.over30; all.over36 += st.over36; all.over40 += st.over40; all.skateF += st.skateF; all.groundF += st.groundF; all.limited += st.limited;
    all.req = Math.max(all.req, st.req);
    for (const [k, v] of Object.entries(st.per)) { const q = (all.per[k] ??= { n: 0, max: 0, j: '', over40: 0 }); q.n += v.n; q.over40 += v.over40; if (v.max > q.max) { q.max = v.max; q.j = v.j; } } all.skateMax = Math.max(all.skateMax, st.skateMax);
    if (st.worst > all.worst) { all.worst = st.worst; all.worstJ = st.worstJ; all.worstMove = st.worstMove; }
    for (let i = 0; i < 80; i++) all.hist[i] += st.hist[i];
    console.log(a + ':' + b, s, st.o, 'worst', st.worst.toFixed(1), st.worstJ, st.worstMove, '>36:', st.over36, '>40:', st.over40, 'skate%', (100 * st.skateF / Math.max(1, st.groundF)).toFixed(1), 'skateMax', st.skateMax.toFixed(2), 'limiter', st.limited, 'req', st.req.toFixed(0));
  }
}
let acc = 0, p999 = 0; for (let i = 0; i < 80; i++) { acc += all.hist[i]; if (acc >= all.frames * 0.999 && !p999) p999 = i; }
console.log('TOTAL joint-frames', all.frames, 'worst', all.worst.toFixed(1), all.worstJ, all.worstMove, 'p99.9', p999, 'deg; >30:', all.over30, '>36:', all.over36, '>40:', all.over40, '| skate%', (100 * all.skateF / Math.max(1, all.groundF)).toFixed(2), 'skateMax m/s', all.skateMax.toFixed(2), '| limiter steps', all.limited, 'max requested deg', all.req.toFixed(0));
console.log('JERK (frame-to-frame change of joint speed): mean', (all.jerkSum / Math.max(1, all.frames)).toFixed(3), 'deg/frame^2; >8:', (1000 * all.jerk8 / Math.max(1, all.frames)).toFixed(2), 'per 1000 joint-frames; >14:', (1000 * all.jerk14 / Math.max(1, all.frames)).toFixed(2));
console.log('PER MOVE max deg/frame (joint) [frames >40]:');
console.log(Object.entries(all.per).sort((x, y) => y[1].max - x[1].max).map(([k, v]) => `${k} ${v.max.toFixed(0)}(${v.j})${v.over40 ? '[' + v.over40 + ']' : ''}`).join('  '));
if (logs.length) console.log('LOGS', logs.slice(0, 5).join('\n'));
await browser.close();
