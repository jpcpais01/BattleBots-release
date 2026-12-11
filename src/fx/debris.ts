import { Box3, Matrix4, type Mesh, type Object3D, Quaternion, Vector3 } from 'three';

/**
 * Detached-part rigid bodies (DESIGN 6/7.3): each piece is a capsule fitted to the part's own geometry (or a sphere
 * for heads and hands) with mass, scalar inertia, gravity, restitution and Coulomb friction against the floor and the
 * eight ring-wall planes. Impulse-based contact response at the capsule end points; bodies go to sleep when still.
 * Zero allocation per step (module scratch vectors).
 */
interface Piece {
  obj: Object3D;
  vel: Vector3;
  /** angular velocity (rad/s, world axes) */
  w: Vector3;
  /** centre of mass in the object's local frame */
  c: Vector3;
  /** capsule axis (local, unit) and half length of the segment between the end spheres */
  u: Vector3;
  h: number;
  r: number;
  invI: number;
  rest: boolean;
  still: number;
  /** world centre of mass */
  com: Vector3;
  age: number;
}

const GRAVITY = 9.8;
const _q = new Quaternion();
const _v = new Vector3();
const _p = new Vector3();
const _rc = new Vector3();
const _vc = new Vector3();
const _n = new Vector3();
const _t = new Vector3();
const _cr = new Vector3();
const _box = new Box3();
const _box2 = new Box3();
const _ext = new Vector3();
const _p4 = new Matrix4();
const _cen = new Vector3();
const WALLS: Array<[number, number]> = Array.from({ length: 8 }, (_, k) => [-Math.cos((k * Math.PI) / 4), -Math.sin((k * Math.PI) / 4)]);

export class DebrisField {
  private pieces: Piece[] = [];
  /** floor / ring wall limits */
  apothem = 4.9;
  /** called on a hard impact: world point, impact speed */
  onImpact: ((x: number, y: number, z: number, speed: number, piece: Object3D) => void) | null = null;

  constructor(public floorY = 0, public max = 24) {}

  /** `obj` pivot is its own origin (the joint it was detached from). */
  add(obj: Object3D, opts: { vel?: Vector3; spin?: Vector3; radius?: number; limb?: boolean } = {}): void {
    if (this.pieces.length >= this.max) this.pieces.shift();
    obj.updateMatrixWorld(true);
    const p: Piece = {
      obj,
      vel: opts.vel ? opts.vel.clone() : new Vector3(),
      w: opts.spin ? opts.spin.clone() : new Vector3(),
      c: new Vector3(),
      u: new Vector3(0, -1, 0),
      h: 0,
      r: opts.radius ?? 0.12,
      invI: 1,
      rest: false,
      still: 0,
      com: new Vector3(),
      age: 0,
    };
    this.fit(p, opts.limb ?? false);
    obj.localToWorld(p.com.copy(p.c));
    this.pieces.push(p);
  }

