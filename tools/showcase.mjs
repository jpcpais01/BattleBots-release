#!/usr/bin/env node
// Showcase captures for the spectator fights: camera shots, between-round card, knockdown + count, replay, VS screen.
//   SHOTS_PORT=5698 node tools/showcase.mjs [outDir]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { open, ready, sleep, root } from './lib.mjs';
const out = process.argv[2] ?? join(root, 'tools', 'shots', 'showcase');
mkdirSync(out, { recursive: true });
const { browser, page, logs } = await open('scene=fight&a=talon&b=aegis&styleA=aggressor&styleB=counter&seed=2&difficulty=3&quality=high', 960, 540);
await ready(page, 180000);
const go = (o) => page.evaluate(async (o) => { await __bb.goto('fight', { theme: 'rustbelt', difficulty: '3', ...o }); __bb.setTimeScale(0); __bb.skipTo('fight'); }, o);
const st = () => page.evaluate(() => __bb.getState().details);
const shot = (n) => page.screenshot({ path: join(out, n + '.png') });
const stepUntil = async (pred, chunk = 20, max = 4000, tag = '') => { for (let i = 0; i < max; i++) { await page.evaluate((c) => __bb.step(c), chunk); const s = await st(); if (pred(s)) return s; } console.log('stepUntil gave up', tag); return null; };

// 1. camera shots, pinned
await go({ a: 'talon', b: 'aegis', styleA: 'aggressor', styleB: 'counter', seed: '2' });
await page.evaluate(() => __bb.step(300));
for (const sh of ['master', 'side', 'hero', 'ots', 'overhead', 'ringside']) {
  await page.evaluate((sh) => { __bb.scene().cam.bc.pin = sh; }, sh);
  await page.evaluate(() => __bb.step(70));
  await sleep(400);
  await shot('cam_' + sh);
}
await page.evaluate(() => { __bb.scene().cam.bc.pin = ''; });

// 2. knockdown + count (after the knockdown replay, if one plays)
await go({ a: 'talon', b: 'kodiak', styleA: 'aggressor', styleB: 'brawler', seed: '4' });
let s = await stepUntil((s) => s.director.phase === 'knockdown', 15, 6000, 'knockdown');
if (s) {
  for (let i = 0; i < 400; i++) { await page.evaluate(() => __bb.step(6)); if (!(await st()).replay) break; }
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i < 200; i++) { await page.evaluate(() => __bb.step(4)); if (await page.evaluate((k) => { const e = document.querySelector('.bb-ref.pop b'); return !!e && parseInt(e.textContent) >= k + 2; }, k)) break; }
    // the numeral is a 0.62 s CSS pop: hold it at its peak for the screenshot
    await page.evaluate(() => document.getAnimations().forEach((a) => { if (a.animationName === 'bb-ref') { a.pause(); a.currentTime = 230; } }));
    await sleep(150);
    await shot('knockdown_count_' + k);
  }
}

// 3. between-round card (after the replay of the round's best moment)
await go({ a: 'zephyr', b: 'volta', styleA: 'outboxer', styleB: 'balanced', seed: '5' });
s = await stepUntil((s) => s.phase === 'break' && !s.replay, 30, 6000, 'break');
if (s) { await sleep(1800); await shot('round_card'); }

// 4. replay (live replay of a big moment)
await go({ a: 'kodiak', b: 'zephyr', styleA: 'brawler', styleB: 'limb', seed: '7' });
s = await stepUntil((s) => s.replay, 10, 8000, 'replay');
if (s) {
  for (let k = 0; k < 4; k++) { await page.evaluate(() => __bb.step(24)); await sleep(500); await shot('replay_' + k); }
}
console.log(logs.length ? 'LOGS ' + logs.slice(0, 5).join('\n') : 'console clean');
await browser.close();
