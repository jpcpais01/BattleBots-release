#!/usr/bin/env node
// GPU resource leak probe: renderer.info.memory after 6 matches (autoplayed through the stretcher) and 20 menu hops.
// node tools/leakprobe.mjs [matches=6] [hops=20]   (SHOTS_PORT selects the dev server)
import { open, ready, sleep } from './lib.mjs';
const M = +(process.argv[2] ?? 6), HOPS = +(process.argv[3] ?? 20);
const { browser, page, logs } = await open(`quality=low&reset=1`, 844, 390);
await ready(page, 180000);
const mem = () => page.evaluate(() => { const s = __bb.getState(); return { g: s.memory.geometries, t: s.memory.textures, p: s.memory.programs }; });
const fmt = (m) => `${m.g}g/${m.t}t/${m.p}p`;
const out = [];
await page.evaluate((s) => __bb.goto(s), 'home'); await sleep(800);
const raw = await mem(); out.push('cold start (home) ' + fmt(raw));
// the real match lifecycle: startMatch adopts the scene, plays it, restores the menu scene and disposes the match
const OPP = ['talon', 'aegis', 'zephyr', 'scrapyard', 'volta', 'kodiak', 'talon', 'aegis'];
const play = async (m) => {
  await page.evaluate((m) => { window.__mp = __bb.quickMatch('kodiak', ['talon', 'aegis', 'zephyr', 'scrapyard', 'volta', 'kodiak', 'talon', 'aegis'][m % 8], { seed: String(m), autoplay: true, theme: ['rustbelt', 'neon'][m % 2] }); }, m);
  await page.waitForFunction(() => __bb.getState().scene === 'fight', null, { timeout: 60000 });
  await page.evaluate(() => { __bb.skipTo('fight'); __bb.skipTo('stretcher'); __bb.setTimeScale(14); });
  await page.evaluate(() => window.__mp);
  await page.evaluate(() => __bb.setTimeScale(1));
};
// warm-up: one match + every menu screen creates the one-time global caches (fx atlas, detail textures, shader programs)
await play(0); for (const s of ['garage', 'shop', 'map', 'home']) { await page.evaluate((s) => __bb.goto(s), s); await sleep(500); }
const base = await mem(); out.push('baseline (home, warmed up) ' + fmt(base));
const bots = ['talon', 'aegis', 'zephyr', 'scrapyard', 'volta', 'kodiak', 'talon', 'aegis'];
for (let m = 0; m < M; m++) {
  await play(m + 1); await sleep(300);
  out.push(`match${m + 1}: back at menu ${fmt(await mem())}`);
}
const afterMatches = await mem(); out.push('home after matches ' + fmt(afterMatches));
const hops = ['garage', 'shop', 'map', 'home'];
for (let i = 0; i < HOPS; i++) { const s = hops[i % hops.length]; await page.evaluate((s) => __bb.goto(s), s); await sleep(500); if (i % 5 === 4) out.push(`hop${i + 1} ${s} ` + fmt(await mem())); }
await page.evaluate((s) => __bb.goto(s), 'home'); await sleep(800);
const end = await mem(); out.push('home after hops ' + fmt(end));
console.log(out.join('\n'));
console.log(`DELTA vs warmed baseline: geometries ${end.g - base.g}, textures ${end.t - base.t}, programs ${end.p - base.p}`);
if (logs.length) console.log('LOGS', logs.slice(0, 8).join('\n'));
await browser.close();
