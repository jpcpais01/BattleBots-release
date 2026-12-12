#!/usr/bin/env node
// Broadcast camera check: plays a whole match frame by frame and measures what the camera director promises.
//   node tools/camcheck.mjs <tag> <seed> [--a talon --b aegis --styleA aggressor --styleB counter --theme rustbelt]
//        [--secs 62] [--stride 3] [--w 320 --h 144 --dpr 1 --quality low] [--sheet 6 --out /tmp/g2/cc]
// Serves are expected on GFX_PORT (default 5741, a production build). Per sampled frame it ray-casts from the camera to head, chest and
// hip of both bots (centre + 0.3 m left / right) against the REAL arena triangles (arena.debugRayBlocked) and against the other bot's
// body, projects the bots to check they are framed inside the HUD-safe window, and records the shot, cut lengths, FOV and camera path.
// With --sheet N a screenshot is saved every N samples (contact sheets: tools/sheet.py style montage is built by the caller).
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf('--' + k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const A = flag('a', 'talon'), B = flag('b', 'aegis'), SA = flag('styleA', 'aggressor'), SB = flag('styleB', 'counter');
const theme = flag('theme', 'rustbelt');
const secs = Number(flag('secs', '62'));
const stride = Number(flag('stride', '3'));
const W = Number(flag('w', '320')), H = Number(flag('h', '144')), DPR = Number(flag('dpr', '1'));
const quality = flag('quality', 'low');
const sheet = Number(flag('sheet', '0'));
const out = flag('out', '/tmp/g2/cc');
const [tag = 'cc', seed = '1'] = args;
const PORT = Number(process.env.GFX_PORT ?? 5741);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver|swiftshader|SwiftShader/i.test(t)) logs.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:${PORT}/?scene=fight&a=${A}&b=${B}&styleA=${SA}&styleB=${SB}&seed=${seed}&difficulty=3&dynres=0&quality=${quality}&theme=${theme}`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 240000 });
await page.evaluate(() => { __bb.freeze(true); __bb.setTimeScale(0); __bb.skipTo('fight'); });
// the measurement runs inside the page: one call samples the camera after the render
await page.evaluate(() => {
  const s = __bb.scene();
  const cam = s.camera;
  const V = cam.position.constructor;
  const mk = () => new V();
  const tmp = mk(), tmp2 = mk(), right = mk(), P = mk();
  window.__cc = {
    n: 0, blocked: 0, blockedBot: 0, outFrame: 0, bad: [], shots: {}, shotFrames: {}, minD: 99, maxR: 0, minY: 99, fovMin: 99, fovMax: 0,
    byShot: {}, outByShot: {}, path: [], lastShot: '', cutLens: [], curStart: 0, t: 0, jerkMax: 0, prevPos: null, prevVel: null, rollMax: 0, accMax: 0,
  };
  window.__ccSample = (dt) => {
    const c = window.__cc;
    c.t += dt;
    cam.updateMatrixWorld(true);
    P.copy(cam.position);
    const fs = s.fighters;
    const pts = [];
    for (const f of fs) {
      const J = f.bot.joints;
      const root = mk(); f.bot.root.getWorldPosition(root);
      const head = mk(); J.head.getWorldPosition(head);
      const chest = mk(); J.chest.getWorldPosition(chest);
      const hip = mk(); J.pelvis.getWorldPosition(hip);
      pts.push({ root, head, chest, hip });
    }
    // right vector of the camera
    right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    let blocked = 0, blockedBot = 0;
    // a target that is itself inside the padded wall (a bot hugging the pad) cannot be blamed on the camera
    const insideWall = (t) => { if (t.y > 1.3) return false; for (let k = 0; k < 8; k++) { const th = k * Math.PI / 4; const o = Math.cos(th) * t.x + Math.sin(th) * t.z; const al = -Math.sin(th) * t.x + Math.cos(th) * t.z; if (o > 4.89 && o < 5.4 && Math.abs(al) < 2.4) return true; } return false; };
    const lat = [-0.3, 0, 0.3];
    for (let fi = 0; fi < 2; fi++) {
      const p = pts[fi], q = pts[1 - fi];
      for (const [name, pt] of [['head', p.head], ['chest', p.chest], ['hip', p.hip]]) {
        for (const l of lat) {
          if (name === 'hip' && l !== 0) continue;
          tmp.copy(pt).addScaledVector(right, l);
          if (insideWall(tmp)) continue;
          if (s.arena.debugRayBlocked(P.x, P.y, P.z, tmp.x, tmp.y, tmp.z)) { blocked++; c.bad.push({ t: +c.t.toFixed(2), who: fi, name, kind: 'arena', shot: s.cam.shot, P: [P.x, P.y, P.z].map((v) => +v.toFixed(2)) }); }
          // the other bot's body: distance from the ray to the segment root -> head (radius 0.42)
          const ax = P.x, ay = P.y, az = P.z, bx = tmp.x, by = tmp.y, bz = tmp.z;
          const o1 = q.root, o2 = q.head;
          const d = segDist(ax, ay, az, bx, by, bz, o1.x, 0, o1.z, o2.x, o2.y + 0.1, o2.z);
          const dEnd = ptSeg(bx, by, bz, o1.x, 0, o1.z, o2.x, o2.y + 0.1, o2.z);
          if (d < 0.36 && dEnd > 0.5) { blockedBot++; if (c.bad.length < 40) c.bad.push({ t: +c.t.toFixed(2), who: fi, name, kind: 'bot', shot: s.cam.shot, dir: s.director.phase, st: fs.map((f) => f.state + (f.attacking ? '*' : '')), P: [P.x, P.y, P.z].map((v) => +v.toFixed(2)), B: pts.map((p) => [p.root.x, p.root.y, p.root.z, p.head.x, p.head.y, p.head.z].map((v) => +v.toFixed(2))), T: [bx, by, bz].map((v) => +v.toFixed(2)), d: +d.toFixed(2), dEnd: +dEnd.toFixed(2) }); }
        }
      }
    }
    function ptSeg(px, py, pz, x1, y1, z1, x2, y2, z2) {
      const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
      const l = dx * dx + dy * dy + dz * dz || 1e-9;
      let t = ((px - x1) * dx + (py - y1) * dy + (pz - z1) * dz) / l; t = Math.max(0, Math.min(1, t));
      return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t), pz - (z1 + dz * t));
    }
    function segDist(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z) {
      const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z, d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
      const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
      const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
      let sS, tT;
      const cc = d1x * rx + d1y * ry + d1z * rz, b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
      sS = den > 1e-9 ? Math.max(0, Math.min(1, (b * f - cc * e) / den)) : 0;
      tT = (b * sS + f) / (e || 1e-9);
      if (tT < 0) { tT = 0; sS = Math.max(0, Math.min(1, -cc / (a || 1e-9))); } else if (tT > 1) { tT = 1; sS = Math.max(0, Math.min(1, (b - cc) / (a || 1e-9))); }
      return Math.hypot(p1x + d1x * sS - (p2x + d2x * tT), p1y + d1y * sS - (p2y + d2y * tT), p1z + d1z * sS - (p2z + d2z * tT));
    }
    // framing: both bots' head tops and feet inside the HUD-safe window
    let out = 0;
    const g = cam.projectionMatrix;
    for (const p of pts) {
      for (const [pt, dy] of [[p.head, 0.2], [p.root, 0.0]]) {
        tmp2.copy(pt); tmp2.y += dy; tmp2.project(cam);
        if (tmp2.z > 1 || Math.abs(tmp2.x) > 0.97 || tmp2.y > 0.78 || tmp2.y < -0.95) out++;
      }
    }
    void g;
    // distance to bots, radius, height, fov
    const r = Math.hypot(P.x, P.z);
    for (const p of pts) c.minD = Math.min(c.minD, Math.hypot(P.x - p.root.x, P.z - p.root.z));
    c.maxR = Math.max(c.maxR, r); c.minY = Math.min(c.minY, P.y);
    c.fovMin = Math.min(c.fovMin, cam.fov); c.fovMax = Math.max(c.fovMax, cam.fov);
    // camera motion smoothness: acceleration spikes inside a shot (cuts excluded)
    const shot = s.cam.shot;
    const base = shot === 'impact' ? '' : shot;
    c.shots[shot] = (c.shots[shot] || 0) + 1;
    const vel = c.prevPos ? [(P.x - c.prevPos[0]) / dt, (P.y - c.prevPos[1]) / dt, (P.z - c.prevPos[2]) / dt] : null;
    if (vel && c.prevVel && shot === c.lastShot) {
      const ac = Math.hypot(vel[0] - c.prevVel[0], vel[1] - c.prevVel[1], vel[2] - c.prevVel[2]) / dt;
      c.accMax = Math.max(c.accMax, ac);
    }
    c.prevPos = [P.x, P.y, P.z]; c.prevVel = vel;
    // roll: angle of the camera's right vector against the horizon
    const rollV = Math.abs(right.y);
    c.rollMax = Math.max(c.rollMax, rollV);
    if (blocked || blockedBot) { c.blocked += blocked ? 1 : 0; c.blockedBot += blockedBot ? 1 : 0; const k = shot + '/' + (s.director ? s.director.phase : '?'); c.byShot[k] = (c.byShot[k] || 0) + 1; }
    if (out && shot !== 'impact') { c.outFrame++; c.outByShot[shot] = (c.outByShot[shot] || 0) + 1; }
    c.n++;
    if (shot !== c.lastShot) {
      if (c.lastShot && c.lastShot !== 'impact') c.cutLens.push({ shot: c.lastShot, len: +(c.t - c.curStart).toFixed(2) });
      if (shot !== 'impact') c.curStart = c.t;
      c.lastShot = shot;
    }
    void base;
    return { shot, blocked, blockedBot, out, r: +r.toFixed(2), y: +P.y.toFixed(2), fov: +cam.fov.toFixed(1) };
  };
});
const iters = Math.round((secs * 60) / stride);
const dt = stride / 60;
let lastInfo = null;
const t0 = Date.now();
for (let i = 0; i < iters; i++) {
  await page.evaluate((n) => __bb.step(n), stride);
  lastInfo = await page.evaluate((dt) => window.__ccSample(dt), dt);
  if (sheet && i % sheet === 0) await page.screenshot({ path: `${out}/${tag}_f${String(Math.floor(i / sheet)).padStart(4, '0')}.png` });
  if (i % 100 === 0) process.stderr.write(`${tag} ${i}/${iters} ${lastInfo.shot}\n`);
}
const res = await page.evaluate(() => {
  const s = __bb.scene();
  const c = window.__cc;
  const d = __bb.getState().details ?? {};
  return { byShot: c.byShot, outByShot: c.outByShot, n: c.n, blockedFrames: c.blocked, blockedByBotFrames: c.blockedBot, outOfFrameSamples: c.outFrame, bad: c.bad.slice(0, 40), shots: c.shots, minDistToBot: +c.minD.toFixed(2), maxCamRadius: +c.maxR.toFixed(2), minCamY: +c.minY.toFixed(2), fovRange: [+c.fovMin.toFixed(1), +c.fovMax.toFixed(1)], accMax: +c.accMax.toFixed(1), cutLens: c.cutLens, tele: { ...s.cam.bc.tele, lengths: undefined, history: s.cam.bc.tele.history.slice(-40) }, phase: d.phase, round: d.round, time: d.time, dir: d.director?.phase };
});
res.tag = tag; res.seed = seed; res.wallSec = Math.round((Date.now() - t0) / 1000);
if (logs.length) res.logs = logs.slice(0, 6);
writeFileSync(`${out}/${tag}.json`, JSON.stringify(res, null, 1));
const lens = res.cutLens.map((c) => c.len);
console.log(JSON.stringify({ tag, seed, byShot: res.byShot, outByShot: res.outByShot, samples: res.n, blocked: res.blockedFrames, blockedBot: res.blockedByBotFrames, outOfFrame: res.outOfFrameSamples, shots: res.shots, cuts: lens.length, lenMin: Math.min(...lens), lenAvg: +(lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length)).toFixed(2), minD: res.minDistToBot, maxR: res.maxCamRadius, minY: res.minCamY, fov: res.fovRange, accMax: res.accMax, tele: { frames: res.tele.frames, blocked: res.tele.blocked, why: res.tele.why, fixes: res.tele.fixes, noPlace: res.tele.noPlace, impacts: res.tele.impacts, cuts: res.tele.cuts }, phase: res.phase, round: res.round, time: res.time, logs: res.logs }));
await browser.close();
