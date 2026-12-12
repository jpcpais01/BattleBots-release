#!/usr/bin/env node
// Amplitude of each defensive / evasive / gesture move: how far the head travels (height, sideways, forward) and how far the chest turns,
// so "reads too subtly at 1x" can be measured rather than guessed. Fighter 1 performs the move, fighter 0 stands off.
//   SHOTS_PORT=5731 node tools/defmeasure.mjs [maker] [moves comma list]
import { open, ready } from './lib.mjs';
const maker = process.argv[2] ?? 'talon';
const list = (process.argv[3] ?? 'slipL,slipR,duck,deflect,cover,block,dodgeBack,dodgeL,dodgeR,dodgeSlip,feintJab,parry,tauntFlex,tauntPoint,tauntShake,tauntBeckon,tauntChest,tauntWag,clinchIn,shove').split(',');
const { browser, page, logs } = await open('scene=fight&quality=low&difficulty=1', 320, 180);
await ready(page, 120000);
await page.evaluate(() => __bb.setTimeScale(0));
await page.evaluate(async (m) => { await __bb.goto('fight', { a: 'kodiak', b: m, seed: '3', difficulty: '1', theme: 'rustbelt' }); __bb.setTimeScale(0); __bb.skipTo('fight'); const s = __bb.scene(); s.ai[0].paused = true; s.ai[1].paused = true; s.world.live = true; }, maker);
const rows = [];
for (const mv of list) {
  const r = await page.evaluate(async (mv) => {
    const s = __bb.scene(); const [a, f] = s.fighters;
    a.reset(-4, 0, Math.PI / 2); f.reset(0.2, 0, -Math.PI / 2);
    __bb.step(80);
    const J = f.bot.joints; const P = [];
    const sample = () => { const v = J.head.getWorldPosition(new J.head.position.constructor()); const c = J.chest.getWorldPosition(new J.head.position.constructor()); const q = J.chest.getWorldQuaternion(new J.head.quaternion.constructor()); const h = [J.hand.L, J.hand.R].map((x) => x.getWorldPosition(new J.head.position.constructor())); P.push({ hx: v.x, hy: v.y, hz: v.z, cy: c.y, rx: f.x, rz: f.z, yaw: f.yaw, q: [q.x, q.y, q.z, q.w], h }); };
    sample(); const p0 = P[0];
    f.input.move = mv;
    let n = 0; for (; n < 120; n++) { __bb.step(1); sample(); }
    const c = Math.cos(p0.yaw), sn = Math.sin(p0.yaw);
    let dnY = 0, upY = 0, side = 0, fwd = 0, back = 0, hv = 0; let reachH = 0;
    for (const p of P) { const dx = p.hx - p0.hx, dz = p.hz - p0.hz; const lx = dx * c - dz * sn, lz = dx * sn + dz * c; dnY = Math.max(dnY, p0.hy - p.hy); upY = Math.max(upY, p.hy - p0.hy); side = Math.max(side, Math.abs(lx)); fwd = Math.max(fwd, lz); back = Math.min(back, lz); }
    // relative head offset (vs. the root, which also moves)
    let sideRel = 0, fwdRel = 0;
    for (const p of P) { const dx = (p.hx - p.rx) - (p0.hx - p0.rx), dz = (p.hz - p.rz) - (p0.hz - p0.rz); const lx = dx * c - dz * sn, lz = dx * sn + dz * c; sideRel = Math.max(sideRel, Math.abs(lx)); fwdRel = Math.max(fwdRel, Math.abs(lz)); }
    // chest turn
    let turn = 0; const q0 = p0.q; for (const p of P) { const d = Math.abs(q0[0] * p.q[0] + q0[1] * p.q[1] + q0[2] * p.q[2] + q0[3] * p.q[3]); turn = Math.max(turn, 2 * Math.acos(Math.min(1, d)) * 57.3); }
    const hh = f.anim.A; const dur = f.runner.cm ? f.runner.cm.total : 0;
    return { mv, dur: +dur.toFixed(2), headDown: +dnY.toFixed(2), headUp: +upY.toFixed(2), sideRel: +sideRel.toFixed(2), fwdRel: +fwdRel.toFixed(2), rootTravel: +side.toFixed(2), chestTurnDeg: Math.round(turn), A: +hh.toFixed(2) };
  }, mv);
  rows.push(r);
}
console.log('move          dur   headDown headUp  sideRel fwdRel  rootX  chestTurn');
for (const r of rows) console.log(r.mv.padEnd(13), String(r.dur).padEnd(5), String(r.headDown).padEnd(8), String(r.headUp).padEnd(7), String(r.sideRel).padEnd(7), String(r.fwdRel).padEnd(7), String(r.rootTravel).padEnd(6), r.chestTurnDeg);
if (logs.length) console.log(logs.slice(0, 3));
await browser.close();
