#!/usr/bin/env node
// Fight-scene capture: node tools/fightshot.mjs <name> "<query>" --steps "60,120,..." [--w 844 --h 390] [--pre "js"] [--quality low]
// Loads ?scene=fight&..., freezes real time (setTimeScale 0) and advances with __bb.step; prints console errors + getState().
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
const PORT = Number(process.env.SHOTS_PORT ?? 5199);
const BASE = `http://localhost:${PORT}/`;
const args = process.argv.slice(2);
const name = args[0];
const query = args[1] ?? 'scene=fight';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const W = Number(opt('w', 844)), H = Number(opt('h', 390));
const STEPS = opt('steps', '0').split(',').map(Number);
const PRE = opt('pre', '');
const EACH = opt('each', '');
const QUALITY = opt('quality', 'low');
const serverUp = async () => { try { return (await fetch(BASE)).ok; } catch { return false; } };
let server = null;
if (!(await serverUp())) {
  server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 80 && !(await serverUp()); i++) await new Promise((r) => setTimeout(r, 250));
}
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver/.test(t)) errors.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack ?? '')));
await page.goto(`${BASE}?${query}&quality=${QUALITY}&preserve=1`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 90000 });
await page.evaluate(() => window.__bb.setTimeScale(0));
if (PRE) await page.evaluate(PRE);
let at = 0;
for (const s of STEPS) {
  if (s > at) { await page.evaluate((n) => window.__bb.step(n), s - at); at = s; }
  if (EACH) await page.evaluate(EACH);
  await page.screenshot({ path: join(out, `${name}_${String(s).padStart(4, '0')}.png`) });
}
const st = await page.evaluate(() => JSON.stringify(window.__bb.getState().details ?? window.__bb.getState()));
console.log(st);
if (errors.length) console.log('ERRORS:\n' + errors.slice(0, 12).join('\n'));
await browser.close();
if (server) server.kill();
