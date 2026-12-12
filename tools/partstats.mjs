#!/usr/bin/env node
// Geometry budget + sanity report for every catalog part (runs the procedural builders in Node).
//   node tools/partstats.mjs            # table of triangles per part / per maker build
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const { createServer } = require('vite');

const server = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const parts = await server.ssrLoadModule('/src/bots/data/parts.ts');
  const geo = await server.ssrLoadModule('/src/bots/geo/parts/index.ts');
  const slotTotals = {};
  const makerTotals = {};
  let problems = 0;
  for (const p of parts.PARTS) {
    const t0 = performance.now();
    const built = geo.buildPartGeometry(p);
    const ms = performance.now() - t0;
    const segs = { ...built.L.segments };
    if (built.L.hand) segs.hand = built.L.hand.geometry;
    let tris = 0, verts = 0;
    const detail = [];
    for (const [k, g] of Object.entries(segs)) {
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3;
      tris += n; verts += g.attributes.position.count;
      detail.push(`${k}:${n}`);
      // sanity: NaN / non unit normals
      const pos = g.attributes.position.array, nor = g.attributes.normal.array;
      for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) { problems++; console.log('NaN position', p.id, k); break; }
      for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]); if (!(l > 0.98 && l < 1.02)) { problems++; console.log('bad normal', p.id, k, l); break; } }
    }
    const paired = p.slot === 'arms' || p.slot === 'fists' || p.slot === 'legs';
    const botTris = tris * (paired ? 2 : 1);
    slotTotals[p.id] = botTris;
    makerTotals[p.maker] = (makerTotals[p.maker] ?? 0) + botTris;
    console.log(`${p.id.padEnd(16)} ${String(botTris).padStart(6)} tris (x${paired ? 2 : 1})  ${ms.toFixed(0).padStart(4)} ms  ${detail.join(' ')}`);
  }
  console.log('\nper-maker full bot triangles:');
  for (const [m, t] of Object.entries(makerTotals)) console.log(`  ${m.padEnd(10)} ${t}`);
  console.log(problems ? `\n${problems} problems` : '\nno geometry problems');
} finally {
  await server.close();
}
