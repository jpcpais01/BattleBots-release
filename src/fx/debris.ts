import { type Object3D, Quaternion, Vector3 } from 'three';

/** A detached body part tumbling to the floor and coming to rest (DESIGN §6: detachable parts, stretcher gag). */
interface Piece {
  obj: Object3D;
  vel: Vector3;
  /** angular velocity (rad/s, world axes) */
  spin: Vector3;
  /** half thickness: pivot height above the floor when lying */
  radius: number;
  /** long axis is local -Y (limbs); heads/fists roll instead */
  limb: boolean;
  bounces: number;
  rest: boolean;
}

const _q = new Quaternion();
const _qs = new Quaternion();
const _axis = new Vector3();
const _dir = new Vector3();
const _flat = new Vector3();
const GRAVITY = 9.8;

/**
 * Minimal rigid-ish debris integrator: gravity, floor bounce, spin damping and a final "lay flat" settle.
 * Zero allocations per step (module scratch objects). M2 can replace it with the full physics later.
 */
export class DebrisField {
  private pieces: Piece[] = [];

  constructor(public floorY = 0, public max = 24) {}

  /** `obj` pivot is its own origin (the joint it was detached from). */
  add(obj: Object3D, opts: { vel?: Vector3; spin?: Vector3; radius?: number; limb?: boolean } = {}): void {
    if (this.pieces.length >= this.max) this.pieces.shift();
    this.pieces.push({
      obj,
      vel: opts.vel ? opts.vel.clone() : new Vector3(),
      spin: opts.spin ? opts.spin.clone() : new Vector3(),
      radius: opts.radius ?? 0.14,
      limb: opts.limb ?? true,
      bounces: 0,
      rest: false,
    });
  }

  get count(): number {
    return this.pieces.length;
  }

  update(dt: number): void {
    for (const p of this.pieces) {
      if (p.rest) continue;
      const o = p.obj;
      p.vel.y -= GRAVITY * dt;
      o.position.addScaledVector(p.vel, dt);
      // integrate rotation: q' = q + 0.5 * w * q * dt
      const w = p.spin;
      const wl = w.length();
      if (wl > 1e-4) {
        _axis.copy(w).multiplyScalar(1 / wl);
        _qs.setFromAxisAngle(_axis, wl * dt);
        o.quaternion.premultiply(_qs);
      }
      const lowest = this.floorY + p.radius;
      if (o.position.y < lowest) {
        o.position.y = lowest;
        if (p.vel.y < -0.8 && p.bounces < 3) {
          p.vel.y *= -0.32;
          p.vel.x *= 0.7;
          p.vel.z *= 0.7;
          p.spin.multiplyScalar(0.6);
          p.bounces++;
        } else {
          p.vel.set(0, 0, 0);
          p.spin.multiplyScalar(0.0);
          p.rest = true;
          if (p.limb) {
            // lay the limb flat: rotate its long axis (local -Y) to the horizontal plane
            _dir.set(0, -1, 0).applyQuaternion(o.quaternion);
            _flat.set(_dir.x, 0, _dir.z);
            if (_flat.lengthSq() < 1e-4) _flat.set(1, 0, 0);
            _flat.normalize();
            _q.setFromUnitVectors(_dir, _flat);
            o.quaternion.premultiply(_q);
          }
        }
      }
    }
  }
}
