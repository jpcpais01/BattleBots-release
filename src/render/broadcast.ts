import { Vector3 } from 'three';
import { angleDiff, clamp, hyp2, noise1 } from '../anim/curves';
import type { Rng } from '../core/rng';

/**
 * The broadcast camera director (DESIGN 7.1c). It owns the shot type, the cut rules and the framing of the live fight:
 *  - shot types: wide master, side tracking, low hero, over-the-shoulder, ringside handheld, overhead, tight impact punch-in, knockdown
 *    low angle, and the replay cameras;
 *  - cut rules: a shot lives at least `shotMin` seconds (1.5 s floor); only an impact punch-in may cut earlier;
 *  - the 180 degree line: the camera stays on the side of the bots' axis where the player's bot is on the left, flips only when
 *    that side has no room, and never inside a sequence otherwise;
 *  - framing: both bots are kept in frame (HUD-safe margins) by solving the field of view for the chosen position, except for the
 *    deliberate close-ups (over-the-shoulder, impact);
 *  - bounds: the camera is inside the ring or above the wall (>= 1.55 m), never inside the media barrier, never inside a bot.
 */
export type ShotId = 'master' | 'side' | 'hero' | 'ots' | 'ringside' | 'overhead' | 'impact' | 'knock' | 'corner' | 'replay';

export interface BcFighter {
  x: number;
  z: number;
  /** stature (m) */
  h: number;
  /** body radius */
  r: number;
  /** head world position */
  hx: number;
  hy: number;
  hz: number;
  /** chest world position (hands and fists work near it) */
  state: string;
  attacking: boolean;
}

export interface BcContext {
  /** scene phase */
  phase: string;
  /** director phase */
  dir: string;
  momentum: number;
  /** fighter index currently throwing a strike, -1 none */
  attacker: number;
  aspect: number;
}

export interface BcOut {
  pos: Vector3;
  look: Vector3;
  fov: number;
  /** true on the frame the camera cuts (the camera snaps instead of gliding) */
  cut: boolean;
}

interface ShotSpec {
  min: number;
  max: number;
}

const SHOTS: Record<string, ShotSpec> = {
  master: { min: 3.2, max: 5.8 },
  side: { min: 2.6, max: 4.6 },
  hero: { min: 2.4, max: 4.2 },
  ots: { min: 1.7, max: 3.0 },
  ringside: { min: 2.8, max: 4.8 },
  overhead: { min: 2.2, max: 3.4 },
};

const WALL_R = 4.5;
const WALL_OUT = 5.3;
const MAX_R = 7.35;
const MIN_OUT_Y = 1.95;
const MAR_X = 0.84;
const MAR_TOP = 0.62;
const MAR_BOT = 0.8;
const _p = new Vector3();
const _q = new Vector3();
const _right = new Vector3();
const _fw = new Vector3();
const _up = new Vector3();

export interface BcTelemetry {
  cuts: number;
  impacts: number;
  lineCrosses: number;
  /** length (s) of each finished shot except impacts and replay */
  lengths: number[];
  /** over all live shots of the match (lengths keeps a window only) */
  lenMin: number;
  lenSum: number;
  lenN: number;
  shortCuts: number;
  history: string[];
  closeCuts: number;
}

export class Broadcast {
  shot: ShotId = 'master';
  shotT = 0;
  private shotLen = 4;
  private lineSide = 1;
  private az = 0;
  private azOff = 0.2;
  private prevShots: ShotId[] = [];
  private lastImpactT = -99;
  private time = 0;
  private impactAt = new Vector3();
  private impactLeft = 0;
  private afterImpact = 0;
  private knockSide = 1;
  private seed: number;
  private otsWho = 0;
  private heroWho = 0;
  readonly tele: BcTelemetry = { cuts: 0, impacts: 0, lineCrosses: 0, lengths: [], lenMin: 99, lenSum: 0, lenN: 0, shortCuts: 0, history: [], closeCuts: 0 };
  // replay camera
  private replay: { on: boolean; t: number; style: number; focus: Vector3; dx: number; dz: number; dur: number } = { on: false, t: 0, style: 0, focus: new Vector3(), dx: 1, dz: 0, dur: 3 };
  private rng: Rng;
  private cutPending = true;

