import type { Group, Object3D, Quaternion, Vector3 } from 'three';
import { Animator } from '../anim/animator';
import type { Fighter } from './fighter';

/**
 * Instant replays (DESIGN 7.1c). Every sim step both fighters' poses (17 joint quaternions, pelvis, root) are written into a ring buffer
 * (10 s). Big moments (a part comes off, a knockdown, the reactor blows, a crushing crit, the KO) become clips: 1 s before to ~1 s after
 * the event, cut out of the ring once the post-roll has been recorded. A clip is played back through `Animator.poseFrames` in slow
 * motion with a dedicated camera; the detaching part is re-attached to the body for the frames before it came off.
 */
const CAP = 660;
const F = Animator.FRAME;
export const PRE = 66;
export const POST = 54;

export interface ReplayDetach {
  fighter: number;
  slot: string;
  side: string;
  root: Object3D;
  parent: Object3D;
  holder: Group;
  pos: Vector3;
  quat: Quaternion;
  scale: Vector3;
  hpos: Vector3;
  hquat: Quaternion;
  hscale: Vector3;
  /** holder world transform per frame after the event: x y z qx qy qz qw */
  tail: number[];
}

export interface ReplayClip {
  kind: 'detach' | 'knockdown' | 'explosion' | 'crit' | 'ko' | 'hit';
  score: number;
  round: number;
  frames: Float32Array;
  n: number;
  eventAt: number;
  /** replay frame counter when the clip was cut (a clip that has waited too long for a calm moment is stale) */
  madeAt: number;
  fx: number;
  fy: number;
  fz: number;
  dx: number;
  dz: number;
  label: string;
  detach?: ReplayDetach;
}

interface Pending {
  at: number;
  kind: ReplayClip['kind'];
  score: number;
  round: number;
  fx: number;
  fy: number;
  fz: number;
  dx: number;
  dz: number;
  label: string;
  detach?: ReplayDetach;
}

export class ReplaySystem {
  private readonly buf = new Float32Array(CAP * 2 * F);
  private frame = 0;
  private pending: Pending[] = [];
  /** finished clips, newest last */
  readonly clips: ReplayClip[] = [];
  playing = false;
  clip: ReplayClip | null = null;
  pos = 0;
  /** stats for the sim tools */
  played = 0;
  private attachedOnBody = false;
  private saved: Array<{ idx: number; q: Quaternion }> = [];
  private savedHolder: { p: Vector3; q: Quaternion; vis: boolean } | null = null;
  private savedRootLocal: { p: Vector3; q: Quaternion; s: Vector3 } | null = null;

  constructor(private readonly f: [Fighter, Fighter]) {}

  get frames(): number {
    return this.frame;
  }

  reset(): void {
    this.frame = 0;
    this.pending.length = 0;
    this.clips.length = 0;
  }

