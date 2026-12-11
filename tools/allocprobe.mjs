#!/usr/bin/env node
// Per-frame JS allocation probe: node tools/allocprobe.mjs [frames=400] [--ai]  (sampling heap profiler over sim+render steps in a live fight)
// Prints bytes/frame and the top allocating functions (self size, collected objects included).
import { open, ready } from './lib.mjs';
const args = process.argv.slice(2);
const N = +(args.find((a) => /^\d+$/.test(a)) ?? 400);
const { browser, page, logs } = await open('scene=fight&seed=4&quality=low&difficulty=3&a=kodiak&b=zephyr&autoplay=1', 480, 270);
await ready(page);
await page.evaluate(() => { __bb.setTimeScale(0); __bb.skipTo('fight'); __bb.step(6000); __bb.freeze?.(true); const g = __bb.scene().gl; const r = g.render; g.render = () => {}; for (let i = 0; i < 300; i++) __bb.step(1); g.render = r; for (let i = 0; i < 60; i++) __bb.step(1); });
const PRE = args.find((a) => a.startsWith('--pre='))?.slice(6);
if (PRE) await page.evaluate(PRE);
const cdp = await page.context().newCDPSession(page);
await cdp.send('HeapProfiler.enable');
await cdp.send('HeapProfiler.collectGarbage');
await cdp.send('HeapProfiler.startSampling', { samplingInterval: 128, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
const NOGPU = args.includes('--nogpu');
await page.evaluate(([n, nogpu]) => { const g = __bb.scene().gl; const r = g.render; if (nogpu) g.render = () => {}; for (let i = 0; i < n; i++) __bb.step(1); g.render = r; }, [N, NOGPU]);
const { profile } = await cdp.send('HeapProfiler.stopSampling');
const rows = new Map();
let total = 0;
(function walk(n) {
  const cf = n.callFrame;
  if (n.selfSize > 0) {
    const key = `${cf.functionName || '(anon)'} ${cf.url.split('/').slice(-2).join('/')}:${cf.lineNumber + 1}`;
    rows.set(key, (rows.get(key) ?? 0) + n.selfSize);
    total += n.selfSize;
  }
  for (const c of n.children) walk(c);
})(profile.head);
const top = [...rows.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);
console.log(`frames=${N} total=${(total / 1024).toFixed(1)} KB  => ${(total / N).toFixed(0)} B/frame`);
for (const [k, v] of top) console.log(String(Math.round(v / N)).padStart(7), 'B/f ', k);
if (logs.length) console.log('LOGS', logs.slice(0, 5).join('\n'));
await browser.close();