  constructor(rng: Rng) {
    this.rng = rng;
    this.seed = rng.range(0, 100);
    this.az = 0;
  }

  /** reset for a new round / scene (cut to a master) */
  begin(): void {
    this.shot = 'master';
    this.shotT = 0;
    this.shotLen = 3;
    this.cutPending = true;
    this.impactLeft = 0;
  }

  get replaying(): boolean {
    return this.replay.on;
  }

  // ---- events ---------------------------------------------------------------------------------------------------

  /** tools: hold one shot type (no cuts, no punch-ins) */
  pin: ShotId | '' = '';

  /** a hit landed at (x, y, z): big ones get an impact punch-in */
  hit(x: number, y: number, z: number, force: number, crit: boolean, knockdown: boolean, detach: boolean): void {
    if (this.pin) return;
    if (this.replay.on) return;
    const big = detach || knockdown || crit || force >= 0.9;
    if (!big) return;
    if (this.shot === 'impact' || this.shot === 'knock') return;
    if (this.time - this.lastImpactT < 4.5 && !detach && !knockdown) return;
    // a punch-in right after a cut would flicker: leave the new shot on air for a moment
    if (this.shotT < 0.6 && !detach && !knockdown) return;
    this.impactAt.set(x, y, z);
    this.lastImpactT = this.time;
    this.enter('impact', true);
    this.impactLeft = detach || knockdown ? 1.0 : 0.75;
    this.tele.impacts++;
  }

  /** the referee's count starts: a low angle on the downed bot until it is up */
  knockdown(side: number): void {
    this.knockSide = side;
    this.enter('knock', true);
  }

  startReplay(fx: number, fy: number, fz: number, dx: number, dz: number, style: number, dur: number): void {
    this.replay.on = true;
    this.replay.t = 0;
    this.replay.style = style;
    this.replay.focus.set(fx, fy, fz);
    this.replay.dx = dx;
    this.replay.dz = dz;
    this.replay.dur = dur;
    this.shot = 'replay';
    this.cutPending = true;
  }

  stopReplay(): void {
    if (!this.replay.on) return;
    this.replay.on = false;
    this.enter('master', true);
    this.shotLen = 2.2;
  }

  // ---- shot selection -------------------------------------------------------------------------------------------

  private enter(s: ShotId, forced = false): void {
    if (this.shot !== 'impact' && this.shot !== 'replay' && this.shot !== 'knock' && this.shotT > 0.05) {
      this.tele.lengths.push(+this.shotT.toFixed(2));
      if (!forced) this.tele.lenMin = Math.min(this.tele.lenMin, this.shotT);
      this.tele.lenSum += this.shotT;
      this.tele.lenN++;
      if (this.shotT < 1.5 - 0.05 && !forced) this.tele.shortCuts++;
    }
    if (this.shot !== s) {
      this.prevShots.push(this.shot);
      if (this.prevShots.length > 4) this.prevShots.shift();
    }
    this.shot = s;
    this.shotT = 0;
    this.cutPending = true;
    this.tele.cuts++;
    this.tele.history.push(s);
    if (this.tele.history.length > 400) this.tele.history.shift();
    const sp = SHOTS[s];
    this.shotLen = sp ? this.rng.range(sp.min, sp.max) : 1;
    this.azOff = ({ master: 0.28, side: 0.0, hero: 0.5, ringside: -0.2, overhead: 0, ots: 0, impact: 0, knock: 0, corner: 0, replay: 0 } as Record<string, number>)[s] * (this.rng.chance(0.5) ? 1 : -1) ;
  }

