#!/usr/bin/env node
// AI-vs-AI batch: node tools/simbatch.mjs "kodiak:zephyr,talon:aegis,..." --seeds 3 --difficulty 3 [--chunk 600]
// Loads one page, then for each matchup/seed navigates the fight scene (spectator AI vs AI) and steps the sim until the match ends.
// Options: --styles balanced:counter (styleA:styleB), --seeds, --difficulty, --chunk.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.SHOTS_PORT ?? 5199);
const BASE = `http://localhost:${PORT}/`;
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const pairs = (args[0] ?? 'kodiak:zephyr').split(',').map((s) => s.split(':'));
const SEEDS = Number(opt('seeds', 2));
const DIFF = opt('difficulty', '3');
const STY = (opt('styles', '') || ':').split(':');
const ALL_STYLES = ['balanced', 'aggressor', 'counter', 'outboxer', 'brawler', 'limb'];
const CHUNK = Number(opt('chunk', 900));
const serverUp = async () => { try { return (await fetch(BASE)).ok; } catch { return false; } };
let server = null;
if (!(await serverUp())) {
  server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 80 && !(await serverUp()); i++) await new Promise((r) => setTimeout(r, 250));
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
const errors = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver/.test(t)) errors.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack ?? '')));
await page.goto(`${BASE}?scene=fight&quality=low&difficulty=${DIFF}`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 90000 });
await page.evaluate(() => window.__bb.setTimeScale(0));
const rows = [];
for (const [a, b] of pairs) {
  for (let s = 1; s <= SEEDS; s++) {
    await page.evaluate(async ([a, b, s, d, sa, sb]) => { const o = { a, b, seed: String(s), difficulty: d, theme: 'rustbelt' }; if (sa) o.styleA = sa; if (sb) o.styleB = sb; await window.__bb.goto('fight', o); window.__bb.setTimeScale(0); window.__bb.skipTo('fight'); }, [a, b, s, DIFF, STY[0] === 'rand' ? ALL_STYLES[(s * 7 + a.length * 3) % 6] : STY[0], STY[1] === 'rand' ? ALL_STYLES[(s * 5 + b.length * 11 + 2) % 6] : STY[1]]);
    let st = null;
    for (let i = 0; i < 80; i++) {
      await page.evaluate((n) => window.__bb.step(n), CHUNK);
      st = await page.evaluate(() => window.__bb.getState().details);
      if (st.outcome || st.round >= 3 && st.time > 61) break;
    }
    const f = st.fighters;
    const det = [...f[0].detached, ...f[1].detached].filter((k) => !k.startsWith('fist')).length;
    const dr = st.director;
    const cam = st.camera ?? {}; const ls = cam.lengths ?? []; const mv = new Set([...Object.keys(f[0].moves ?? {}), ...Object.keys(f[1].moves ?? {})]);
    rows.push({ cuts: cam.cuts, shortCuts: cam.shortCuts, minLen: +(cam.lenMin ?? 0).toFixed(2), avgLen: +((cam.lenSum ?? 0) / Math.max(1, cam.lenN ?? 1)).toFixed(2), impacts: cam.impacts, lineX: cam.lineCrosses, replays: st.replays, said: st.commentary?.said, variety: mv.size, a, b, s, rounds: st.round, spm: dr.strikesPerMin, quiet: dr.quietPct, idle: dr.idlePct, ex: dr.exchanges, cnt: dr.counters, thrown: [f[0].thrown, f[1].thrown], landed: [f[0].landed, f[1].landed], blk: [f[0].blocked, f[1].blocked], evd: [f[0].evaded, f[1].evaded], par: [f[0].parried, f[1].parried], kd: [f[0].knockdowns, f[1].knockdowns], cl: [f[0].clinches, f[1].clinches], method: st.outcome?.method ?? 'none', winner: st.outcome?.winner, time: st.outcome?.time ?? st.time, det, hits: st.hits, hp: [f[0].hpPct, f[1].hpPct], gone: [f[0].detached.join('+'), f[1].detached.join('+')], parts: [f[0].hp, f[1].hp], combo: [f[0].maxCombo, f[1].maxCombo], sp: [f[0].specials, f[1].specials], dodges: [f[0].dodges, f[1].dodges] });
    console.log(JSON.stringify(rows[rows.length - 1]));
  }
}
const n = rows.length;
const avg = (k) => (rows.reduce((t, r) => t + k(r), 0) / n).toFixed(1);
const methods = {};
for (const r of rows) methods[r.method] = (methods[r.method] ?? 0) + 1;
const spU = rows.reduce((t, r) => t + r.sp[0][0] + r.sp[1][0], 0), spH = rows.reduce((t, r) => t + r.sp[0][1] + r.sp[1][1], 0), dd = rows.reduce((t, r) => t + r.dodges[0] + r.dodges[1], 0);
const sum = (k) => rows.reduce((t, r) => t + r[k][0] + r[k][1], 0);
console.log('PER MATCH thrown', (sum('thrown') / n).toFixed(1), 'landed', (sum('landed') / n).toFixed(1), 'blocked', (sum('blk') / n).toFixed(1), 'evaded', (sum('evd') / n).toFixed(1), 'parried', (sum('par') / n).toFixed(1), 'knockdowns', (sum('kd') / n).toFixed(2), 'clinches', (sum('cl') / n).toFixed(2), 'spm', avg((r) => r.spm), 'quiet%', avg((r) => r.quiet), 'idle%', avg((r) => r.idle));
console.log('CAMERA cuts/match', avg((r) => r.cuts), 'impact cuts', avg((r) => r.impacts), 'cuts<1.5s (non-impact)', avg((r) => r.shortCuts), 'avg shot len', avg((r) => r.avgLen), 'min shot len', Math.min(...rows.map((r) => r.minLen)).toFixed(2), 'line crosses', avg((r) => r.lineX), 'replays/match', avg((r) => r.replays), 'commentary lines/match', avg((r) => r.said), 'distinct moves/match', avg((r) => r.variety));
console.log('SPECIALS used', spU, 'landed', spH, 'rate', (spH / Math.max(1, spU)).toFixed(2), 'dodges/match', (dd / n).toFixed(1));
console.log('SUMMARY n=' + n + ' avgTime=' + avg((r) => r.time) + ' avgDetach=' + avg((r) => r.det) + ' avgHits=' + avg((r) => r.hits), JSON.stringify(methods));
if (errors.length) console.log('ERRORS:\n' + errors.slice(0, 12).join('\n'));
await browser.close();
if (server) server.kill();