  /** fit a capsule to the part's meshes (in the part's local frame) */
  private fit(p: Piece, limb: boolean): void {
    const obj = p.obj;
    const inv = obj.matrixWorld.clone().invert();
    _box.makeEmpty();
    obj.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || (m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
      const g = m.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      _box2.copy(g.boundingBox!).applyMatrix4(_p4.multiplyMatrices(inv, m.matrixWorld));
      _box.union(_box2);
    });
    if (_box.isEmpty()) {
      p.c.set(0, limb ? -0.3 : 0.1, 0);
      p.h = limb ? 0.25 : 0;
      p.u.set(0, -1, 0);
    } else {
      _box.getSize(_ext);
      _box.getCenter(_cen);
      p.c.copy(_cen);
      const e = [_ext.x, _ext.y, _ext.z];
      let ax = 0;
      if (e[1] > e[ax]) ax = 1;
      if (e[2] > e[ax]) ax = 2;
      const o1 = e[(ax + 1) % 3];
      const o2 = e[(ax + 2) % 3];
      const r = Math.max(0.04, (o1 + o2) * 0.25 * 0.9);
      p.r = r;
      p.h = Math.max(0, e[ax] * 0.5 - r);
      if (p.h < r * 0.35) {
        p.h = 0;
        p.r = Math.max(r, e[ax] * 0.45);
      }
      p.u.set(0, 0, 0);
      p.u.setComponent(ax, 1);
    }
    const I = p.h * p.h / 3 + 0.4 * p.r * p.r;
    p.invI = 1 / Math.max(I, 1e-3);
  }

  get count(): number {
    return this.pieces.length;
  }

  /** objects owned by the field (stretcher scene collects the resting parts) */
  list(): Object3D[] {
    return this.pieces.map((p) => p.obj);
  }

  remove(obj: Object3D): void {
    const i = this.pieces.findIndex((p) => p.obj === obj);
    if (i >= 0) this.pieces.splice(i, 1);
  }

  clear(): void {
    this.pieces.length = 0;
  }

  update(dt: number): void {
    // two substeps for stable stacking against walls / floor
    const sub = 2;
    const h = dt / sub;
    for (const p of this.pieces) {
      if (p.rest) continue;
      p.age += dt;
      for (let s = 0; s < sub; s++) this.step(p, h);
      // write back: object origin = com - R * c
      const o = p.obj;
      _v.copy(p.c).applyQuaternion(o.quaternion);
      o.position.copy(p.com).sub(_v);
      // the object may be parented under a transformed group; debris parents are the scene root
    }
  }

  private step(p: Piece, dt: number): void {
    const o = p.obj;
    p.vel.y -= GRAVITY * dt;
    p.com.addScaledVector(p.vel, dt);
    const wl = p.w.length();
    if (wl > 1e-4) {
      _v.copy(p.w).multiplyScalar(1 / wl);
      _q.setFromAxisAngle(_v, wl * dt);
      o.quaternion.premultiply(_q).normalize();
    }
    p.w.multiplyScalar(Math.exp(-0.25 * dt));
    let touched = false;
    // end points of the capsule (h = 0: one sphere)
    const n = p.h > 0 ? 2 : 1;
    for (let e = 0; e < n; e++) {
      _p.copy(p.u).multiplyScalar(e === 0 ? p.h : -p.h).applyQuaternion(o.quaternion);
      _rc.copy(_p);
      _p.add(p.com);
      // floor
      let pen = this.floorY + p.r - _p.y;
      if (pen > 0) {
        _n.set(0, 1, 0);
        this.contact(p, pen, true);
        touched = true;
      }
      for (let k = 0; k < 8; k++) {
        const w = WALLS[k];
        // inward normal w; plane at distance apothem from the centre
        pen = _p.x * -w[0] + _p.z * -w[1] + p.r - this.apothem;
        if (pen > 0) {
          _n.set(w[0], 0, w[1]);
          this.contact(p, pen, false);
          touched = true;
        }
      }
    }
    if (touched) {
      p.w.multiplyScalar(Math.exp(-2.2 * dt));
      p.vel.x *= Math.exp(-0.6 * dt);
      p.vel.z *= Math.exp(-0.6 * dt);
    }
    if (p.vel.lengthSq() < 0.03 && p.w.lengthSq() < 0.12 && touched) {
      p.still += dt;
      if (p.still > 0.35) {
        p.rest = true;
        p.vel.set(0, 0, 0);
        p.w.set(0, 0, 0);
      }
    } else p.still = 0;
  }

  /** impulse response at contact point `_p` (offset `_rc` from the COM) with normal `_n` and penetration `pen` */
  private contact(p: Piece, pen: number, floor: boolean): void {
    // positional correction
    p.com.addScaledVector(_n, pen);
    _p.addScaledVector(_n, pen);
    // velocity at the contact
    _vc.crossVectors(p.w, _rc).add(p.vel);
    const vn = _vc.dot(_n);
    if (vn >= 0) return;
    _cr.crossVectors(_rc, _n);
    const denom = 1 + _cr.lengthSq() * p.invI;
    const e = -vn > 1.4 ? 0.34 : 0;
    const j = (-(1 + e) * vn) / denom;
    p.vel.addScaledVector(_n, j);
    _cr.crossVectors(_rc, _n).multiplyScalar(j * p.invI);
    p.w.add(_cr);
    // friction (Coulomb, clamped by the normal impulse)
    _t.copy(_vc).addScaledVector(_n, -vn);
    const vt = _t.length();
    if (vt > 1e-4) {
      _t.multiplyScalar(1 / vt);
      _cr.crossVectors(_rc, _t);
      const dt2 = 1 + _cr.lengthSq() * p.invI;
      const jt = Math.min(vt / dt2, j * (floor ? 0.7 : 0.35));
      p.vel.addScaledVector(_t, -jt);
      _cr.crossVectors(_rc, _t).multiplyScalar(-jt * p.invI);
      p.w.add(_cr);
    }
    if (-vn > 1.6) this.onImpact?.(_p.x, _p.y, _p.z, -vn, p.obj);
  }
}