  private pick(ctx: BcContext, a: BcFighter, b: BcFighter): ShotId {
    const w: Partial<Record<ShotId, number>> = {};
    const d = ctx.dir;
    if (d === 'feel') Object.assign(w, { master: 2, ringside: 2, side: 1.6, hero: 1, overhead: 0.2 });
    else if (d === 'exchange') Object.assign(w, { side: 2.2, hero: 1.6, ots: 1.3, master: 1, ringside: 1.2, overhead: 0.15 });
    else if (d === 'finish' || d === 'pressure') Object.assign(w, { side: 2, ots: 2, hero: 1.5, ringside: 1 });
    else if (d === 'clinch') Object.assign(w, { side: 2, overhead: 1.2, hero: 1 });
    else if (d === 'recover') Object.assign(w, { master: 2, ringside: 1 });
    else Object.assign(w, { master: 2, ringside: 1.5, side: 1.2, hero: 0.6 });
    const sep = hyp2(b.x - a.x, b.z - a.z);
    // too close for a low hero or an overhead when they are far apart, no OTS when they are far apart
    if (sep > 3.2) {
      w.ots = 0;
      w.hero = (w.hero ?? 0) * 0.4;
    }
    for (let i = 0; i < this.prevShots.length; i++) {
      const p = this.prevShots[this.prevShots.length - 1 - i];
      if (p in w) w[p as keyof typeof w] = (w[p as keyof typeof w] ?? 0) * (i === 0 ? 0 : i === 1 ? 0.45 : 0.8);
    }
    if (this.shot in w) w[this.shot as keyof typeof w] = 0;
    let total = 0;
    for (const k in w) total += w[k as ShotId] ?? 0;
    let r = this.rng.next() * total;
    for (const k in w) {
      r -= w[k as ShotId] ?? 0;
      if (r <= 0) return k as ShotId;
    }
    return 'master';
  }

  // ---- per frame ------------------------------------------------------------------------------------------------

  compute(dt: number, a: BcFighter, b: BcFighter, ctx: BcContext, out: BcOut): void {
    this.time += dt;
    this.shotT += dt;
    out.cut = false;
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const ux = b.x - a.x;
    const uz = b.z - a.z;
    const sep = hyp2(ux, uz) || 1e-3;

    // ---- the line: camera on the side where the player's bot (A) is on the left
    const nAz = Math.atan2(-uz, ux);
    const natural = nAz;
    const want = this.lineSide > 0 ? natural : natural + Math.PI;
    if (this.cutPending && this.shot !== 'replay') {
      // flips only on a cut and only when the natural side has no room (the bots are against the wall on that side)
      const pr = hyp2(mx + Math.sin(want) * 5, mz + Math.cos(want) * 5);
      const prOpp = hyp2(mx - Math.sin(want) * 5, mz - Math.cos(want) * 5);
      if (pr > MAX_R + 1.8 && prOpp < pr - 1.2) {
        this.lineSide = -this.lineSide;
        this.tele.lineCrosses++;
      }
    }
    const targetAz = this.lineSide > 0 ? natural : natural + Math.PI;
    if (this.cutPending) this.az = targetAz;
    else {
      const diff = angleDiff(this.az, targetAz);
      const dead = 0.32;
      if (Math.abs(diff) > dead) this.az += (diff - Math.sign(diff) * dead) * (1 - Math.exp(-2.2 * dt));
      this.az += diff * (1 - Math.exp(-0.25 * dt));
    }

    // ---- shot logic
    if (this.replay.on) {
      this.replay.t += dt;
      this.replayCam(a, b, ctx, out);
      this.finish(out, ctx, a, b);
      return;
    }
    if (this.shot === 'impact') {
      this.impactLeft -= dt;
      if (this.impactLeft <= 0) {
        this.enter(this.rng.chance(0.55) ? 'side' : 'hero');
        this.afterImpact = 0.5;
      }
    } else if (this.shot === 'knock') {
      if (ctx.dir !== 'knockdown') {
        this.enter('master', true);
        this.shotLen = 2.2;
      }
    } else if (this.pin) {
      if (this.shot !== this.pin) this.enter(this.pin, true);
    } else {
      const minLen = Math.max(1.5, this.shotLen);
      // a phase change may end a shot early, but never below the 1.5 s floor
      const phaseWant = this.phaseOverride(ctx);
      if (this.shotT >= minLen || (phaseWant && this.shotT >= 1.5 && phaseWant !== this.shot)) {
        this.enter(phaseWant && phaseWant !== this.shot && this.shotT < minLen ? phaseWant : this.pick(ctx, a, b));
        if (this.shot === 'ots') this.otsWho = ctx.attacker >= 0 ? ctx.attacker : this.rng.chance(0.5) ? 0 : 1;
        if (this.shot === 'hero') this.heroWho = this.rng.chance(0.5) ? 0 : 1;
      }
    }
    void this.afterImpact;

    const fitOnly = this.shot !== 'ots' && this.shot !== 'impact';
    this.pose(dt, a, b, ctx, out, mx, mz, sep, fitOnly);
    this.finish(out, ctx, a, b);
  }

