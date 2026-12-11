import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { scratch } from '../core/pools';

const damp = (cur: number, target: number, lambda: number, dt: number): number => MathUtils.lerp(cur, target, 1 - Math.exp(-lambda * dt));

/** Slow cinematic orbit around a target (arena preview / intro). */
export class OrbitRig {
  angle = 0.6;
  radius = 9;
  height = 2.4;
  /** rad/s */
  speed = 0.22;
  lookAt = new Vector3(0, 1.25, 0);
  /** gentle vertical bob (m) for life */
  bob = 0.18;
  private t = 0;

  constructor(public camera: PerspectiveCamera) {}

  update(dt: number): void {
    this.t += dt;
    this.angle += this.speed * dt;
    const c = this.camera;
    c.position.set(
      this.lookAt.x + Math.cos(this.angle) * this.radius,
      this.lookAt.y + this.height + Math.sin(this.t * 0.35) * this.bob,
      this.lookAt.z + Math.sin(this.angle) * this.radius,
    );
    c.lookAt(this.lookAt);
  }
}

/**
 * Garage turntable rig. The camera is static in yaw; drag changes `yaw` (apply to the turntable
 * group), vertical drag tilts the camera a little, wheel / pinch zoom the distance. All damped.
 */
export class TurntableRig {
  yaw = 0.5;
  yawTarget = 0.5;
  pitch = 0.1;
  pitchTarget = 0.1;
  distance = 6.2;
  distTarget = 6.2;
  minDist = 2.6;
  maxDist = 9.5;
  focus = new Vector3(0, 1.2, 0);
  focusTarget = new Vector3(0, 1.2, 0);
  /** idle auto-rotation speed in rad/s (paused while dragging) */
  autoSpin = 0.25;

  private el: HTMLElement | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private lastPinch = 0;
  private idle = 0;
  private dragging = false;

  constructor(public camera: PerspectiveCamera) {}

  attach(el: HTMLElement): void {
    this.detach();
    this.el = el;
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.style.touchAction = 'none';
  }

  detach(): void {
    const el = this.el;
    if (!el) return;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    el.removeEventListener('wheel', this.onWheel);
    this.el = null;
  }

  /** Smoothly refocus (garage slot zoom). */
  focusOn(x: number, y: number, z: number, dist: number): void {
    this.focusTarget.set(x, y, z);
    this.distTarget = MathUtils.clamp(dist, this.minDist * 0.6, this.maxDist);
  }

  private onDown = (e: PointerEvent): void => {
    this.el?.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.dragging = true;
    this.idle = 0;
    if (this.pointers.size === 2) this.lastPinch = this.pinchDist();
  };

  private onMove = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size === 1) {
      this.yawTarget += dx * 0.0085;
      this.pitchTarget = MathUtils.clamp(this.pitchTarget + dy * 0.003, -0.15, 0.55);
    } else if (this.pointers.size === 2) {
      const d = this.pinchDist();
      if (this.lastPinch > 0) this.distTarget = MathUtils.clamp(this.distTarget * (this.lastPinch / d), this.minDist, this.maxDist);
      this.lastPinch = d;
    }
  };

  private onUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) this.dragging = false;
    this.lastPinch = 0;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.distTarget = MathUtils.clamp(this.distTarget * Math.exp(e.deltaY * 0.0012), this.minDist, this.maxDist);
    this.idle = 0;
  };

  private pinchDist(): number {
    let a: { x: number; y: number } | undefined;
    let b: { x: number; y: number } | undefined;
    for (const p of this.pointers.values()) {
      if (!a) a = p;
      else if (!b) b = p;
    }
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  update(dt: number): void {
    this.idle += dt;
    if (!this.dragging && this.idle > 1.5) this.yawTarget += this.autoSpin * dt;
    this.yaw = damp(this.yaw, this.yawTarget, 10, dt);
    this.pitch = damp(this.pitch, this.pitchTarget, 8, dt);
    this.distance = damp(this.distance, this.distTarget, 8, dt);
    this.focus.x = damp(this.focus.x, this.focusTarget.x, 6, dt);
    this.focus.y = damp(this.focus.y, this.focusTarget.y, 6, dt);
    this.focus.z = damp(this.focus.z, this.focusTarget.z, 6, dt);
    const c = this.camera;
    const cp = Math.cos(this.pitch);
    c.position.set(this.focus.x, this.focus.y + Math.sin(this.pitch) * this.distance, this.focus.z + cp * this.distance);
    c.lookAt(this.focus);
  }
}

/**
 * Side-on fight camera: frames two fighters, with trauma-based shake (for M2 hit feedback).
 */
export class FightRig {
  /** 0..1, decays; shake amplitude ~ trauma^2 */
  trauma = 0;
  distance = 8;
  height = 2.0;
  /** world yaw of the viewing axis */
  yaw = 0;
  private center = new Vector3();
  private t = 0;

  constructor(public camera: PerspectiveCamera) {}

  addTrauma(a: number): void {
    this.trauma = Math.min(1, this.trauma + a);
  }

  /** a/b: fighter positions (world). */
  update(dt: number, a: Vector3, b: Vector3): void {
    this.t += dt;
    this.center.addVectors(a, b).multiplyScalar(0.5);
    const sep = a.distanceTo(b);
    const wantDist = MathUtils.clamp(6.2 + sep * 0.9, 7, 13);
    this.distance = damp(this.distance, wantDist, 3, dt);
    // view perpendicular to the line between fighters
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const baseYaw = Math.atan2(dx, dz) + Math.PI / 2 + this.yaw;
    const shake = this.trauma * this.trauma;
    const sx = (Math.sin(this.t * 53.1) + Math.sin(this.t * 31.7)) * 0.5 * shake * 0.35;
    const sy = (Math.sin(this.t * 47.3) + Math.sin(this.t * 29.3)) * 0.5 * shake * 0.25;
    const c = this.camera;
    const v = scratch.v3.next();
    v.set(Math.sin(baseYaw) * this.distance, this.height + 0.6, Math.cos(baseYaw) * this.distance).add(this.center);
    c.position.set(v.x + sx, v.y + sy, v.z);
    c.lookAt(this.center.x, this.center.y + 1.25, this.center.z);
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
  }
}
