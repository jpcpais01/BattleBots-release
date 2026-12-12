#!/usr/bin/env node
// UI screenshot tool: boots the full game headless and screenshots menu screens through __bb.goto().
//   node tools/uishots.mjs                       # all screens at 844x390 and 1280x720
//   node tools/uishots.mjs home garage           # a subset
//   SHOTS_SIZES=844x390 SHOTS_Q=low node tools/uishots.mjs title
//   SHOTS_PRE='__bb.save.grantAll()' ...         # JS run before the screens
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
const PORT = Number(process.env.SHOTS_PORT ?? 5199);
const sizes = (process.env.SHOTS_SIZES ?? '844x390,1280x720').split(',').map((s) => s.split('x').map(Number));
const screens = process.argv.slice(2).length ? process.argv.slice(2) : ['title', 'home', 'garage', 'shop', 'map', 'cup', 'vs', 'results', 'settings', 'pause'];
const logs = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [w, h] of sizes) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: Number(process.env.SHOTS_DSF ?? 1), hasTouch: true });
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall') && logs.push(`[${w}x${h}] ${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[${w}x${h}] pageerror: ${e.message}`));
  await page.goto(`http://localhost:${PORT}/?dpr=1&dynres=0${process.env.SHOTS_Q ? '&quality=' + process.env.SHOTS_Q : ''}&reset=${process.env.SHOTS_KEEP ? 0 : 1}&screen=title`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 180000 });
  if (process.env.SHOTS_PRE) await page.evaluate(process.env.SHOTS_PRE);
  for (const s of screens) {
    const [name, query] = s.split('?');
    const params = Object.fromEntries(new URLSearchParams(query ?? ''));
    await page.evaluate(([n, p]) => window.__bb.goto(n, p), [name, params]);
    await new Promise((r) => setTimeout(r, Number(process.env.SHOTS_WAIT ?? 2600)));
    const file = join(out, `ui_${s.replace(/[?&=]/g, '_')}_${w}x${h}.png`);
    await page.screenshot({ path: file });
    console.log('shot', file);
  }
  await page.close();
}
await browser.close();
writeFileSync(join(out, 'ui_console.log'), logs.join('\n'));
console.log(logs.length ? `console issues (${logs.length}):\n` + logs.join('\n') : 'console clean');
