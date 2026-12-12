#!/usr/bin/env node
// Graphics review capture. Serves are expected on GFX_PORT (default 5711, a production build).
//   node tools/gfxshot.mjs <name> "<query>" [w h dpr] [--js "<code run before frames>"] [--frames N] [--fight] [--wait ms]
// Writes /tmp/gfx/<name>.png and prints renderer stats. SwiftShader is slow: it always freezes the loop and steps manually.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf('--' + k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const has = (k) => { const i = args.indexOf('--' + k); if (i < 0) return false; args.splice(i, 1); return true; };
const js = flag('js', '');
const frames = Number(flag('frames', '6'));
const steps = Number(flag('steps', '0'));
const wait = Number(flag('wait', '0'));
const fight = has('fight');
const out = flag('out', '/tmp/gfx');
const [name, query, W = '960', H = '540', DPR = '1'] = args;
const PORT = Number(process.env.GFX_PORT ?? 5711);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +DPR });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver|swiftshader|SwiftShader/i.test(t)) logs.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message + '\n' + (e.stack ?? '').split('\n').slice(0, 4).join('\n')));
await page.goto(`http://127.0.0.1:${PORT}/?${query}`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 240000 });
await page.evaluate(() => { window.__bb.freeze(true); });
if (fight) await page.evaluate(() => { __bb.setTimeScale(0); __bb.skipTo('fight'); });
if (js) await page.evaluate(js);
if (steps) await page.evaluate((n) => { __bb.step(n); }, steps);
for (let i = 0; i < frames; i++) await page.evaluate(() => { __bb.step(1); });
if (wait) await new Promise((r) => setTimeout(r, wait));
const fn = `${out}/${name}.png`;
await page.screenshot({ path: fn });
const st = await page.evaluate(() => { const s = __bb.getState(); return { q: s.quality, dc: s.drawCalls, tri: s.triangles, mem: s.memory }; });
console.log(fn, JSON.stringify(st));
if (logs.length) console.log('LOGS', logs.slice(0, 8).join('\n'));
await browser.close();