  private phaseOverride(ctx: BcContext): ShotId | null {
    if (ctx.phase === 'break' || ctx.phase === 'roundEnd') return this.shot === 'master' ? null : 'master';
    return null;
  }

  private finish(out: BcOut, ctx: BcContext, a: BcFighter, b: BcFighter): void {
    this.constrain(out.pos, a, b, this.shot === 'ots');
    if (this.cutPending) {
      out.cut = true;
      this.cutPending = false;
    }
    void ctx;
  }

  /** place the camera for the current shot */
  private pose(dt: number, a: BcFighter, b: BcFighter, ctx: BcContext, out: BcOut, mx: number, mz: number, sep: number, fit: boolean): void {
    const P = out.pos;
    const L = out.look;
    let y = 2.2;
    let D = 7;
    let lookY = 1.15;
    let fovMin = 28;
    let fovMax = 46;
    const az = this.az + this.azOff;
    const noiseT = this.time * 1.7 + this.seed;
    switch (this.shot) {
      case 'master': {
        y = 2.5 + clamp(sep * 0.12, 0, 0.5);
        D = 6.4 + sep * 0.5;
        lookY = 1.1;
        fovMin = 30;
        fovMax = 48;
        P.set(mx + Math.sin(az) * D, y, mz + Math.cos(az) * D);
        L.set(mx, lookY, mz);
        break;
      }
      case 'side': {
        y = 1.45;
        D = 4.6 + sep * 0.7;
        lookY = 1.2;
        fovMin = 27;
        fovMax = 46;
        P.set(mx + Math.sin(az) * D, y, mz + Math.cos(az) * D);
        L.set(mx, lookY, mz);
        break;
      }
      case 'hero': {
        // low and close, looking up at the pair from beside the hero bot
        const hero = this.heroWho === 0 ? a : b;
        y = 0.55;
        D = 3.7 + sep * 0.45;
        lookY = 1.35;
        fovMin = 32;
        fovMax = 54;
        const bx = mx * 0.6 + hero.x * 0.4;
        const bz = mz * 0.6 + hero.z * 0.4;
        P.set(bx + Math.sin(az) * D, y, bz + Math.cos(az) * D);
        L.set(mx, lookY, mz);
        break;
      }
      case 'ringside': {
        // outside the ropes, handheld, telephoto
        const R = 5.9;
        const dx = Math.sin(this.az + this.azOff * 0.5);
        const dz = Math.cos(this.az + this.azOff * 0.5);
        // solve |M + d * t| = R for t > 0
        const bq = mx * dx + mz * dz;
        const cq = mx * mx + mz * mz - R * R;
        // never from across the whole ring: past ~6 m the bots shrink to dots, so the camera steps in over the ropes instead
        const t = Math.min(6.2, -bq + Math.sqrt(Math.max(0, bq * bq - cq)));
        y = MIN_OUT_Y;
        lookY = 1.05;
        fovMin = 22;
        fovMax = 40;
        P.set(mx + dx * t + noise1(noiseT) * 0.05, y + noise1(noiseT + 9.1) * 0.04, mz + dz * t + noise1(noiseT + 21.7) * 0.05);
        L.set(mx + noise1(noiseT + 33.3) * 0.12, lookY + noise1(noiseT + 41.9) * 0.06, mz + noise1(noiseT + 57.1) * 0.12);
        break;
      }
      case 'overhead': {
        y = 6.6;
        lookY = 0.6;
        fovMin = 36;
        fovMax = 58;
        P.set(mx + Math.sin(this.az) * 1.4, y, mz + Math.cos(this.az) * 1.4);
        L.set(mx, lookY, mz);
        break;
      }
      case 'ots': {
        // over the shoulder of the striker: behind and a little to the side of it, looking at the other bot's head
        const me = this.otsWho === 0 ? a : b;
        const you = this.otsWho === 0 ? b : a;
        let fx = you.x - me.x;
        let fz = you.z - me.z;
        const fl = hyp2(fx, fz) || 1;
        fx /= fl;
        fz /= fl;
        // lateral offset on the line side so the striker's shoulder frames the shot
        const sx = -fz * (this.lineSide > 0 ? 1 : -1) * (this.otsWho === 0 ? 1 : -1);
        const sz = fx * (this.lineSide > 0 ? 1 : -1) * (this.otsWho === 0 ? 1 : -1);
        P.set(me.x - fx * 2.5 + sx * 1.05, me.h * 0.9 + 0.55, me.z - fz * 2.5 + sz * 1.05);
        L.set(you.hx * 0.6 + you.x * 0.4, you.hy - 0.3, you.hz * 0.6 + you.z * 0.4);
        D = 1.5;
        this.fov(out, 38, 38);
        return;
      }
      case 'impact': {
        // tight punch-in on the contact point from the line side, slowly pushing in
        const k = clamp(this.shotT / 0.9, 0, 1);
        const dd = 3.7 - 0.5 * k;
        const nx = Math.sin(this.az + 0.25);
        const nz = Math.cos(this.az + 0.25);
        P.set(this.impactAt.x + nx * dd, Math.max(1.0, this.impactAt.y + 0.45), this.impactAt.z + nz * dd);
        L.copy(this.impactAt);
        L.y -= 0.1;
        this.fov(out, 31 - 3 * k, 31 - 3 * k);
        return;
      }
      case 'knock': {
        // low angle across the downed bot from its side, the standing bot in the background
        const dn = a.state === 'down' || a.state === 'ko' ? a : b;
        const st = dn === a ? b : a;
        const cx = dn.x * 0.7 + st.x * 0.3;
        const cz = dn.z * 0.7 + st.z * 0.3;
        y = 0.7;
        D = 4.4;
        lookY = 0.55;
        P.set(cx + Math.sin(this.az + 0.5 * this.knockSide) * D, y, cz + Math.cos(this.az + 0.5 * this.knockSide) * D);
        L.set(cx, lookY, cz);
        fovMin = 34;
        fovMax = 56;
        break;
      }
      default:
        P.set(mx + Math.sin(az) * 7, 2.3, mz + Math.cos(az) * 7);
        L.set(mx, 1.1, mz);
    }
    this.constrain(P, a, b, false);
    // fit both bots: widen the field of view to what the framing needs; when the lens runs out pull the camera back
    let f = fit ? this.fitFov(P, L, a, b, ctx.aspect) : fovMin;
    if (fit && f > fovMax) {
      const dir = _q.set(P.x - L.x, 0, P.z - L.z);
      const dl = dir.length() || 1;
      dir.multiplyScalar(1 / dl);
      const more = clamp((f / fovMax - 1) * dl * 1.4, 0, 4.5);
      P.x += dir.x * more;
      P.z += dir.z * more;
      this.constrain(P, a, b, false);
      f = this.fitFov(P, L, a, b, ctx.aspect);
    }
    this.fov(out, clamp(f, fovMin, 62), clamp(f, fovMin, 62));
    void dt;
    void D;
  }

