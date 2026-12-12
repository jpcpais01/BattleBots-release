#!/usr/bin/env node
// Garage part review shots in ONE browser session.
//   node tools/partshots.mjs <tag> <build> [--views full,head,chest,core,arms,fists,legs,back] [--w 1280 --h 720] [--yaw 0.5] [--pitch 0.1] [--dmg 0.5] [--hand fist] [--out /tmp/gfx]
// build = maker id or "head:kodiak_head,chest:aegis_chest,..." . Serve a production build on GFX_PORT (default 5781).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf('--' + k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const views = flag('views', 'full').split(',');
const W = Number(flag('w', '1280')), H = Number(flag('h', '720'));
const yawArg = flag('yaw', '');
const pitchArg = flag('pitch', '0.1');
const dmg = Number(flag('dmg', '0'));
const hand = flag('hand', '');
const out = flag('out', '/tmp/gfx');
const dprArg = Number(flag('dpr', '1'));
const quality = flag('quality', 'high');
const sideArg = flag('side', 'L');
const [tag, build = 'kodiak'] = args;
const PORT = Number(process.env.GFX_PORT ?? 5781);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dprArg });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver|swiftshader|SwiftShader/i.test(t)) logs.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message + '\n' + (e.stack ?? '').split('\n').slice(0, 4).join('\n')));
const maker = build.includes(':') ? 'kodiak' : build;
await page.goto(`http://127.0.0.1:${PORT}/?scene=garage&build=${encodeURIComponent(build)}&quality=${quality}&spin=0&dynres=0`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 240000 });
await page.evaluate(() => { document.getElementById('loading')?.remove(); window.__bb.freeze(true); });
if (dmg > 0) await page.evaluate((d) => { const s = __bb.scene(); s.bot.setAllDamage(d); const n = Math.round(d * 5); for (const slot of ['chest', 'head', 'arms', 'legs', 'core']) for (let k = 0; k < n; k++) s.bot.hitPart(slot, 'both', 0.5 + d * 0.5); }, dmg);
if (hand) await page.evaluate((h) => __bb.scene().bot.setHandPose('both', h), hand);
const VIEWS = {
  full: { yaw: 0.55, dist: 'auto', fy: 'mid' },
  front: { yaw: 0, dist: 'auto', fy: 'mid' },
  side: { yaw: Math.PI / 2, dist: 'auto', fy: 'mid' },
  back: { yaw: Math.PI * 0.85, dist: 'auto', fy: 'mid' },
  head: { yaw: 0.5, slot: 'head', dist: 1.25 },
  chest: { yaw: 0.45, slot: 'chest', dist: 2.2 },
  core: { yaw: 0.5, slot: 'core', dist: 1.7 },
  arms: { yaw: 0.9, slot: 'arms', dist: 2.0 },
  fists: { yaw: 0.8, slot: 'fists', dist: 1.0 },
  legs: { yaw: 0.6, slot: 'legs', dist: 2.6 },
  back2: { yaw: 3.3, slot: 'chest', dist: 2.2 },
  fistside: { yaw: 1.5, slot: 'fists', dist: 1.0 },
  legside: { yaw: 1.4, slot: 'legs', dist: 2.6 },
  foot: { yaw: 0.8, slot: 'foot', dist: 1.3 },
  handclose: { yaw: 0.6, slot: 'fists', dist: 0.7 },
};
const stepsPer = 4;
for (const name of views) {
  const v = VIEWS[name] ?? VIEWS.full;
  const yaw = yawArg !== '' ? Number(yawArg) : v.yaw;
  await page.evaluate(({ v, yaw, pitch }) => {
    const s = __bb.scene(); const r = s.rig; const H = s.bot.height; const rg = s.bot.rig;
    r.autoSpin = 0; r.minDist = 0.3; r.maxDist = 20;
    let fy = H * 0.5 + 0.07, d = H * 2.2 + 0.7, fx = 0;
    if (v.slot) {
      const y = { head: rg.pelvisY + rg.coreH + rg.chestH + rg.headNeck + rg.headH * 0.5, chest: rg.pelvisY + rg.coreH + rg.chestH * 0.55, core: rg.pelvisY + rg.coreH * 0.4,
        arms: rg.pelvisY + rg.coreH + rg.shoulderY - rg.upper * 0.5 + 0.1, fists: rg.pelvisY + rg.coreH + rg.shoulderY - rg.upper - rg.fore * 0.9, legs: rg.legLen * 0.5, foot: 0.12 }[v.slot];
      fy = y + 0.07; d = v.dist;
      if (v.slot === 'fists' || v.slot === 'arms') fx = 0;
    }
    r.yaw = r.yawTarget = yaw; r.pitch = r.pitchTarget = pitch;
    r.focus.set(fx, fy, 0); r.focusTarget.set(fx, fy, 0); r.distance = r.distTarget = d;
  }, { v, yaw, pitch: Number(pitchArg) });
  if (v.slot === 'fists' || v.slot === 'foot' || v.slot === 'arms' || v.slot === 'legs') {
    await page.evaluate((n) => __bb.step(n), 1);
    await page.evaluate(({ slot, side }) => {
      const s = __bb.scene(); const r = s.rig; const J = s.bot.joints; const T = s.bot.sockets;
      const wp = (o) => { const p = o.getWorldPosition(new (J.root.position.constructor)()); return p; };
      s.scene.updateMatrixWorld(true);
      let p;
      const sd = side || 'L';
      if (slot === 'fists') p = wp(T['fist.' + sd + '.strike']);
      else if (slot === 'foot') p = wp(T['foot.' + sd + '.sole']);
      else if (slot === 'arms') { const a = wp(J.upperArm[sd]), b = wp(J.hand[sd]); p = a.add(b).multiplyScalar(0.5); }
      else { const a = wp(J.thigh[sd]), b = wp(J.foot[sd]); p = a.add(b).multiplyScalar(0.5); }
      r.focus.copy(p); r.focusTarget.copy(p);
    }, { slot: v.slot, side: sideArg });
  }
  await page.evaluate((n) => __bb.step(n), stepsPer);
  await page.screenshot({ path: `${out}/${tag}_${name}.png` });
}
const st = await page.evaluate(() => { const s = __bb.getState(); return { dc: s.drawCalls, tri: s.triangles, mem: s.memory, bot: s.details && { tris: s.details.tris, draws: s.details.draws, h: s.details.height } }; });
console.log(tag, JSON.stringify(st));
if (logs.length) console.log('LOGS', logs.slice(0, 8).join('\n'));
await browser.close();
