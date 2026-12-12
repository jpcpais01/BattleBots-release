import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Vector3 } from 'three';

/**
 * Frayed cables dangling from a torn-off limb: a tiny verlet rope solver (CPU, a handful of points) drawn as crossed ribbons into ONE
 * dynamic mesh (one draw call for every stump in the fight). The free end glows and spits sparks now and then.
 */
interface Cable {
  anchor: () => Vector3;
  pts: Vector3[];
  prev: Vector3[];
  seg: number;
  col: [number, number, number];
  tip: [number, number, number];
  age: number;
  life: number;
  phase: number;
}

const SEGS = 7;
const MAX = 10;
const _a = new Vector3(), _d = new Vector3(), _u = new Vector3(), _w = new Vector3();

export class CableFx {
  readonly mesh: Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private geo: BufferGeometry;
  private cables: Cable[] = [];
  private t = 0;

  constructor() {
    const vcount = MAX * SEGS * 8;
    this.pos = new Float32Array(vcount * 3);
    this.col = new Float32Array(vcount * 3);
    const idx: number[] = [];
    for (let c = 0; c < MAX * SEGS * 2; c++) {
      const b = c * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new BufferGeometry();
    const pa = new BufferAttribute(this.pos, 3);
    pa.setUsage(35048); // DynamicDrawUsage
    const ca = new BufferAttribute(this.col, 3);
    ca.setUsage(35048);
    g.setAttribute('position', pa);
    g.setAttribute('color', ca);
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
    this.mesh.name = 'cables';
  }

  /** hang `n` cables from a moving anchor (world position getter) for `life` seconds */
  add(anchor: () => Vector3, n = 3, life = 14, hang = 0.28, tipColor: [number, number, number] = [2.6, 1.2, 0.3]): void {
    const a = anchor();
    for (let i = 0; i < n; i++) {
      if (this.cables.length >= MAX) this.cables.shift();
      const len = hang * (0.65 + 0.5 * Math.random());
      const pts: Vector3[] = [];
      const prev: Vector3[] = [];
      const ang = Math.random() * Math.PI * 2;
      for (let k = 0; k <= SEGS; k++) {
        const p = new Vector3(a.x + Math.cos(ang) * 0.03 * k, a.y - (len / SEGS) * k * 0.4, a.z + Math.sin(ang) * 0.03 * k);
        pts.push(p);
        prev.push(p.clone());
      }
      const pick = Math.random();
      this.cables.push({
        anchor, pts, prev, seg: len / SEGS, age: 0, life, phase: Math.random() * 6.28,
        col: pick < 0.4 ? [0.5, 0.05, 0.04] : pick < 0.75 ? [0.04, 0.1, 0.45] : [0.05, 0.05, 0.055],
        tip: tipColor,
      });
    }
  }

  clear(): void {
    this.cables.length = 0;
    this.mesh.visible = false;
    this.geo.setDrawRange(0, 0);
  }

  /** advance; `spark` is called with the tip position when a frayed end arcs */
  update(dt: number, spark?: (p: Vector3) => void): void {
    if (this.cables.length === 0) return;
    this.t += dt;
    dt = Math.min(dt, 0.033);
    let vi = 0;
    for (let ci = this.cables.length - 1; ci >= 0; ci--) {
      const c = this.cables[ci];
      c.age += dt;
      if (c.age > c.life) {
        this.cables.splice(ci, 1);
        continue;
      }
      // verlet: gravity, damping, the root follows the anchor
      const g = -7.5 * dt * dt;
      c.pts[0].copy(c.anchor());
      for (let k = 1; k <= SEGS; k++) {
        const p = c.pts[k], q = c.prev[k];
        _d.copy(p).sub(q).multiplyScalar(0.975);
        q.copy(p);
        p.add(_d);
        p.y += g;
        // a little sway so they never hang dead still
        p.x += Math.sin(this.t * 2.1 + c.phase + k) * 0.0006;
      }
      for (let it = 0; it < 3; it++) {
        for (let k = 1; k <= SEGS; k++) {
          const a = c.pts[k - 1], b = c.pts[k];
          _d.copy(b).sub(a);
          const l = _d.length() || 1e-4;
          const diff = (l - c.seg) / l;
          if (k === 1) b.addScaledVector(_d, -diff);
          else {
            a.addScaledVector(_d, diff * 0.5);
            b.addScaledVector(_d, -diff * 0.5);
          }
        }
        c.pts[0].copy(c.anchor());
      }
      // tip arc
      const fade = Math.min(1, (c.life - c.age) / 2);
      const arc = spark && Math.sin(this.t * 17 + c.phase * 5) > 0.96 && Math.random() < 0.6;
      if (arc) spark!(c.pts[SEGS]);
      const hot = (0.35 + 0.65 * Math.max(0, Math.sin(this.t * 9 + c.phase))) * fade;
      // ribbons
      const w = 0.0085;
      for (let k = 0; k < SEGS; k++) {
        const a = c.pts[k], b = c.pts[k + 1];
        _d.copy(b).sub(a).normalize();
        _u.set(0, 0, 1).cross(_d);
        if (_u.lengthSq() < 1e-4) _u.set(1, 0, 0).cross(_d);
        _u.normalize().multiplyScalar(w);
        _w.copy(_d).cross(_u).normalize().multiplyScalar(w);
        const tipK = k >= SEGS - 1 ? hot : 0;
        const r = c.col[0] + c.tip[0] * tipK, gg = c.col[1] + c.tip[1] * tipK, bb = c.col[2] + c.tip[2] * tipK;
        for (const v of [_u, _w]) {
          _a.copy(a).sub(v);
          this.put(vi++, _a, r, gg, bb);
          _a.copy(a).add(v);
          this.put(vi++, _a, r, gg, bb);
          _a.copy(b).add(v);
          this.put(vi++, _a, r, gg, bb);
          _a.copy(b).sub(v);
          this.put(vi++, _a, r, gg, bb);
        }
      }
    }
    this.mesh.visible = vi > 0;
    this.geo.setDrawRange(0, (vi / 4) * 6);
    (this.geo.attributes.position as BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as BufferAttribute).needsUpdate = true;
  }

  private put(i: number, v: Vector3, r: number, g: number, b: number): void {
    this.pos[i * 3] = v.x;
    this.pos[i * 3 + 1] = v.y;
    this.pos[i * 3 + 2] = v.z;
    this.col[i * 3] = r;
    this.col[i * 3 + 1] = g;
    this.col[i * 3 + 2] = b;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
  }
}
