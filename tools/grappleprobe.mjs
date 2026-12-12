#!/usr/bin/env node
// Grapple audit: every grapple x maker pairs, started from a fresh clinch at mid-ring. Reports hand-to-anchor error (the held wrist vs its anchor; target < 5 cm
// once a hold has settled), the worst moment, the victim's end state and whether anybody left the ring.
//   SHOTS_PORT=5761 node tools/grapplprobe.mjs [--ids plumKnee,hipThrow,slam] [--pairs 12] [--settle 0.2]
import { open, ready } from './lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const IDS = opt('ids', 'plumKnee,hipThrow,slam').split(',');
const NP = +opt('pairs', 12), SETTLE = +opt('settle', 0.2);
const MAKERS = ['kodiak', 'zephyr', 'talon', 'volta', 'aegis', 'scrapyard'];
const pairs = [];
for (let i = 0; i < NP; i++) pairs.push([MAKERS[i % 6], MAKERS[(i * 5 + 1 + Math.floor(i / 6)) % 6]]);
const { browser, page, logs } = await open('scene=fight&quality=low&difficulty=1', 320, 180);
await ready(page, 120000);
await page.evaluate(() => __bb.setTimeScale(0));
const all = {};
for (const [a, b] of pairs) {
  await page.evaluate(async ([a, b]) => { await __bb.goto('fight', { a, b, seed: '3', difficulty: '1' }); __bb.setTimeScale(0); __bb.skipTo('fight'); }, [a, b]);
  for (const id of IDS) {
    const r = await page.evaluate(([id, SETTLE]) => {
      const s = __bb.scene(); s.ai[0].paused = true; s.ai[1].paused = true;
      const w = s.world; const [fa, fb] = s.fighters;
      for (const f of [fa, fb]) { f.hp = f.hp; }
      fa.reset(-0.9, 0, Math.PI / 2); fb.reset(0.9, 0, -Math.PI / 2); w.live = true; w.over = false;
      for (let i = 0; i < 40; i++) w.update(1 / 60);
      w.tryClinch(fa, fb);
      for (let k = 0; k < 45; k++) w.update(1 / 60);
      const ok = w.gs.start(fa, fb, id);
      const V = fa.anim.aim[0].constructor; const tmp = new V(), tw = new V();
      let sum = 0, n = 0, max = 0, maxT = 0, maxWho = '', ringMax = 0;
      let g = w.gs.g; const dur = g ? g.def.dur : 0;
      for (let i = 0; i < 400 && w.gs.active; i++) {
        w.update(1 / 60); g = w.gs.g; if (!g) break;
        ringMax = Math.max(ringMax, Math.hypot(fa.x, fa.z), Math.hypot(fb.x, fb.z));
        for (const f of [fa, fb]) for (let k = 0; k < 2; k++) {
          const h = w.gs.holdFor(g, f, k, SETTLE, 0.05); if (!h) continue;
          const p = f === fa ? fb : fa;
          w.gs.handTarget(f, p, k, h, tmp); f.bot.joints.hand[f.anim.sideOf(k)].getWorldPosition(tw);
          const e = tw.distanceTo(tmp); sum += e; n++; if (e > max) { max = e; maxT = g.t; maxWho = (f === fa ? 'A' : 'V') + k + h.a; }
        }
      }
      for (let i = 0; i < 90; i++) w.update(1 / 60);
      return { ok, mean: n ? sum / n : 0, max, maxT, maxWho, end: fb.state, endA: fa.state, ringMax, over: w.over };
    }, [id, SETTLE]);
    (all[id] ??= []).push({ pair: a + ':' + b, ...r });
  }
}
for (const id of IDS) {
  const rows = all[id];
  const mean = rows.reduce((t, r) => t + r.mean, 0) / rows.length;
  const worst = rows.slice().sort((x, y) => y.max - x.max)[0];
  console.log(id.padEnd(9), 'pairs', rows.length, 'started', rows.filter((r) => r.ok).length, 'mean err', (mean * 100).toFixed(1) + ' cm', 'worst', (worst.max * 100).toFixed(0) + ' cm', worst.pair, worst.maxWho, 'at', worst.maxT.toFixed(2), '| ends', [...new Set(rows.map((r) => r.end))].join('/'), 'ringMax', Math.max(...rows.map((r) => r.ringMax)).toFixed(2), rows.some((r) => r.over) ? 'MATCH ENDED' : '');
  if (args.includes('--verbose')) for (const r of rows) console.log('   ', r.pair, (r.mean * 100).toFixed(1), (r.max * 100).toFixed(0), r.maxWho, r.maxT.toFixed(2), r.end);
}
if (logs.length) console.log('LOGS', logs.slice(0, 5).join('\n'));
await browser.close();
