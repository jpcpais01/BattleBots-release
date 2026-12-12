#!/usr/bin/env node
// Replay check: forces a detach (or knockdown) mid-fight, then screenshots the instant replay frame by frame (one render per step(1)).
//   node tools/replayshot.mjs <name> "<query>" [--kind detach|ko] [--every 8] [--n 40]
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const name = args[0]; const query = args[1] ?? 'scene=fight';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const KIND = opt('kind', 'detach'), EVERY = Number(opt('every', 8)), N = Number(opt('n', 40));
const dir = join(root, 'tools', 'shots', 'reel', name);
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver|swiftshader/i.test(t)) errors.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack ?? '')));
await page.goto(`http://localhost:${process.env.SHOTS_PORT ?? 5699}/?${query}&quality=low&preserve=1`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 120000 });
await page.evaluate(() => { __bb.freeze(true); __bb.skipTo('fight'); __bb.step(400); });
if (KIND === 'detach') await page.evaluate(() => __bb.forceDetach(1, 'armL'));
else await page.evaluate(() => __bb.damage(1, 'core', 99999));
await page.evaluate((k) => __bb.step(k === 'detach' ? 70 : 100), KIND);
let found = -1;
for (let i = 0; i < N * EVERY; i++) {
  if (i % EVERY === 0) {
    await page.screenshot({ path: join(dir, `f${String(i / EVERY).padStart(4, '0')}.png`) });
    const st = await page.evaluate(() => { const d = __bb.getState().details; return d.shot + '/' + d.replay + '/' + d.phase; });
    if (i % (EVERY * 4) === 0) console.log(i / EVERY, st);
  }
  await page.evaluate(() => __bb.step(1));
}
if (errors.length) console.log('ERRORS:\n' + errors.slice(0, 10).join('\n'));
await browser.close();
spawnSync('python3', ['-I', join(root, 'tools', 'sheet2.py'), dir, join(root, 'tools', 'shots'), name, '4', '16', String(EVERY)], { stdio: 'inherit' });