  /** call once after every live sim step */
  record(): void {
    const slot = this.frame % CAP;
    this.f[0].anim.capture(this.buf, slot * 2 * F);
    this.f[1].anim.capture(this.buf, slot * 2 * F + F);
    this.frame++;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if (p.detach) {
        const h = p.detach.holder;
        p.detach.tail.push(h.position.x, h.position.y, h.position.z, h.quaternion.x, h.quaternion.y, h.quaternion.z, h.quaternion.w);
      }
      if (this.frame >= p.at + POST) {
        this.finish(p);
        this.pending.splice(i, 1);
      }
    }
  }

  /** something worth replaying happened on this step */
  event(kind: ReplayClip['kind'], score: number, round: number, x: number, y: number, z: number, dx: number, dz: number, label: string, detach?: ReplayDetach): void {
    // a stronger moment within 1.2 s replaces a weaker pending one (one clip per moment)
    for (const p of this.pending) {
      if (Math.abs(p.at - this.frame) < 72) {
        if (score <= p.score) return;
        p.score = score;
        p.kind = kind;
        p.label = label;
        p.fx = x;
        p.fy = y;
        p.fz = z;
        p.dx = dx;
        p.dz = dz;
        p.round = round;
        if (detach) p.detach = detach;
        return;
      }
    }
    this.pending.push({ at: this.frame, kind, score, round, fx: x, fy: y, fz: z, dx, dz, label, detach });
  }

  /** the recording stops (match over): finish what is pending with the frames that exist */
  flush(): void {
    for (const p of this.pending) this.finish(p);
    this.pending.length = 0;
  }

  private finish(p: Pending): void {
    const end = Math.min(this.frame, p.at + POST);
    const start = Math.max(p.at - PRE, this.frame - CAP, 0);
    const n = end - start;
    if (n < 20) return;
    const frames = new Float32Array(n * 2 * F);
    for (let i = 0; i < n; i++) {
      const s = ((start + i) % CAP) * 2 * F;
      frames.set(this.buf.subarray(s, s + 2 * F), i * 2 * F);
    }
    this.clips.push({
      kind: p.kind, score: p.score, round: p.round, frames, n, eventAt: p.at - start, madeAt: this.frame, fx: p.fx, fy: p.fy, fz: p.fz, dx: p.dx, dz: p.dz, label: p.label, detach: p.detach,
    });
    if (this.clips.length > 14) this.clips.splice(0, this.clips.length - 14);
  }

  /** the best clip of a round (highest score), optionally newer than a clip index */
  bestOfRound(round: number): ReplayClip | null {
    let best: ReplayClip | null = null;
    for (const c of this.clips) if (c.round === round && (!best || c.score > best.score)) best = c;
    return best;
  }

  /** the newest unplayed clip with at least this score */
  take(minScore: number, kind?: ReplayClip['kind']): ReplayClip | null {
    for (let i = this.clips.length - 1; i >= 0; i--) {
      const c = this.clips[i];
      if (c.score >= minScore && (!kind || c.kind === kind) && !played.has(c)) return c;
    }
    return null;
  }

  /** forget a clip that missed its moment */
  drop(c: ReplayClip): void {
    played.add(c);
  }

  // ---- playback -------------------------------------------------------------------------------------------------

  start(c: ReplayClip): void {
    this.clip = c;
    this.playing = true;
    this.pos = 0;
    played.add(c);
    this.played++;
    this.saved.length = 0;
    this.savedHolder = null;
    this.savedRootLocal = null;
    const d = c.detach;
    if (d) {
      const J = this.f[d.fighter].anim;
      void J;
      const mask = Animator.jointMask(d.slot, d.side);
      const joints = this.f[d.fighter].bot.joints;
      const list = [joints.pelvis, joints.spine, joints.chest, joints.neck, joints.head, joints.upperArm.L, joints.upperArm.R, joints.forearm.L, joints.forearm.R, joints.hand.L, joints.hand.R, joints.thigh.L, joints.thigh.R, joints.shin.L, joints.shin.R, joints.foot.L, joints.foot.R];
      for (let i = 0; i < list.length; i++) if ((mask >> i) & 1) this.saved.push({ idx: i, q: list[i].quaternion.clone() });
      this.savedHolder = { p: d.holder.position.clone(), q: d.holder.quaternion.clone(), vis: d.holder.visible };
      this.savedRootLocal = { p: d.root.position.clone(), q: d.root.quaternion.clone(), s: d.root.scale.clone() };
      this.attachedOnBody = false;
    }
  }

  /** playback speed (frames per frame) at clip frame i: slow through the contact, quicker at both ends */
  private speedAt(i: number, ev: number): number {
    const d = Math.abs(i - ev);
    if (d <= 9) return 0.3;
    if (d <= 24) return 0.3 + (0.48 - 0.3) * ((d - 9) / 15);
    return i < ev ? 0.62 : 0.55;
  }

  /** advance by `dt` real seconds and pose both bots; returns true when the clip is over */
  render(dt: number): boolean {
    const c = this.clip;
    if (!c || !this.playing) return true;
    const i0 = Math.floor(this.pos);
    this.pos += dt * 60 * this.speedAt(i0, c.eventAt);
    if (this.pos >= c.n - 1.001) {
      this.pos = c.n - 1.001;
      this.apply(c);
      return true;
    }
    this.apply(c);
    return false;
  }

  /** seconds of real time the clip takes to play */
  duration(c: ReplayClip): number {
    let t = 0;
    for (let i = 0; i < c.n - 1; i++) t += 1 / (60 * this.speedAt(i, c.eventAt));
    return t;
  }

  private apply(c: ReplayClip): void {
    const i = Math.floor(this.pos);
    const t = this.pos - i;
    const j = Math.min(c.n - 1, i + 1);
    const d = c.detach;
    for (let k = 0; k < 2; k++) {
      let mask = 0;
      if (d && d.fighter === k && i < c.eventAt) mask = Animator.jointMask(d.slot, d.side);
      this.f[k].anim.poseFrames(c.frames, i * 2 * F + k * F, c.frames, j * 2 * F + k * F, t, mask);
    }
    if (d) {
      const before = i < c.eventAt;
      if (before && !this.attachedOnBody) {
        // the part is still on the body: back to its place, the holder (debris) hidden
        d.parent.add(d.root);
        d.root.position.copy(d.pos);
        d.root.quaternion.copy(d.quat);
        d.root.scale.copy(d.scale);
        d.holder.visible = false;
        this.attachedOnBody = true;
      } else if (!before) {
        if (this.attachedOnBody) {
          d.holder.add(d.root);
          d.root.position.copy(d.hpos);
          d.root.quaternion.copy(d.hquat);
          d.root.scale.copy(d.hscale);
          d.holder.visible = true;
          this.attachedOnBody = false;
        }
        const k = Math.min(d.tail.length / 7 - 1, i - c.eventAt);
        if (k >= 0) {
          const o = k * 7;
          d.holder.position.set(d.tail[o], d.tail[o + 1], d.tail[o + 2]);
          d.holder.quaternion.set(d.tail[o + 3], d.tail[o + 4], d.tail[o + 5], d.tail[o + 6]);
          d.holder.updateMatrixWorld(true);
        }
      }
      d.root.updateMatrixWorld(true);
    }
  }

  /** end playback and hand the live state back to the sim */
  stop(): void {
    const c = this.clip;
    this.playing = false;
    this.clip = null;
    const d = c?.detach;
    if (d) {
      if (this.attachedOnBody) {
        d.holder.add(d.root);
        this.attachedOnBody = false;
      }
      if (this.savedRootLocal) {
        d.root.position.copy(this.savedRootLocal.p);
        d.root.quaternion.copy(this.savedRootLocal.q);
        d.root.scale.copy(this.savedRootLocal.s);
      }
      if (this.savedHolder) {
        d.holder.position.copy(this.savedHolder.p);
        d.holder.quaternion.copy(this.savedHolder.q);
        d.holder.visible = this.savedHolder.vis;
      }
      const joints = this.f[d.fighter].bot.joints;
      const list = [joints.pelvis, joints.spine, joints.chest, joints.neck, joints.head, joints.upperArm.L, joints.upperArm.R, joints.forearm.L, joints.forearm.R, joints.hand.L, joints.hand.R, joints.thigh.L, joints.thigh.R, joints.shin.L, joints.shin.R, joints.foot.L, joints.foot.R];
      for (const s of this.saved) list[s.idx].quaternion.copy(s.q);
      d.holder.updateMatrixWorld(true);
    }
    this.saved.length = 0;
    // the sim step state is the truth again
    for (const f of this.f) f.anim.applySim();
  }
}

const played = new WeakSet<ReplayClip>();