  private fov(out: BcOut, v: number, _w: number): void {
    out.fov = v;
  }

  /** vertical field of view (deg) at which both bots fit inside the HUD-safe window from this camera */
  private fitFov(P: Vector3, L: Vector3, a: BcFighter, b: BcFighter, aspect: number): number {
    _fw.subVectors(L, P).normalize();
    _up.set(0, 1, 0);
    _right.crossVectors(_fw, _up).normalize();
    _up.crossVectors(_right, _fw);
    let need = 0.2;
    const test = (x: number, y: number, z: number): void => {
      _p.set(x - P.x, y - P.y, z - P.z);
      const zz = _p.dot(_fw);
      if (zz < 0.3) return;
      const xx = _p.dot(_right);
      const yy = _p.dot(_up);
      const tx = Math.abs(xx) / zz / (MAR_X * aspect);
      const ty = yy >= 0 ? yy / zz / MAR_TOP : -yy / zz / MAR_BOT;
      need = Math.max(need, tx, ty);
    };
    for (const f of [a, b]) {
      test(f.x, 0.05, f.z);
      test(f.hx, f.hy + 0.28, f.hz);
      test(f.x + _right.x * 0.62, f.h * 0.6, f.z + _right.z * 0.62);
      test(f.x - _right.x * 0.62, f.h * 0.6, f.z - _right.z * 0.62);
    }
    return (2 * Math.atan(need) * 180) / Math.PI;
  }

