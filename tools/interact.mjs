#!/usr/bin/env node
// Interaction checks: garage buy/equip/swap, shop buy, map states, audio events, loss + quit paths.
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
const PORT = Number(process.env.SHOTS_PORT ?? 5199);
const logs = [];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: true });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall') && logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
const shot = async (n) => page.screenshot({ path: join(out, `int_${n}_${W}x${H}.png`) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);
const waitScreen = async (id, t = 120000) => { await page.waitForFunction((i) => window.__bb.app.currentId === i && window.__bb.app.current?.root.classList.contains('in'), id, { timeout: t }); await sleep(1200); };
const go = async (id) => { await ev((i) => window.__bb.goto(i), id); await waitScreen(id); };
const save = () => ev(() => { const d = window.__bb.save.get(); return { credits: d.credits, owned: d.owned.length, cups: d.cups, equipped: d.equipped ?? d.build }; });

await page.goto(`http://localhost:${PORT}/?dpr=0.6&dynres=0&reset=1&quality=low`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 180000 });
await page.mouse.click(W / 2, H / 2);
await waitScreen('home');

// --- garage
await go('garage');
console.log('start', JSON.stringify(await save()));
await page.locator('.pcard', { hasText: 'KODIAK' }).first().click();
await sleep(600); await shot('g1_poor');
await ev(() => window.__bb.save.grantCredits(5000));
await page.locator('.pcard', { hasText: 'KODIAK' }).first().click();
await sleep(500); await shot('g2_selected');
const btns = await page.locator('.btn').allInnerTexts();
console.log('btns', JSON.stringify(btns));
for (const t of ['BUY', 'EQUIP']) {
  const b = page.locator('.btn', { hasText: t }).first();
  if (await b.count()) { await b.click(); await sleep(t === 'EQUIP' ? 250 : 500); if (t === 'EQUIP') await shot('g3_swapping'); }
}
await sleep(1500); await shot('g4_after');
console.log('after garage', JSON.stringify(await save()));
await page.locator('.tab', { hasText: 'FISTS' }).first().click();
await sleep(1200); await shot('g5_fists');

// --- shop
await go('shop');
await shot('s1');
const buy = page.locator('.shopcard .btn.primary').first();
if (await buy.count()) { await buy.click(); await sleep(700); await shot('s2_bought'); }
const set = page.locator('.btn', { hasText: 'FULL SET' }).first();
if (await set.count()) { await set.click(); await sleep(700); await shot('s3_set'); }
console.log('after shop', JSON.stringify(await save()));

// --- map states
await ev(() => window.__bb.save.unlockAll());
await go('map'); await sleep(1000); await shot('m1_unlocked');
await ev(() => window.__bb.save.grantAll());
await go('home'); await go('map'); await sleep(1000); await shot('m2_all');

// --- audio
const aud = await ev(async () => {
  const bb = window.__bb; bb.audio.unlock();
  const errs = []; const t0 = performance.now();
  const ev = [['sfx:impact', { force: 1.2, material: 'armor', part: 'chest', x: 0, y: 1, z: 0, crit: true, fighter: 0 }], ['sfx:whoosh', { speed: 1.5, fighter: 0, x: 0, y: 1, z: 0 }], ['sfx:servo', { intensity: 0.7, fighter: 1 }], ['sfx:step', { mass: 0.8, fighter: 0, x: 0, z: 0 }], ['sfx:explosion', { size: 1.5, x: 0, y: 1, z: 0 }], ['sfx:crowd', { kind: 'cheer', intensity: 1 }], ['sfx:crowd', { kind: 'gasp', intensity: 1 }], ['sfx:detach', { part: 'head', fighter: 1, force: 1 }], ['sfx:spark', { intensity: 1, x: 0, y: 1, z: 0 }], ['sfx:block', { fighter: 0, force: 1, parry: true }], ['sfx:special', { id: 'tesla', fighter: 0, stage: 'fire' }], ['sfx:bell', { kind: 'start' }], ['sfx:countdown', { n: 3 }], ['sfx:beep', { rate: 1, fighter: 0 }], ['sfx:ko', { fighter: 1, method: 'KO' }], ['sfx:confetti', {}], ['sfx:hover', { gain: 0.5 }], ['sfx:fall', { fighter: 1, force: 1 }]];
  for (const [n, p] of ev) { try { bb.bus.emit(n, p); } catch (e) { errs.push(n + ': ' + e.message); } }
  for (const k of ['whoosh', 'pop', 'tick', 'stinger', 'click', 'back', 'confirm', 'error', 'coin', 'buy', 'equip', 'tab', 'count', 'unlock', 'win', 'lose', 'swipe', 'start']) { try { bb.bus.emit('sfx:ui', { kind: k }); } catch (e) { errs.push(k + ': ' + e.message); } }
  return { state: bb.audio.ctx?.state, errs, ms: Math.round(performance.now() - t0) };
});
console.log('audio', JSON.stringify(aud));

// --- loss path
await ev(() => window.__bb.save.reset());
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 180000 });
await page.mouse.click(W / 2, H / 2); await waitScreen('home');
await go('cup');
await page.locator('.btn', { hasText: 'FIGHT' }).first().click();
await waitScreen('vs');
await page.locator('.btn', { hasText: 'FIGHT' }).first().click();
await page.waitForFunction(() => window.__bb.scene()?.id === 'fight', null, { timeout: 120000 });
await sleep(1000);
await ev(() => { const s = window.__bb.scene(); s.skipIntro(); s.world.f[0].hp.core = 0; s.world.forceKO(0, 'CORE_COLLAPSE'); });
await waitScreen('results', 300000); await sleep(4500); await shot('l1_loss');
console.log('loss', JSON.stringify(await ev(() => { const l = window.__bb.app.lastResult; return { won: l.settlement.won, total: l.settlement.total }; })), JSON.stringify(await save()));
console.log('btns', JSON.stringify(await page.locator('.btn').allInnerTexts()));
await page.locator('.btn', { hasText: 'TRY AGAIN' }).first().click();
// --- quit path
await waitScreen('vs').catch(() => {});
console.log('after retry', await ev(() => window.__bb.app.currentId));
if ((await ev(() => window.__bb.app.currentId)) === 'vs') {
  await page.locator('.btn', { hasText: 'FIGHT' }).first().click();
  await page.waitForFunction(() => window.__bb.scene()?.id === 'fight', null, { timeout: 120000 });
  await sleep(1500);
  await page.keyboard.press('Escape'); await sleep(800); await shot('q1_pause');
  await page.locator('.btn', { hasText: 'LEAVE FIGHT' }).first().click();
  await sleep(600); await shot('q2_confirm');
  await page.locator('.modal .btn', { hasText: 'LEAVE' }).first().click();
  await sleep(3000);
  console.log('after quit', await ev(() => window.__bb.app.currentId));
}
console.log(logs.length ? 'CONSOLE:\n' + logs.join('\n') : 'console clean');
await browser.close();
