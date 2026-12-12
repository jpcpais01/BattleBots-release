import { hyp3 } from '../anim/curves';
import {
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  OneFactor,
  ShaderMaterial,
  type Camera,
} from 'three';

/**
 * Motion smear for the striking limb (DESIGN 6.2: motion must read at speed): ONE dynamic ribbon mesh holds every fist / foot trail
 * of the fight (one draw call, additive, camera-facing, fading along its length). Each trail is a short ring of recent
 * positions that the fight scene pushes once per render frame while a limb is striking; the head of the ribbon is the live
 * (interpolated) limb position so it never lags behind the model.
 */
const VERT = /* glsl */ `
attribute vec4 aCol;
attribute float aU;
varying vec4 vC;
varying float vU;
void main(){
  vC = aCol;
  vU = aU;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = /* glsl */ `
varying vec4 vC;
varying float vU;
void main(){
  float edge = 1.0 - vU * vU;
  float a = vC.a * pow(edge, 3.0);
  if (a < 0.004) discard;
  vec3 c = mix(vC.rgb, vec3(1.0), 0.55 * edge * edge * edge * edge * edge);
  gl_FragColor = vec4(c * a, a);
}`;

const NP = 14; // points per trail
const LIFE = 0.17; // seconds a point stays visible

export class MotionTrails {
  readonly mesh: Mesh;
  private geo = new BufferGeometry();
  private mat: ShaderMaterial;
  private n: number;
  private px: Float32Array;
  private age: Float32Array;
  private inten: Float32Array;
  private wid: Float32Array;
  private col: Float32Array; // per trail rgb
  private head: Int32Array;
  private count: Int32Array;
  private pos: Float32Array;
  private colA: Float32Array;
  private uA: Float32Array;
  private seq: Int32Array;

  constructor(trails = 8) {
    this.n = trails;
    this.px = new Float32Array(trails * NP * 3);
    this.age = new Float32Array(trails * NP).fill(99);
    this.inten = new Float32Array(trails * NP);
    this.wid = new Float32Array(trails * NP);
    this.col = new Float32Array(trails * 3);
    this.head = new Int32Array(trails);
    this.count = new Int32Array(trails);
    this.seq = new Int32Array(NP);
    const verts = trails * NP * 2;
    this.pos = new Float32Array(verts * 3);
    this.colA = new Float32Array(verts * 4);
    this.uA = new Float32Array(verts);
    for (let i = 0; i < verts; i++) this.uA[i] = i % 2 === 0 ? -1 : 1;
    const idx: number[] = [];
    for (let t = 0; t < trails; t++) {
      for (let k = 0; k < NP - 1; k++) {
        const a = (t * NP + k) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const pa = new BufferAttribute(this.pos, 3);
    pa.setUsage(DynamicDrawUsage);
    const ca = new BufferAttribute(this.colA, 4);
    ca.setUsage(DynamicDrawUsage);
    this.geo.setAttribute('position', pa);
    this.geo.setAttribute('aCol', ca);
    this.geo.setAttribute('aU', new BufferAttribute(this.uA, 1));
    this.geo.setIndex(idx);
    this.mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: DoubleSide,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneFactor,
      fog: false,
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 19;
    this.mesh.name = 'trails';
  }

  private dirty = true;

  /** record a limb position for trail `t` (once per render frame while striking) */
  push(t: number, x: number, y: number, z: number, intensity: number, width: number, r: number, g: number, b: number): void {
    this.dirty = true;
    const h = (this.head[t] + 1) % NP;
    this.head[t] = h;
    this.count[t] = Math.min(NP, this.count[t] + 1);
    const o = t * NP + h;
    this.px[o * 3] = x;
    this.px[o * 3 + 1] = y;
    this.px[o * 3 + 2] = z;
    this.age[o] = 0;
    this.inten[o] = intensity;
    this.wid[o] = width;
    this.col[t * 3] = r;
    this.col[t * 3 + 1] = g;
    this.col[t * 3 + 2] = b;
  }

  /** age the points and rebuild the ribbon facing `camera` */
  update(dt: number, camera: Camera): void {
    if (!this.dirty) return;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const pos = this.pos;
    const colA = this.colA;
    for (let t = 0; t < this.n; t++) {
      const cnt = this.count[t];
      const hd = this.head[t];
      // newest first
      let valid = 0;
      for (let k = 0; k < cnt; k++) {
        const o = t * NP + ((hd - k + NP) % NP);
        this.age[o] += k === 0 && this.age[o] === 0 ? 0 : dt;
        if (this.age[o] < LIFE) this.seq[valid++] = o;
        else break;
      }
      if (valid === 0) this.count[t] = 0;
      const base = t * NP;
      for (let k = 0; k < NP; k++) {
        const v = (base + k) * 2;
        if (valid === 0) {
          for (let j = 0; j < 6; j++) pos[v * 3 + j] = 0;
          for (let j = 0; j < 8; j++) colA[v * 4 + j] = 0;
          continue;
        }
        const si = k < valid ? k : valid - 1;
        const o = this.seq[si];
        const x = this.px[o * 3], y = this.px[o * 3 + 1], z = this.px[o * 3 + 2];
        // tangent from neighbours
        const oa = this.seq[Math.max(0, si - 1)];
        const ob = this.seq[Math.min(valid - 1, si + 1)];
        let tx = this.px[oa * 3] - this.px[ob * 3];
        let ty = this.px[oa * 3 + 1] - this.px[ob * 3 + 1];
        let tz = this.px[oa * 3 + 2] - this.px[ob * 3 + 2];
        const tl = hyp3(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;
        // side = tangent x (point -> camera)
        const vx = cx - x, vy = cy - y, vz = cz - z;
        let sx = ty * vz - tz * vy;
        let sy = tz * vx - tx * vz;
        let sz = tx * vy - ty * vx;
        const sl = hyp3(sx, sy, sz) || 1;
        const life = 1 - this.age[o] / LIFE;
        const w = this.wid[o] * (k < valid ? (0.35 + 0.65 * life) : 0);
        sx = (sx / sl) * w; sy = (sy / sl) * w; sz = (sz / sl) * w;
        pos[v * 3] = x - sx; pos[v * 3 + 1] = y - sy; pos[v * 3 + 2] = z - sz;
        pos[v * 3 + 3] = x + sx; pos[v * 3 + 4] = y + sy; pos[v * 3 + 5] = z + sz;
        const a = k < valid ? this.inten[o] * life * life : 0;
        const r = this.col[t * 3], g = this.col[t * 3 + 1], b = this.col[t * 3 + 2];
        for (let j = 0; j < 2; j++) {
          const c = (v + j) * 4;
          colA[c] = r; colA[c + 1] = g; colA[c + 2] = b; colA[c + 3] = a;
        }
      }
    }
    (this.geo.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aCol') as BufferAttribute).needsUpdate = true;
    // idle (nothing alive, buffers already zeroed) -> later frames cost nothing until push() is called again
    let live = false;
    for (let t = 0; t < this.n; t++) if (this.count[t] > 0) live = true;
    this.dirty = live;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
