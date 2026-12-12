#!/usr/bin/env node
// Part specials + coach experiment over many AI-vs-AI matches (full-maker builds so every fist and leg special appears):
//   SHOTS_PORT=5771 node tools/specialstats.mjs [--n 36] [--difficulty 3] [--seed0 1] [--coach 1] [--mix 0] [--json out.json]
// prints: ending distribution, detachments, specials used / landed / blocked per special (= per part), temperament moods, and (with --coach 1) the effect of the
// yells: fighter 0 gets a 12 s baseline then each of the 7 yells for 12 s in turn; plans / hits per target part and strikes per second are compared with the baseline.
// Parallel runs: start several processes with different --seed0 and --json files, then `node tools/specialstats.mjs --merge a.json,b.json,c.json` prints the combined report.
import { readFileSync, writeFileSync } from 'node:fs';
import { open, ready } from './lib.mjs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const N = Number(opt('n', 36)), DIFF = opt('difficulty', '3'), SEED0 = Number(opt('seed0', 1)), COACH = opt('coach', '0') === '1', MIX = opt('mix', '0') === '1';
const MAKERS = ['kodiak', 'zephyr', 'talon', 'volta', 'aegis', 'scrapyard'];
const SLOTS = ['head', 'chest', 'core', 'arms', 'fists', 'legs'];
const CMDS = ['attack', 'defend', 'head', 'body', 'legs', 'arms', 'special'];
const MERGE = opt('merge', '');
let browser = null, page = null, logs = [];
let rows = [];
if (MERGE) for (const f of MERGE.split(',')) rows.push(...JSON.parse(readFileSync(f, 'utf8')));
else {
({ browser, page, logs } = await open(`scene=fight&quality=low&difficulty=${DIFF}`, 320, 180));
await ready(page, 120000);
await page.evaluate(() => __bb.setTimeScale(0));
}
const buildOf = (m, i) => {
  if (!MIX) return MAKERS[m];
  // a random mixed build: every slot from a pseudo random maker
  const r = (k) => MAKERS[(m * 7 + i * 3 + k * 5 + Math.floor(m / 6) * 2) % 6];
  return SLOTS.map((s, k) => `${s}:${r(k)}`).join(',');
};
for (let m = 0; m < (MERGE ? 0 : N); m++) {
  const s = SEED0 + m;
  const a = buildOf(m % 6, 0), b = buildOf((m * 5 + 1 + Math.floor(m / 6)) % 6, 1);
  await page.evaluate(async ([a, b, s, d]) => { await __bb.goto('fight', { a, b, seed: String(s), difficulty: d, theme: 'rustbelt' }); __bb.setTimeScale(0); __bb.skipTo('fight'); const sc = __bb.scene(); window.__acc = { prev: [0, 0], samples: {} }; if (window.__coachOff !== false) sc.director.coach.enemyCorner = false; }, [a, b, s, DIFF]);
  let st = null, steps = 0;
  const sched = COACH ? 12 : 0; // seconds per window
  let lastCmd = -1;
  for (let i = 0; i < 400; i++) {
    const t = steps / 60;
    if (COACH) {
      const w = Math.floor(t / sched);
      // window 0 baseline, windows 1..7 the cmds, then baseline again, repeat
      const slot = w % 8;
      if (slot > 0 && slot !== lastCmd && Math.floor((t % (sched * 8)) / sched) === slot) { lastCmd = slot; await page.evaluate((c) => __bb.coach(c), CMDS[slot - 1]); }
    }
    await page.evaluate((n) => { __bb.step(n); const sc = __bb.scene(); const f = sc.fighters[0]; const key = sc.director.temper[0].coachKey; const A = window.__acc; const d = f.thrown - A.prev[0]; A.prev[0] = f.thrown; const e = (A.samples[key] ??= { t: 0, thrown: 0, landed: 0, dist: 0, n: 0 }); e.t += n / 60; e.thrown += d; e.n++; e.dist += f.opponentDist; }, 60);
    steps += 60;
    st = await page.evaluate(() => __bb.getState().details);
    if (st.outcome) break;
  }
  const f = st.fighters;
  const det = [...f[0].detached, ...f[1].detached].filter((k) => !k.startsWith('fist')).length;
  const acc = await page.evaluate(() => window.__acc.samples);
  rows.push({ a, b, s, quiet: st.director.quietPct, quietRaw: st.director.quietRawPct, kd: f[0].knockdowns + f[1].knockdowns, thrown: f[0].thrown + f[1].thrown, landed: f[0].landed + f[1].landed, method: st.outcome?.method ?? 'none', time: st.outcome?.time ?? st.time, det, specials: st.specials, temper: st.temper, coach: st.coach, acc, spm: st.director.strikesPerMin, hp: [f[0].hpPct, f[1].hpPct] });
  console.log(m, String(a).slice(0, 14), 'vs', String(b).slice(0, 14), s, st.outcome?.method ?? 'none', 't=' + (st.outcome?.time ?? st.time).toFixed(0), 'det', det, 'sp', Object.entries(st.specials).map(([k, v]) => `${k}${v.uses}/${v.hits}`).join(' '));
}
const n = rows.length;
const methods = {};
for (const r of rows) methods[r.method] = (methods[r.method] ?? 0) + 1;
console.log('ENDINGS (n=' + n + ')', Object.entries(methods).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${v} (${((100 * v) / n).toFixed(0)}%)`).join(' | '));
console.log('quiet% (dead air)', (rows.reduce((t, r) => t + (r.quiet ?? 0), 0) / n).toFixed(1), ' raw (counts / clinches included)', (rows.reduce((t, r) => t + (r.quietRaw ?? 0), 0) / n).toFixed(1), ' knockdowns/match', (rows.reduce((t, r) => t + (r.kd ?? 0), 0) / n).toFixed(2), ' thrown/match', (rows.reduce((t, r) => t + (r.thrown ?? 0), 0) / n).toFixed(1), ' landed/match', (rows.reduce((t, r) => t + (r.landed ?? 0), 0) / n).toFixed(1));
console.log('avg detachments', (rows.reduce((t, r) => t + r.det, 0) / n).toFixed(2), ' avg time', (rows.reduce((t, r) => t + r.time, 0) / n).toFixed(0), 's  strikes/min', (rows.reduce((t, r) => t + r.spm, 0) / n).toFixed(1));
const sp = {};
for (const r of rows) for (const [k, v] of Object.entries(r.specials)) { const e = (sp[k] ??= { uses: 0, hits: 0, blocked: 0, damage: 0, matches: 0 }); e.uses += v.uses; e.hits += v.hits; e.blocked += v.blocked; e.damage += v.damage; if (v.uses) e.matches++; }
console.log('SPECIALS per part (uses / landed / blocked / avg damage per landed / matches with use)');
for (const k of ['piston', 'jet', 'saw', 'tesla', 'bash', 'wreck', 'quake', 'knee', 'blade', 'sweep', 'ram', 'flame']) { const e = sp[k] ?? { uses: 0, hits: 0, blocked: 0, damage: 0, matches: 0 }; console.log(' ', k.padEnd(7), String(e.uses).padStart(4), String(e.hits).padStart(4), String(e.blocked).padStart(4), (e.damage / Math.max(1, e.hits)).toFixed(0).padStart(5), String(e.matches).padStart(4)); }
const tot = Object.values(sp).reduce((t, e) => t + e.uses, 0);
console.log('specials per match', (tot / n).toFixed(2));
const arch = {};
for (const r of rows) for (const t of r.temper) arch[t.archetype] = (arch[t.archetype] ?? 0) + 1;
console.log('archetypes', JSON.stringify(arch), ' moods', JSON.stringify(rows.reduce((o, r) => { for (const t of r.temper) o[t.mood] = (o[t.mood] ?? 0) + 1; return o; }, {})));
if (COACH) {
  const plan = {}, land = {}, acc = {};
  for (const r of rows) {
    const t = r.temper[0];
    for (const [k, row] of Object.entries(t.planned)) for (const [p, c] of Object.entries(row)) { (plan[k] ??= {})[p] = (plan[k][p] ?? 0) + c; }
    for (const [k, row] of Object.entries(t.landed)) for (const [p, c] of Object.entries(row)) { (land[k] ??= {})[p] = (land[k][p] ?? 0) + c; }
    for (const [k, e] of Object.entries(r.acc)) { const a = (acc[k] ??= { t: 0, thrown: 0, dist: 0, n: 0 }); a.t += e.t; a.thrown += e.thrown; a.dist += e.dist; a.n += e.n; }
  }
  const share = (row, keys) => { const tot = Object.values(row ?? {}).reduce((x, y) => x + y, 0); const k = keys.reduce((x, y) => x + ((row ?? {})[y] ?? 0), 0); return tot ? (100 * k / tot).toFixed(0) + '% (n=' + tot + ')' : '-'; };
  const GROUP = { head: ['head'], body: ['chest', 'core'], legs: ['legs', 'legL', 'legR'], arms: ['arms', 'armL', 'armR', 'fistL', 'fistR'] };
  console.log('COACH EFFECT: share of strike plans aiming at the group / share of landed hits on the group, order vs baseline');
  for (const c of ['head', 'body', 'legs', 'arms']) console.log(' ', c.padEnd(5), 'plans', share(plan[c], GROUP[c]), 'vs none', share(plan.none, GROUP[c]), '| hits', share(land[c], GROUP[c]), 'vs none', share(land.none, GROUP[c]));
  console.log('  strikes per second / avg distance (m) by order:', Object.entries(acc).filter(([k]) => !k.includes('+')).map(([k, a]) => `${k} ${(a.thrown / Math.max(1, a.t)).toFixed(2)}/${(a.dist / Math.max(1, a.n)).toFixed(2)}`).join(' | '));
  const spUse = {};
  for (const r of rows) { const mv = r.temper[0]; void mv; }
  console.log('  coach stats (first match)', JSON.stringify(rows[0].coach));
}
const out = opt('json', '');
if (out) writeFileSync(out, JSON.stringify(rows));
if (logs.length) console.log('LOGS', logs.slice(0, 6).join('\n'));
if (browser) await browser.close();
