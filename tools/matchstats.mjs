#!/usr/bin/env node
// Statistics over many AI-vs-AI matches (random maker pairs and styles): ending distribution, detachments, activity, per-style behaviour.
//   SHOTS_PORT=5731 node tools/matchstats.mjs [--n 36] [--difficulty 3] [--seed0 1] [--chunk 900] [--json out.json] [--styles a:b]
import { writeFileSync } from 'node:fs';
import { open, ready } from './lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const N = Number(opt('n', 36)), DIFF = opt('difficulty', '3'), SEED0 = Number(opt('seed0', 1)), CHUNK = Number(opt('chunk', 900));
const MAKERS = ['kodiak', 'zephyr', 'talon', 'volta', 'aegis', 'scrapyard'];
const STYLES = ['balanced', 'aggressor', 'counter', 'outboxer', 'brawler', 'limb'];
const FIXED = opt('styles', '').split(':');
const { browser, page, logs } = await open(`scene=fight&quality=low&difficulty=${DIFF}`, 320, 180);
await ready(page, 120000);
await page.evaluate(() => __bb.setTimeScale(0));
const rows = [];
for (let m = 0; m < N; m++) {
  const s = SEED0 + m;
  // deterministic pseudo random schedule: every maker and every style appears evenly
  const a = MAKERS[m % 6], b = MAKERS[(m * 5 + 1 + Math.floor(m / 6)) % 6];
  const sa = FIXED[0] || STYLES[(m * 7 + 3) % 6], sb = FIXED[1] || STYLES[(m * 5 + Math.floor(m / 6) + 1) % 6];
  await page.evaluate(async ([a, b, s, d, sa, sb]) => { await __bb.goto('fight', { a, b, seed: String(s), difficulty: d, theme: 'rustbelt', styleA: sa, styleB: sb }); __bb.setTimeScale(0); __bb.skipTo('fight'); }, [a, b, s, DIFF, sa, sb]);
  await page.evaluate(() => { const w = __bb.scene().world; window.__rolls = []; const o = w.rollGetUp.bind(w); w.rollGetUp = (f) => { o(f); window.__rolls.push([+f.hpPct().toFixed(2), f.getUpAt === Infinity ? 1 : 0, f.lieDir, f.knockdowns]); }; });
  let st = null;
  for (let i = 0; i < 90; i++) {
    await page.evaluate((n) => __bb.step(n), CHUNK);
    st = await page.evaluate(() => __bb.getState().details);
    if (st.outcome) break;
  }
  const f = st.fighters, dr = st.director;
  const det = [...f[0].detached, ...f[1].detached].filter((k) => !k.startsWith('fist')).length;
  const rolls = await page.evaluate(() => window.__rolls);
  const tele = await page.evaluate(() => __bb.scene().director.brains.map((b) => ({ ...b.tele, style: b.style.id })));
  const gr = await page.evaluate(() => { const g = __bb.scene().world.gs; return { n: g.count, ids: { ...g.started }, by: [...g.byAtk], stats: JSON.parse(JSON.stringify(g.stats)) }; });
  rows.push({ gr, a, b, s, sa, sb, method: st.outcome?.method ?? 'none', winner: st.outcome?.winner, time: st.outcome?.time ?? st.time, det, thrown: [f[0].thrown, f[1].thrown], landed: [f[0].landed, f[1].landed], spm: dr.strikesPerMin, ex: dr.exchanges, probes: dr.probes, counters: dr.counters, idle: dr.idlePct, quiet: dr.quietPct, kd: [f[0].knockdowns, f[1].knockdowns], cl: [f[0].clinches, f[1].clinches], variety: new Set([...Object.keys(f[0].moves), ...Object.keys(f[1].moves)]).size, tele, replays: st.replays, rounds: st.round, hp: [f[0].hp, f[1].hp], rolls, hpPct: [f[0].hpPct, f[1].hpPct], detList: [f[0].detached, f[1].detached] });
  console.log(m, a + ':' + b, sa + ':' + sb, s, st.outcome?.method ?? 'none', 't=' + (st.outcome?.time ?? st.time).toFixed(0), 'det', det, 'spm', dr.strikesPerMin, 'static', JSON.stringify(tele.map((t) => [+(t.staticT ?? 0).toFixed(1), +(t.staticMax ?? 0).toFixed(1)])));
}
const n = rows.length;
const avg = (fn) => (rows.reduce((t, r) => t + fn(r), 0) / n);
const methods = {};
for (const r of rows) methods[r.method] = (methods[r.method] ?? 0) + 1;
console.log('ENDINGS (n=' + n + ')', Object.entries(methods).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v} (${((100 * v) / n).toFixed(0)}%)`).join(' | '));
console.log('avg detachments', avg((r) => r.det).toFixed(2), ' avg match time', avg((r) => r.time).toFixed(0), 's  strikes/min', avg((r) => r.spm).toFixed(1), ' exchanges/min', avg((r) => (r.ex * 60) / Math.max(1, r.time)).toFixed(1), ' idle%', avg((r) => r.idle).toFixed(2), ' quiet%', avg((r) => r.quiet).toFixed(1), ' variety', avg((r) => r.variety).toFixed(1), ' replays', avg((r) => r.replays).toFixed(1));
console.log('knockdowns/match', avg((r) => r.kd[0] + r.kd[1]).toFixed(2), 'clinches/match', avg((r) => r.cl[0] + r.cl[1]).toFixed(2), 'counters', avg((r) => r.counters).toFixed(1), 'probes', avg((r) => r.probes).toFixed(1), 'landed/thrown', (rows.reduce((t, r) => t + r.landed[0] + r.landed[1], 0) / rows.reduce((t, r) => t + r.thrown[0] + r.thrown[1], 1)).toFixed(2));
// per-style behaviour (per fighter)
const per = {};
rows.forEach((r) => r.tele.forEach((t, i) => {
  const p = (per[t.style] ??= { n: 0, time: 0, strikes: 0, fwd: 0, back: 0, side: 0, still: 0, dist: 0, distT: 0, def: {}, moves: {}, staticMax: 0, staticT: 0, guard: 0, counters: 0, feints: 0 });
  p.n++; p.time += r.time; p.strikes += r.thrown[i]; p.fwd += t.fwdT ?? 0; p.back += t.backT ?? 0; p.side += t.sideT ?? 0; p.still += t.stillT ?? 0; p.dist += t.distSum ?? 0; p.distT += t.distT ?? 0;
  p.staticMax = Math.max(p.staticMax, t.staticMax ?? 0); p.staticT += t.staticT ?? 0; p.guard += t.guardT ?? 0; p.counters += t.counters; p.feints += t.feints;
  for (const [k, v] of Object.entries(t.defenses)) p.def[k] = (p.def[k] ?? 0) + v;
  for (const [k, v] of Object.entries(t.moves)) p.moves[k] = (p.moves[k] ?? 0) + v;
}));
for (const [k, p] of Object.entries(per)) {
  const tt = Math.max(1, p.fwd + p.back + p.side + p.still);
  const mv = Object.entries(p.moves).sort((x, y) => y[1] - x[1]).map(([a, b]) => `${a}${Math.round((100 * b) / Math.max(1, p.strikes))}`).join(' ');
  const df = Object.entries(p.def).sort((x, y) => y[1] - x[1]).map(([a, b]) => `${a}${b}`).join(' ');
  console.log(k.padEnd(10), 'n', p.n, 'str/min', ((p.strikes * 60) / p.time).toFixed(1), 'walk fwd/back/side/still %', [p.fwd, p.back, p.side, p.still].map((x) => ((100 * x) / tt).toFixed(0)).join('/'), 'avg dist', (p.dist / Math.max(1, p.distT)).toFixed(2), 'static% ', ((100 * p.staticT) / p.time).toFixed(1), 'staticMax', p.staticMax.toFixed(1), '| moves%', mv, '| def', df);
}
const gids = {}; const gerr = {}; const gper = {};
rows.forEach((r) => { for (const [k, v] of Object.entries(r.gr.ids)) gids[k] = (gids[k] ?? 0) + v; for (const [k, v] of Object.entries(r.gr.stats)) { const e = (gerr[k] ??= { n: 0, sum: 0, max: 0 }); e.n += v.samples; e.sum += v.errSum; e.max = Math.max(e.max, v.errMax); }
  r.tele.forEach((t, i) => { const p = (gper[t.style] ??= { n: 0, g: 0 }); p.n++; p.g += r.gr.by[i]; }); });
console.log('GRAPPLES/match', avg((r) => r.gr.n).toFixed(2), 'by id', JSON.stringify(gids), '| per style (per fighter-match)', Object.entries(gper).map(([k, p]) => `${k} ${(p.g / p.n).toFixed(2)}`).join(' '));
console.log('GRAPPLE hand error (m) mean/max', Object.entries(gerr).map(([k, e]) => `${k} ${(e.sum / Math.max(1, e.n)).toFixed(3)}/${e.max.toFixed(2)}`).join(' | '));
const out = opt('json', '');
if (out) writeFileSync(out, JSON.stringify(rows));
if (logs.length) console.log('LOGS', logs.slice(0, 6).join('\n'));
await browser.close();
