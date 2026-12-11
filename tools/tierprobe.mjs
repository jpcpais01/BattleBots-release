#!/usr/bin/env node
// Quality-tier cost probe: triangles / draw calls (scene + shadow) of a fight scene per tier. node tools/tierprobe.mjs [a] [b]
import { open, ready } from './lib.mjs';
const A = process.argv[2] ?? 'kodiak', B = process.argv[3] ?? 'zephyr';
const rows = [];
for (const q of ['low', 'med', 'high']) {
  const { browser, page, logs } = await open(`scene=fight&seed=2&quality=${q}&difficulty=1&a=${A}&b=${B}`, 844, 390);
  await ready(page);
  const r = await page.evaluate(() => {
    __bb.setTimeScale(0); __bb.skipTo('fight'); __bb.step(30);
    const m = __bb.measureDrawCalls(); const s = __bb.getState();
    return { calls: s.drawCalls, tris: s.triangles, m, mem: s.memory, det: s.details?.arena ?? null };
  });
  rows.push({ q, ...r });
  if (logs.length) console.log('LOGS', q, logs.slice(0, 3).join('\n'));
  await browser.close();
}
for (const r of rows) console.log(`${r.q.padEnd(5)} tris total ${String(r.tris.total).padStart(7)} (scene ${r.tris.scene}, shadow ${r.tris.shadow})   calls total ${r.calls.total} (scene ${r.calls.scene}, shadow ${r.calls.shadow})   mem ${r.mem.geometries}g/${r.mem.textures}t`);
const lo = rows[0], hi = rows[2];
console.log(`low/high: triangles ${(100 * lo.tris.total / hi.tris.total).toFixed(0)}%, draw calls ${lo.calls.total} vs ${hi.calls.total}`);
