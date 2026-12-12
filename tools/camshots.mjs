#!/usr/bin/env node
// Fight camera shots for graphics review: node tools/camshots.mjs <tag> "<query>" [w h dpr] [--shots master,side,hero,ots,ringside,overhead] [--steps 120] [--theme rustbelt]
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf('--' + k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const shots = flag('shots', 'master,hero,ringside').split(',');
const steps = Number(flag('steps', '150'));
const theme = flag('theme', 'rustbelt');
const dmg = flag('dmg', '');
const out = flag('out', '/tmp/gfx');
const det = flag('detach', '');
const camOff = flag('cam', '');
const extra = Number(flag('extra', '30'));
const [tag, query = '', W = '960', H = '540', DPR = '1'] = args;
const PORT = Number(process.env.GFX_PORT ?? 5711);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +W, height: +H }, deviceScaleFactor: +DPR });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver|swiftshader|SwiftShader/i.test(t)) logs.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message + '\n' + (e.stack ?? '').split('\n').slice(0, 4).join('\n')));
await page.goto(`http://127.0.0.1:${PORT}/?scene=fight&a=talon&b=aegis&styleA=aggressor&styleB=counter&seed=2&difficulty=3&dynres=0&theme=${theme}&${query}`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 240000 });
await page.evaluate(() => { __bb.freeze(true); __bb.setTimeScale(0); __bb.skipTo('fight'); });
const prog0 = await page.evaluate(() => __bb.getState().memory.programs);
await page.evaluate((n) => __bb.step(n), steps);
if (dmg) await page.evaluate((d) => { const s = __bb.scene(); const f = s.fighters[1]; for (const k of Object.keys(f.hp)) { if (f.maxHp[k] > 0 && !f.detached[k]) { f.hp[k] = f.maxHp[k] * (1 - d); f.syncDamage(k); } } f.bot.clearHits(); for (let i = 0; i < Math.round(d * 10); i++) for (const slot of ['chest', 'head', 'core', 'arms', 'legs']) f.bot.hitPart(slot, 'both', 0.6); for (let k = 0; k < 14; k++) f.bot.update(0.5); }, +dmg);
if (det) await page.evaluate((p) => { const s = __bb.scene(); s.world.detach(s.fighters[1], p, 0.9, 1, 0, s.fighters[0]); for (let i = 0; i < 24; i++) { __bb.step(5); if (s.replay.playing) s.endReplay(); } }, det);
for (const sh of shots) {
  if (camOff) { await page.evaluate((o) => { const s = __bb.scene(); s.cam.update = () => {}; const q = o.split(',').map(Number); const p = s.fighters[1].bot.root.position; s.camera.position.set(p.x + q[0], q[1], p.z + q[2]); s.camera.lookAt(p.x + q[3], q[4], p.z + q[5]); s.camera.fov = q[6] || 38; s.camera.updateProjectionMatrix(); }, camOff); await page.evaluate((n) => __bb.step(n), 6); await page.screenshot({ path: `${out}/${tag}_${sh}.png` }); continue; }
  await page.evaluate((sh) => { __bb.scene().cam.bc.pin = sh; }, sh);
  await page.evaluate((n) => __bb.step(n), extra);
  await page.screenshot({ path: `${out}/${tag}_${sh}.png` });
}
const st = await page.evaluate(() => { const s = __bb.getState(); const f = __bb.scene(); return { dc: s.drawCalls, tri: s.triangles, mem: s.memory, particles: f.particles && f.particles.alive, cables: f.cables && f.cables.mesh.geometry.drawRange.count }; });
console.log(tag, JSON.stringify(st), 'programs at fight start:', prog0);
if (logs.length) console.log('LOGS', logs.slice(0, 8).join('\n'));
await browser.close();
