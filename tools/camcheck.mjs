#!/usr/bin/env node
// Broadcast camera check (v2): plays a match frame by frame and measures what the camera director promises.
//   node tools/camcheck.mjs <tag> <seed> [--a talon --b aegis --styleA aggressor --styleB counter --theme rustbelt]
//        [--secs 62] [--koAt 8] [--stride 3] [--w 844 --h 390 --scale 0.4 --dpr 1 --quality low] [--sheet 10 --win 30,42 --out /tmp/g2/cc] [--skipTo fight]
// Serves are expected on GFX_PORT (default 5741, a production build). The layout runs at the real viewport (so the HUD band is the real one:
// it is measured from the DOM) while --scale shrinks only the render resolution, which keeps the run fast.
// Per sampled frame:
//   * occlusion: rays from the camera to head, chest and hip of both bots (head and chest also +-0.3 m sideways) against the REAL arena triangles
//     (arena.debugRayBlocked) and against the OTHER bot's body (three capsules along feet -> pelvis -> chest -> head). A bot is HIDDEN when
//     head AND chest centre rays are blocked, FULLY HIDDEN when head, chest and hip are; HEAD HIDDEN counts the head alone.
//   * framing: both heads (top) must be below the top HUD band, feet above the bottom bar, and everyone inside the width: HEAD-IN-HUD, FEET-LOW, X-OUT.
//   * rhythm: shot, cut lengths (impact punch-ins are not cuts), cuts per minute, camera speed / acceleration, elevation angle per shot.
// With --sheet N a screenshot is saved every N samples together with a log of the shot on air (tools/camsheet.py builds a labelled contact sheet).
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
const W = Number(flag('w', '844')), H = Number(flag('h', '390')), DPR = Number(flag('dpr', '1'));
const SCALE = Number(flag('scale', '0.4'));
const quality = flag('quality', 'low');
const sheet = Number(flag('sheet', '0'));
const out = flag('out', '/tmp/g2/cc');
const pin = flag('pin', '');
const win = flag('win', '').split(',').map(Number);
const skipTo = flag('skipTo', 'fight');
const difficulty = flag('difficulty', '3');
const koAt = Number(flag('koAt', '0')); // force a KO of fighter 2 at this time (s) to test the KO / replay / victory / stretcher cameras
const [tag = 'cc', seed = '1'] = args;
const PORT = Number(process.env.GFX_PORT ?? 5741);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver|swiftshader|SwiftShader/i.test(t)) logs.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:${PORT}/?scene=fight&a=${A}&b=${B}&styleA=${SA}&styleB=${SB}&seed=${seed}&difficulty=${difficulty}&dynres=0&scale=${SCALE}&quality=${quality}&theme=${theme}${sheet ? '&preserve=1' : ''}`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 240000 });
await page.evaluate(() => { __bb.freeze(true); __bb.setTimeScale(0); __bb.skipTo('fight'); });
if (pin) await page.evaluate((p) => { __bb.scene().cam.bc.pin = p; }, pin);
await page.evaluate(() => { __bb.scene().cam.bc.dbg = {}; });
for (let i = 0; i < 40 && !(await page.evaluate(() => !!document.querySelector('.bb-top:not(.hide)'))); i++) await page.evaluate(() => __bb.step(15));
await page.evaluate(() => __bb.step(20));
// the real HUD band: bottom edge of the scorebug, top edge of the lowest controls (ticker / coach), as NDC y
const hud = await page.evaluate(() => {
  // layout boxes (offsetTop / offsetHeight), not the transformed rects: the HUD slides in
  const H = innerHeight;
  const edge = (e) => { let y = 0, x = e; while (x && x.id !== 'app') { y += x.offsetTop; x = x.offsetParent; } return [y, y + e.offsetHeight]; };
  let top = 0, bot = H;
  for (const e of document.querySelectorAll('.bb-top')) top = Math.max(top, edge(e)[1]);
  for (const e of document.querySelectorAll('.bb-ticker, .bb-coach')) if (e.offsetHeight > 2) bot = Math.min(bot, edge(e)[0]);
  return { topPx: top, botPx: bot, H, topNdc: 1 - (2 * top) / H, botNdc: 1 - (2 * bot) / H };
});
await page.evaluate((hud) => {
  const s = __bb.scene();
  const cam = s.camera;
  const V = cam.position.constructor;
  const mk = () => new V();
  const tmp = mk(), tmp2 = mk(), right = mk(), P = mk();
  const mkBot = () => ({ head: mk(), chest: mk(), hip: mk(), root: mk() });
  const bots = [mkBot(), mkBot()];
  const C = window.__cc = {
    hud, n: 0, t: 0, lastShot: '', curStart: 0, cutLens: [], cutKinds: [], prevPos: null, prevVel: null, accMax: 0, velMax: 0, accSum: 0, accN: 0,
    shots: {}, // per shot: samples
    occ: { arena: 0, bot: 0, anyRay: 0, headHidden: 0, bodyHidden: 0, fullHidden: 0, headHiddenByBot: 0, headHiddenByArena: 0 },
    occByShot: {}, // shot -> { n, headHidden, bodyHidden, fullHidden, anyRay }
    fr: { headInHud: 0, feetLow: 0, xOut: 0, behind: 0, any: 0, headTop: -9, postNear: 0 },
    frByShot: {}, elev: {}, minY: 99, maxY: 0, maxR: 0, fovMin: 99, fovMax: 0, minDist: 99, rows: [], bad: [],
    kick: { maxRoll: 0 }, shotSeq: [], minRoll: 0, badHud: [],
  };
  const bump = (o, k, key = 1) => { o[k] = (o[k] || 0) + key; };
  // distance between 3D segments (a: P1 Q1, b: P2 Q2) and point to segment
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
  const ptSeg = (px, py, pz, x1, y1, z1, x2, y2, z2) => segDist(px, py, pz, px, py, pz, x1, y1, z1, x2, y2, z2);
  // the other bot as three capsules feet -> pelvis -> chest -> head
  const capsules = (q) => [
    [q.root.x, 0, q.root.z, q.hip.x, q.hip.y, q.hip.z, 0.3],
    [q.hip.x, q.hip.y, q.hip.z, q.chest.x, q.chest.y, q.chest.z, 0.42],
    [q.chest.x, q.chest.y, q.chest.z, q.head.x, q.head.y, q.head.z, 0.3],
  ];
  // a target that is itself inside the padded wall (a bot hugging the pad) cannot be blamed on the camera
  const insideWall = (t) => { if (t.y > 1.3) return false; for (let k = 0; k < 8; k++) { const th = k * Math.PI / 4; const o = Math.cos(th) * t.x + Math.sin(th) * t.z; const al = -Math.sin(th) * t.x + Math.cos(th) * t.z; if (o > 4.89 && o < 5.4 && Math.abs(al) < 2.4) return true; } return false; };
  // 1 arena, 2 other bot, 0 clear
  const rayBlock = (T, other) => {
    if (insideWall(T)) return 0;
    if (s.arena.debugRayBlocked(P.x, P.y, P.z, T.x, T.y, T.z)) return 1;
    for (const c of capsules(other)) {
      const d = segDist(P.x, P.y, P.z, T.x, T.y, T.z, c[0], c[1], c[2], c[3], c[4], c[5]);
      if (d < c[6] && ptSeg(T.x, T.y, T.z, c[0], c[1], c[2], c[3], c[4], c[5]) > c[6] + 0.12) return 2;
    }
    return 0;
  };
  window.__ccSample = (dt) => {
    const c = window.__cc;
    c.t += dt;
    cam.updateMatrixWorld(true);
    P.copy(cam.position);
    const fs = s.fighters;
    for (let i = 0; i < 2; i++) {
      const J = fs[i].bot.joints, q = bots[i];
      fs[i].bot.root.getWorldPosition(q.root); J.head.getWorldPosition(q.head); J.chest.getWorldPosition(q.chest); J.pelvis.getWorldPosition(q.hip);
    }
    right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const shot = s.cam.mode === 'fight' || s.cam.mode === 'free' ? s.cam.shot : s.cam.mode;
    const kindKey = shot;
    const ob = (c.occByShot[kindKey] = c.occByShot[kindKey] || { n: 0, headHidden: 0, bodyHidden: 0, fullHidden: 0, anyRay: 0, arena: 0, bot: 0 });
    ob.n++;
    let anyRay = false, arenaHit = false, botHit = false;
    for (let fi = 0; fi < 2; fi++) {
      const q = bots[fi], o = bots[1 - fi];
      const cen = {};
      for (const [name, pt] of [['head', q.head], ['chest', q.chest], ['hip', q.hip]]) {
        for (const l of [-0.3, 0, 0.3]) {
          if (name === 'hip' && l !== 0) continue;
          tmp.copy(pt).addScaledVector(right, l);
          const r = rayBlock(tmp, o);
          if (l === 0) cen[name] = r;
          if (r) { anyRay = true; if (r === 1) arenaHit = true; else botHit = true; }
        }
      }
      if (cen.head) { c.occ.headHidden++; ob.headHidden++; if (cen.head === 1) c.occ.headHiddenByArena++; else c.occ.headHiddenByBot++; if (c.bad.length < 60) c.bad.push({ t: +c.t.toFixed(2), who: fi, shot, by: cen.head === 1 ? 'arena' : 'bot', dir: s.director.phase, P: [P.x, P.y, P.z].map((v) => +v.toFixed(2)) }); }
      if (cen.head && cen.chest) { c.occ.bodyHidden++; ob.bodyHidden++; }
      if (cen.head && cen.chest && cen.hip) { c.occ.fullHidden++; ob.fullHidden++; }
    }
    if (anyRay) { c.occ.anyRay++; ob.anyRay++; }
    if (arenaHit) { c.occ.arena++; ob.arena++; }
    if (botHit) { c.occ.bot++; ob.bot++; }
    // framing: head tops under the HUD band, feet above the bottom bar, everybody inside the width
    const fb = (c.frByShot[kindKey] = c.frByShot[kindKey] || { n: 0, headInHud: 0, feetLow: 0, xOut: 0, any: 0 });
    fb.n++;
    let inHud = false, feetLow = false, xOut = false;
    for (const q of bots) {
      tmp2.copy(q.head); tmp2.y += 0.28; tmp2.project(cam);
      c.fr.headTop = Math.max(c.fr.headTop, tmp2.y);
      if (tmp2.z > 1 || (tmp2.y > c.hud.topNdc - 0.02 && Math.abs(tmp2.x) <= 1)) inHud = true;
      if (Math.abs(tmp2.x) > 0.97) xOut = true;
      tmp2.copy(q.chest); tmp2.project(cam); if (Math.abs(tmp2.x) > 0.97 || tmp2.z > 1) xOut = true;
      tmp2.copy(q.root); tmp2.y = 0.0; tmp2.project(cam);
      if (tmp2.y < -0.93) feetLow = true;
      if (Math.abs(tmp2.x) > 0.97) xOut = true;
    }
    // a corner post close to the lens and inside the picture (a big dark column in the foreground)
    if (!['victory', 'stretcher', 'closeup', 'ko'].includes(shot)) {
      let near = false;
      for (let k = 0; k < 8; k++) {
        const th = (k + 0.5) * (Math.PI / 4), px = Math.cos(th) * 5.36, pz = Math.sin(th) * 5.36;
        if (Math.hypot(px - P.x, pz - P.z, Math.max(0, P.y - 2.55)) < 2.0) { tmp2.set(px, 1.5, pz); tmp2.project(cam); if (tmp2.z < 1 && Math.abs(tmp2.x) < 1.05) near = true; }
      }
      if (near) c.fr.postNear++;
    }
    if (inHud) { c.fr.headInHud++; fb.headInHud++; if (c.badHud.length < 40) c.badHud.push({ t: +c.t.toFixed(2), shot, dir: s.director.phase, ndc: bots.map((q) => { tmp2.copy(q.head); tmp2.y += 0.28; tmp2.project(cam); return [+tmp2.x.toFixed(2), +tmp2.y.toFixed(2)]; }), fov: +cam.fov.toFixed(1) }); }
    if (feetLow) { c.fr.feetLow++; fb.feetLow++; }
    if (xOut) { c.fr.xOut++; fb.xOut++; }
    if (inHud || feetLow || xOut) { c.fr.any++; fb.any++; }
    // camera path
    const r = Math.hypot(P.x, P.z);
    c.maxR = Math.max(c.maxR, r); c.minY = Math.min(c.minY, P.y); c.maxY = Math.max(c.maxY, P.y);
    c.fovMin = Math.min(c.fovMin, cam.fov); c.fovMax = Math.max(c.fovMax, cam.fov);
    for (const q of bots) c.minDist = Math.min(c.minDist, Math.hypot(P.x - q.root.x, P.z - q.root.z));
    // elevation angle of the shot (camera above the fighters' mid chest)
    const mx = (bots[0].chest.x + bots[1].chest.x) / 2, mz = (bots[0].chest.z + bots[1].chest.z) / 2, my = (bots[0].chest.y + bots[1].chest.y) / 2;
    const el = (Math.atan2(P.y - my, Math.hypot(P.x - mx, P.z - mz)) * 180) / Math.PI;
    const ev = (c.elev[shot] = c.elev[shot] || { n: 0, sum: 0, min: 99, max: -99 });
    ev.n++; ev.sum += el; ev.min = Math.min(ev.min, el); ev.max = Math.max(ev.max, el);
    // smoothness inside a shot (cuts excluded)
    const cutKey = s.cam.bc.tele.cuts * 1000 + s.cam.bc.tele.fixes; const cutNow = cutKey !== c.lastCuts; c.lastCuts = cutKey;
    const vel = c.prevPos ? [(P.x - c.prevPos[0]) / dt, (P.y - c.prevPos[1]) / dt, (P.z - c.prevPos[2]) / dt] : null;
    const base = shot === 'impact' ? c.lastBase : shot; const baseSame = base === c.lastBase; c.lastBase = base;
    if (vel && c.prevVel && !cutNow && !c.prevCut && baseSame) {
      const ac = Math.hypot(vel[0] - c.prevVel[0], vel[1] - c.prevVel[1], vel[2] - c.prevVel[2]) / dt;
      if (ac < 1500) { c.accMax = Math.max(c.accMax, ac); c.accSum += ac; c.accN++; }
      c.velMax = Math.max(c.velMax, Math.hypot(vel[0], vel[1], vel[2]));
    }
    c.prevPos = [P.x, P.y, P.z]; c.prevVel = vel; c.prevCut = cutNow || !baseSame;
    c.minRoll = Math.max(c.minRoll, Math.abs(right.y));
    c.shots[shot] = (c.shots[shot] || 0) + 1;
    c.n++;
    if (shot !== c.lastShot) {
      if (c.lastShot && c.lastShot !== 'impact') c.cutLens.push({ shot: c.lastShot, len: +(c.t - c.curStart).toFixed(2), next: shot });
      if (shot !== 'impact') c.curStart = c.t;
      c.lastShot = shot;
      c.shotSeq.push(shot);
    }
    const row = { t: +c.t.toFixed(2), shot, hid: (anyRay ? 1 : 0), hud: inHud ? 1 : 0 };
    c.rows.push(row);
    return row;
  };
}, hud);
if (skipTo !== 'fight') await page.evaluate((p) => { __bb.skipTo(p); }, skipTo);
const iters = Math.round((secs * 60) / stride);
const dt = stride / 60;
const t0 = Date.now();
const rows = [];
let koDone = false;
for (let i = 0; i < iters; i++) {
  if (koAt && !koDone && i * dt >= koAt) { koDone = true; await page.evaluate(() => __bb.scene().world.forceKO(1, 'CORE_COLLAPSE')); }
  await page.evaluate((n) => __bb.step(n), stride);
  const row = await page.evaluate((dt) => window.__ccSample(dt), dt);
  if (sheet && i % sheet === 0 && (win.length < 2 || (i * dt >= win[0] && i * dt <= win[1]))) { const fn = `${out}/${tag}_f${String(Math.floor(i / sheet)).padStart(4, '0')}.png`; await page.screenshot({ path: fn }); rows.push({ ...row, file: fn }); }
  if (i % 200 === 0) process.stderr.write(`${tag} ${i}/${iters} ${row.shot}\n`);
}
const res = await page.evaluate(() => {
  const s = __bb.scene();
  const c = window.__cc;
  const d = __bb.getState().details ?? {};
  const elev = {};
  for (const k in c.elev) elev[k] = { n: c.elev[k].n, avg: +(c.elev[k].sum / c.elev[k].n).toFixed(1), min: +c.elev[k].min.toFixed(1), max: +c.elev[k].max.toFixed(1) };
  return {
    hud: c.hud, n: c.n, occ: c.occ, occByShot: c.occByShot, fr: c.fr, frByShot: c.frByShot, shots: c.shots, elev,
    minDistToBot: +c.minDist.toFixed(2), maxCamRadius: +c.maxR.toFixed(2), camY: [+c.minY.toFixed(2), +c.maxY.toFixed(2)], fov: [+c.fovMin.toFixed(1), +c.fovMax.toFixed(1)],
    accMax: +c.accMax.toFixed(1), accAvg: +(c.accSum / Math.max(1, c.accN)).toFixed(2), velMax: +c.velMax.toFixed(2), rollMax: +c.minRoll.toFixed(3),
    cutLens: c.cutLens, bad: c.bad, badHud: c.badHud,
    tele: { ...s.cam.bc.tele, lengths: undefined, history: s.cam.bc.tele.history.slice(-60) }, rej: s.cam.bc.dbg, phase: d.phase, round: d.round, time: d.time, dir: d.director?.phase,
  };
});
res.tag = tag; res.seed = seed; res.wallSec = Math.round((Date.now() - t0) / 1000);
if (logs.length) res.logs = logs.slice(0, 6);
writeFileSync(`${out}/${tag}.json`, JSON.stringify(res, null, 1));
if (sheet) writeFileSync(`${out}/${tag}_rows.json`, JSON.stringify(rows));
// shots ended by a replay or a knockdown are event cuts; the rhythm numbers are the director's own
const lens = res.cutLens.filter((c) => !['replay', 'knock', 'impact'].includes(c.next) && !['replay', 'knock'].includes(c.shot)).map((c) => c.len);
const shortCuts = lens.filter((l) => l < 1.5).length;
const pct = (v) => +((100 * v) / Math.max(1, res.n)).toFixed(2);
const sumBy = (o, k) => Object.fromEntries(Object.entries(o).filter(([, v]) => v[k]).map(([s, v]) => [s, v[k]]));
console.log(JSON.stringify({
  tag, seed, vp: `${W}x${H}`, hudBand: { top: +res.hud.topNdc.toFixed(3), bot: +res.hud.botNdc.toFixed(3) }, samples: res.n,
  occ: { anyRay: res.occ.anyRay, arena: res.occ.arena, bot: res.occ.bot, headHidden: res.occ.headHidden, bodyHidden: res.occ.bodyHidden, fullHidden: res.occ.fullHidden, anyRayPct: pct(res.occ.anyRay), byShot: sumBy(res.occByShot, 'headHidden'), fullByShot: sumBy(res.occByShot, 'fullHidden') },
  frame: { postNear: res.fr.postNear, headInHud: res.fr.headInHud, feetLow: res.fr.feetLow, xOut: res.fr.xOut, any: res.fr.any, maxHeadNdc: +res.fr.headTop.toFixed(3), hudByShot: sumBy(res.frByShot, 'headInHud') },
  shots: res.shots, elev: res.elev, cuts: lens.length, shortCuts, lenMin: Math.min(...lens), lenAvg: +(lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length)).toFixed(2), cutsPerMin: +((lens.length * 60) / secs).toFixed(1),
  minD: res.minDistToBot, maxR: res.maxCamRadius, camY: res.camY, fov: res.fov, accMax: res.accMax, accAvg: res.accAvg, velMax: res.velMax,
  tele: { cutWhy: res.tele.cutWhy, frames: res.tele.frames, msAvg: +(res.tele.ms / Math.max(1, res.tele.frames)).toFixed(3), msMax: +res.tele.msMax.toFixed(2), blocked: res.tele.blocked, why: res.tele.why, fixes: res.tele.fixes, noPlace: res.tele.noPlace, impacts: res.tele.impacts, cuts: res.tele.cuts },
  phase: res.phase, round: res.round, time: res.time, logs: res.logs,
}));
await browser.close();
