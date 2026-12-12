#!/usr/bin/env node
// Fight reel: loads ?scene=fight&..., steps the deterministic sim and screenshots every K steps, then tiles frames into contact sheets.
//   node tools/reel.mjs <name> "<query>" [--from 0] [--to 1800] [--every 6] [--w 640 --h 360] [--cols 4] [--per 24] [--quality low|high] [--pre "js"] [--skip 1]
// Output: tools/shots/reel/<name>/f0000.png ... and <name>_sheetN.png in tools/shots/.  HUD overlays are part of the page screenshot.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const name = args[0];
const query = args[1] ?? 'scene=fight';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const PORT = Number(process.env.SHOTS_PORT ?? 5699);
const BASE = `http://localhost:${PORT}/`;
const FROM = Number(opt('from', 0)), TO = Number(opt('to', 1800)), EVERY = Number(opt('every', 6));
const W = Number(opt('w', 640)), H = Number(opt('h', 360)), COLS = Number(opt('cols', 4)), PER = Number(opt('per', 24));
const QUALITY = opt('quality', 'low'), PRE = opt('pre', ''), SKIP = opt('skip', '1') === '1';
const dir = join(root, 'tools', 'shots', 'reel', name);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver|swiftshader/i.test(t)) errors.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack ?? '')));
await page.goto(`${BASE}?${query}&quality=${QUALITY}&preserve=1`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 120000 });
await page.evaluate(() => { window.__bb.freeze(true); });
if (SKIP) await page.evaluate(() => window.__bb.skipTo('fight'));
if (PRE) await page.evaluate(PRE);
let at = 0, idx = 0;
const meta = [];
for (let s = FROM; s <= TO; s += EVERY) {
  if (s > at) { await page.evaluate((n) => window.__bb.step(n), s - at); at = s; }
  await page.screenshot({ path: join(dir, `f${String(idx).padStart(4, '0')}.png`) });
  const st = await page.evaluate(() => { const d = window.__bb.getState().details ?? {}; return JSON.stringify({ r: d.round, ph: d.phase, dir: d.director?.phase, shot: d.shot, rep: d.replay, t: d.time }); });
  meta.push(st);
  idx++;
}
console.log('SHOTS ' + meta.map((m, i) => i + ':' + JSON.parse(m).shot + '/' + JSON.parse(m).dir).join(' '));
console.log(await page.evaluate(() => JSON.stringify(window.__bb.getState().details ?? {}).slice(0, 1500)));
if (errors.length) console.log('ERRORS:\n' + errors.slice(0, 12).join('\n'));
await browser.close();
const py = join(root, 'tools', 'sheet2.py');
spawnSync('python3', ['-I', py, dir, join(root, 'tools', 'shots'), name, String(COLS), String(PER), String(EVERY)], { stdio: 'inherit' });
