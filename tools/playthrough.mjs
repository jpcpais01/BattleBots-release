#!/usr/bin/env node
// Full-flow test through the real UI: title -> home -> map -> cup -> VS -> fight (autoplay) -> results -> next fight.
//   node tools/playthrough.mjs [WxH] [fights]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
const [W, H] = (process.argv[2] ?? '844x390').split('x').map(Number);
const FIGHTS = Number(process.argv[3] ?? 2);
const PORT = Number(process.env.SHOTS_PORT ?? 5199);
const logs = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall') && logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
const shot = async (n) => page.screenshot({ path: join(out, `flow_${n}_${W}x${H}.png`) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const screen = () => page.evaluate(() => window.__bb.app.currentId);
const waitScreen = async (id, t = 120000) => { await page.waitForFunction((i) => window.__bb.app.currentId === i && window.__bb.app.current?.root.classList.contains('in'), id, { timeout: t }); await sleep(1500); };
const click = async (sel, text) => { const loc = text ? page.locator(sel, { hasText: text }).first() : page.locator(sel).first(); await loc.click({ timeout: 10000 }); };

await page.goto(`http://localhost:${PORT}/?dpr=0.6&dynres=0&reset=1&quality=low`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 180000 });
await sleep(2000);
await shot('01_title');
console.log('title', await screen());
await page.mouse.click(W / 2, H / 2);
await waitScreen('home'); await shot('02_home');
await click('.mbtn', 'PLAY');
await waitScreen('map'); await shot('03_map');
await click('.btn', 'ENTER CUP');
await waitScreen('cup'); await shot('04_cup');
for (let f = 0; f < FIGHTS; f++) {
  if (f === 0) await click('.btn', 'FIGHT');
  await waitScreen('vs'); await shot(`05_vs_${f}`);
  await click('.btn', 'FIGHT');
  // match: autoplay the player, then force the end so the test does not take minutes in software GL
  await page.waitForFunction(() => window.__bb.scene()?.id === 'fight', null, { timeout: 120000 });
  await page.evaluate(() => window.__bb.setAutoPlay(true));
  await sleep(1500);
  await page.evaluate(() => window.__bb.skipTo('fight'));
  await sleep(2500);
  await shot(`06_fight_${f}`);
  await page.keyboard.press('Escape');
  await sleep(800); await shot(`06b_pause_${f}`);
  await click('.btn', 'RESUME');
  await sleep(500);
  await page.evaluate(() => window.__bb.skipTo('victory'));
  await waitScreen('results', 300000);
  await sleep(4500);
  await shot(`07_results_${f}`);
  console.log('results', JSON.stringify(await page.evaluate(() => { const l = window.__bb.app.lastResult; return { won: l.settlement.won, total: l.settlement.total, parts: l.settlement.parts.map((p) => p.id), credits: window.__bb.app.game.credits }; })));
  if (f < FIGHTS - 1) await click('.btn', 'NEXT FIGHT');
}
console.log('save', JSON.stringify(await page.evaluate(() => { const d = window.__bb.save.get(); return { credits: d.credits, owned: d.owned.length, cups: d.cups }; })));
await browser.close();
console.log(logs.length ? `console issues (${logs.length}):\n` + logs.slice(0, 20).join('\n') : 'console clean');