  /** keep the camera inside the ring or above the wall, inside the barrier, out of the bots */
  private constrain(P: Vector3, a: BcFighter, b: BcFighter, ots: boolean): void {
    const r = hyp2(P.x, P.z);
    if (r > MAX_R) {
      P.x *= MAX_R / r;
      P.z *= MAX_R / r;
    }
    const r2 = hyp2(P.x, P.z);
    if (r2 > WALL_R) {
      if (r2 < WALL_OUT) {
        if (P.y < 1.55) {
          if (r2 < (WALL_R + WALL_OUT) * 0.5) {
            P.x *= WALL_R / r2;
            P.z *= WALL_R / r2;
          } else {
            P.x *= WALL_OUT / r2;
            P.z *= WALL_OUT / r2;
            P.y = MIN_OUT_Y;
          }
        }
      } else if (P.y < MIN_OUT_Y) P.y = MIN_OUT_Y;
    }
    if (P.y < 0.3) P.y = 0.3;
    // out of the bots (except the over-the-shoulder shot, which lives next to one by design)
    if (!ots && P.y < 2.6) {
      for (const f of [a, b]) {
        const dx = P.x - f.x;
        const dz = P.z - f.z;
        const d = hyp2(dx, dz);
        const min = 1.25;
        if (d < min) {
          const k = d > 1e-3 ? min / d : 1;
          P.x = f.x + (d > 1e-3 ? dx * k : min);
          P.z = f.z + (d > 1e-3 ? dz * k : 0);
        }
      }
    }
  }

  // ---- replay cameras -------------------------------------------------------------------------------------------

  private replayCam(a: BcFighter, b: BcFighter, ctx: BcContext, out: BcOut): void {
    const R = this.replay;
    const u = clamp(R.t / R.dur, 0, 1);
    const f = R.focus;
    // follow the action a little: the focus drifts toward the midpoint of the bots
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const fx = f.x * 0.6 + mx * 0.4;
    const fz = f.z * 0.6 + mz * 0.4;
    const base = Math.atan2(R.dx, R.dz);
    const P = out.pos;
    const L = out.look;
    switch (R.style) {
      case 0: {
        // orbit: sweeps 90 degrees around the contact point at head height
        const ang = base + Math.PI * 0.5 - u * Math.PI * 0.55;
        const dd = 4.9 - 0.9 * u;
        P.set(fx + Math.sin(ang) * dd, 1.75 - 0.3 * u, fz + Math.cos(ang) * dd);
        L.set(fx, Math.max(0.9, f.y) - 0.1, fz);
        out.fov = 38;
        break;
      }
      case 1: {
        // low push-in from the hero angle
        const ang = base - Math.PI * 0.62;
        const dd = 5.0 - 1.4 * u;
        P.set(fx + Math.sin(ang) * dd, 0.55 + 0.4 * u, fz + Math.cos(ang) * dd);
        L.set(fx, Math.max(1.0, f.y) + 0.15, fz);
        out.fov = 42 - 5 * u;
        break;
      }
      default: {
        // side dolly: a slow track along the axis of the blow
        const ang = base + Math.PI * 0.5;
        const dd = 4.7;
        const sl = (u - 0.5) * 1.1;
        P.set(fx + Math.sin(ang) * dd + Math.sin(base) * sl, 1.35, fz + Math.cos(ang) * dd + Math.cos(base) * sl);
        L.set(fx, Math.max(0.95, f.y), fz);
        out.fov = 37;
      }
    }
    void ctx;
    this.constrain(P, a, b, false);
  }
}
