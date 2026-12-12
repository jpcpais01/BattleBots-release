import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedMesh,
  Object3D,
  ShaderMaterial,
  Uniform,
  Vector3,
} from 'three';
import { Rng } from '../../core/rng';
import type { ArenaTheme } from './themes';
import type { ArenaUniforms } from './shaders';

export interface TierSpec {
  /** apothem (m) where people stand, tread height */
  a: number;
  y: number;
}

/** reaction a fight event can trigger in the stands */
export type CrowdCue = 'cheer' | 'gasp' | 'flash' | 'wave' | 'boo';

// ---- procedural people --------------------------------------------------------------------------------------------------
// aPart: 0 torso, 1 head, 2 hair / cap, 3 arm (aArm.x = side +1 right / -1 left, aArm.y = 0 shoulder .. 1 hand), 4 legs, 5 phone, 6 neck.

interface GB {
  pos: number[];
  nor: number[];
  part: number[];
  arm: number[];
  idx: number[];
}
interface Ring {
  y: number;
  rx: number;
  rz: number;
  x?: number;
  z?: number;
  t?: number;
}

/** a closed loft through rings (smooth ellipse normals); `side` is the arm side stored with every vertex (0 = not an arm) */
function loft(g: GB, rings: Ring[], sides: number, part: number, o: { side?: number; capTop?: boolean; capBot?: boolean; rot?: number } = {}): void {
  const base = g.pos.length / 3;
  const rot = o.rot ?? 0;
  for (let r = 0; r < rings.length; r++) {
    const R = rings[r];
    const prev = rings[Math.max(0, r - 1)], next = rings[Math.min(rings.length - 1, r + 1)];
    const dy = next.y - prev.y || 1e-3;
    const ny = ((prev.rx + prev.rz) - (next.rx + next.rz)) / 2 / Math.abs(dy);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + rot;
      const c = Math.cos(a), s = Math.sin(a);
      g.pos.push((R.x ?? 0) + c * R.rx, R.y, (R.z ?? 0) + s * R.rz);
      const nx = c / Math.max(R.rx, 1e-3), nz = s / Math.max(R.rz, 1e-3);
      const l = Math.hypot(nx, ny, nz) || 1;
      g.nor.push(nx / l, ny / l, nz / l);
      g.part.push(part);
      g.arm.push(o.side ?? 0, R.t ?? 0);
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let k = 0; k < sides; k++) {
      const a = base + r * sides + k, b = base + r * sides + ((k + 1) % sides);
      const c = a + sides, d = b + sides;
      g.idx.push(a, c, b, b, c, d);
    }
  }
  const cap = (r: number, up: boolean): void => {
    const R = rings[r];
    const ci = g.pos.length / 3;
    g.pos.push(R.x ?? 0, R.y, R.z ?? 0);
    g.nor.push(0, up ? 1 : -1, 0);
    g.part.push(part);
    g.arm.push(o.side ?? 0, R.t ?? 0);
    for (let k = 0; k < sides; k++) {
      const a = base + r * sides + k, b = base + r * sides + ((k + 1) % sides);
      if (up) g.idx.push(ci, b, a);
      else g.idx.push(ci, a, b);
    }
  };
  if (o.capTop) cap(rings.length - 1, true);
  if (o.capBot) cap(0, false);
}

/** ellipsoid (or its upper half) as stacked rings */
function ellipsoid(g: GB, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, sides: number, rows: number, part: number, upperOnly = false): void {
  const rings: Ring[] = [];
  const r0 = upperOnly ? rows : 0;
  for (let i = upperOnly ? 0 : 1; i <= rows; i++) {
    const v = upperOnly ? i / rows : (i / (rows + 1)) * 2 - 1; // upper half: 0..1, full: -1..1
    const e = upperOnly ? v : v;
    const yy = upperOnly ? Math.sin(e * Math.PI * 0.5) : Math.sin(e * Math.PI * 0.5);
    const rr = Math.cos(e * Math.PI * 0.5);
    rings.push({ y: cy + yy * ry, rx: Math.max(rx * rr, 0.004), rz: Math.max(rz * rr, 0.004), x: cx, z: cz });
  }
  void r0;
  loft(g, rings, sides, part, { capTop: true, capBot: !upperOnly });
}

export interface PersonLod {
  geo: BufferGeometry;
  tris: number;
}

function finish(g: GB): PersonLod {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(g.pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(g.nor, 3));
  geo.setAttribute('aPart', new Float32BufferAttribute(g.part, 1));
  geo.setAttribute('aArm', new Float32BufferAttribute(g.arm, 2));
  geo.setIndex(g.idx);
  return { geo, tris: g.idx.length / 3 };
}

/** near LOD: ~170 tris, shaped torso with shoulders, neck, head with hair, bendable arms, legs, phone */
export function personNear(): PersonLod {
  const g: GB = { pos: [], nor: [], part: [], arm: [], idx: [] };
  // torso: hips -> waist -> chest -> shoulders
  loft(g, [
    { y: 0.74, rx: 0.17, rz: 0.1 },
    { y: 0.98, rx: 0.15, rz: 0.095 },
    { y: 1.2, rx: 0.205, rz: 0.115 },
    { y: 1.36, rx: 0.23, rz: 0.105 },
    { y: 1.42, rx: 0.12, rz: 0.075 },
  ], 6, 0, { capBot: true });
  // legs
  for (const sx of [-1, 1]) loft(g, [{ y: 0.0, rx: 0.065, rz: 0.075, x: sx * 0.085 }, { y: 0.4, rx: 0.075, rz: 0.08, x: sx * 0.09 }, { y: 0.78, rx: 0.09, rz: 0.095, x: sx * 0.085 }], 5, 4, { capBot: true });
  // neck + head + hair
  loft(g, [{ y: 1.4, rx: 0.045, rz: 0.045 }, { y: 1.5, rx: 0.04, rz: 0.04 }], 5, 6);
  ellipsoid(g, 0, 1.62, 0.005, 0.088, 0.115, 0.1, 7, 3, 1);
  ellipsoid(g, 0, 1.655, -0.012, 0.098, 0.095, 0.108, 7, 2, 2, true);
  // arms (shoulder at y 1.36, elbow t = 0.5): 5-sided, 3 rings
  for (const side of [-1, 1]) {
    const x = side * 0.265;
    loft(g, [
      { y: 1.36, rx: 0.052, rz: 0.052, x, t: 0 },
      { y: 1.1, rx: 0.045, rz: 0.045, x: x + side * 0.01, t: 0.5 },
      { y: 0.84, rx: 0.036, rz: 0.038, x: x + side * 0.015, t: 0.92 },
      { y: 0.78, rx: 0.04, rz: 0.04, x: x + side * 0.015, t: 1 },
    ], 5, 3, { side, capTop: true, capBot: true });
  }
  // phone (rides the right hand)
  loft(g, [{ y: 0.74, rx: 0.026, rz: 0.006, x: 0.28, z: 0.04, t: 1.1 }, { y: 0.88, rx: 0.026, rz: 0.006, x: 0.28, z: 0.04, t: 1.1 }], 4, 5, { side: 1, capTop: true, capBot: true, rot: Math.PI / 4 });
  // cap: crown + flat brim (part 7, only drawn for "cap" people)
  ellipsoid(g, 0, 1.665, -0.008, 0.103, 0.075, 0.112, 6, 2, 7, true);
  loft(g, [{ y: 1.652, rx: 0.075, rz: 0.058, z: 0.135 }, { y: 1.658, rx: 0.07, rz: 0.05, z: 0.14 }], 6, 7, { capTop: true, capBot: true });
  // long hair / ponytail behind the head and shoulders (part 8, only drawn for "long hair" people)
  loft(g, [{ y: 1.7, rx: 0.095, rz: 0.06, z: -0.065 }, { y: 1.52, rx: 0.108, rz: 0.06, z: -0.095 }, { y: 1.3, rx: 0.1, rz: 0.04, z: -0.115 }, { y: 1.16, rx: 0.05, rz: 0.03, z: -0.12 }], 6, 8, { capTop: true, capBot: true });
  // hand-held sign: pole + board (part 9, aArm follows the right hand like the phone, board extends along the raised arm)
  loft(g, [{ y: 0.8, rx: 0.012, rz: 0.012, x: 0.285, z: 0.03, t: 1.1 }, { y: 0.1, rx: 0.012, rz: 0.012, x: 0.285, z: 0.03, t: 1.1 }], 4, 9, { side: 1, capTop: true, capBot: true, rot: Math.PI / 4 });
  loft(g, [{ y: -0.12, rx: 0.3, rz: 0.008, x: 0.285, z: 0.03, t: 1.1 }, { y: 0.34, rx: 0.3, rz: 0.008, x: 0.285, z: 0.03, t: 1.1 }], 4, 9, { side: 1, capTop: true, capBot: true, rot: Math.PI / 4 });
  return finish(g);
}

/** far LOD: ~50 tris */
export function personFar(): PersonLod {
  const g: GB = { pos: [], nor: [], part: [], arm: [], idx: [] };
  loft(g, [{ y: 0.72, rx: 0.16, rz: 0.1 }, { y: 1.2, rx: 0.2, rz: 0.115 }, { y: 1.4, rx: 0.2, rz: 0.1 }], 4, 0, { capTop: true, capBot: true, rot: Math.PI / 4 });
  loft(g, [{ y: 0.0, rx: 0.16, rz: 0.08 }, { y: 0.76, rx: 0.17, rz: 0.09 }], 4, 4, { capBot: true, rot: Math.PI / 4 });
  ellipsoid(g, 0, 1.58, 0, 0.09, 0.11, 0.1, 5, 1, 1);
  for (const side of [-1, 1]) {
    const x = side * 0.27;
    loft(g, [{ y: 1.36, rx: 0.05, rz: 0.05, x, t: 0 }, { y: 1.08, rx: 0.042, rz: 0.042, x, t: 0.5 }, { y: 0.8, rx: 0.04, rz: 0.04, x, t: 1 }], 4, 3, { side, capTop: true, capBot: true, rot: Math.PI / 4 });
  }
  loft(g, [{ y: 0.78, rx: 0.026, rz: 0.006, x: 0.29, z: 0.04, t: 1.1 }, { y: 0.9, rx: 0.026, rz: 0.006, x: 0.29, z: 0.04, t: 1.1 }], 4, 5, { side: 1, capTop: true, capBot: true, rot: Math.PI / 4 });
  return finish(g);
}

export interface Crowd {
  /** near (full people) and far (cheap people) instanced meshes: 2 draw calls */
  meshes: InstancedMesh[];
  material: ShaderMaterial;
  count: number;
  triangles: number;
  /** excitement 0..1.3: more arms up, more hopping */
  setCheer(v: number): void;
  /** one-shot reactions (all clocks are the arena time uniform) */
  cue(kind: CrowdCue, strength?: number): void;
  /** per-frame decay of the event driven uniforms */
  update(dt: number): void;
  /** effect level from the governor: 0 full .. 2 reduced (fewer instances drawn) */
  setFx(level: number): void;
  dispose(): void;
}

/** Octagon perimeter point at apothem `a`: edge e in 0..7, s in [-1,1] along the edge. */
function perimeterPoint(a: number, e: number, s: number, out: Vector3): Vector3 {
  const th = e * (Math.PI / 4);
  const half = a * Math.tan(Math.PI / 8);
  const nx = Math.cos(th), nz = Math.sin(th);
  const tx = -nz, tz = nx;
  return out.set(nx * a + tx * s * half, 0, nz * a + tz * s * half);
}

const VERT = /* glsl */ `
attribute vec4 aSeed; attribute vec4 aLook; attribute float aPart; attribute vec2 aArm;
uniform float uTime; uniform float uCheer; uniform float uGasp; uniform float uWaveT; uniform float uFlashT; uniform float uFlashK;
varying vec3 vN; varying vec4 vS; varying vec4 vL; varying float vPart; varying vec3 vW; varying float vDist; varying float vHeight; varying float vFlash; varying float vPhone; varying vec3 vP0;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
void main(){
  vec3 p = position;
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float ang = atan(ip.z, ip.x);
  float t = uTime;
  float cheer = clamp(uCheer, 0.0, 1.3);
  // behaviour window (~6 s): idle / clap / phone / arms up, eased in and out so poses never snap
  float u = fract(t * 0.16 + aSeed.z * 5.0);
  float env = smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u);
  float sel = fract(aSeed.y * 7.31 + floor(t * 0.16 + aSeed.z * 5.0) * 0.618);
  float pUp = smoothstep(0.3, 1.0, cheer) * 0.78;
  float pPhone = 0.16 + 0.1 * cheer;
  float pClap = 0.22 + 0.3 * cheer;
  float bUp = step(sel, pUp);
  float bPhone = (1.0 - bUp) * step(sel, pUp + pPhone);
  float bClap = (1.0 - bUp) * (1.0 - bPhone) * step(sel, pUp + pPhone + pClap);
  bUp *= env; bPhone *= env; bClap *= env;
  // travelling wave round the bowl (event driven) + the slow ambient swell
  float wphase = ang * 2.0 - (t - uWaveT) * 4.5;
  float waveOn = smoothstep(7.0, 0.0, t - uWaveT) * smoothstep(0.0, 0.4, t - uWaveT);
  float wave = pow(0.5 + 0.5 * sin(wphase), 5.0) * waveOn;
  float swell = pow(0.5 + 0.5 * sin(ang * 3.0 - t * 1.1 + ip.y * 0.7), 12.0) * 0.5;
  bUp = max(bUp, max(wave, swell * (0.4 + cheer)));
  float bob = 0.5 + 0.5 * sin(t * (2.0 + aSeed.x * 2.6) + aSeed.x * 60.0);
  float hop = bob * (0.015 + 0.09 * cheer * (0.4 + 0.6 * bUp)) + wave * 0.12;
  float gasp = clamp(uGasp, 0.0, 1.0);

  // ---- arm pose (angZ = swing out, angX = swing forward, elbow = forearm flex)
  float side = aArm.x;
  float sway = sin(t * 1.3 + aSeed.x * 40.0 + side) * 0.05;
  float angZ = side * 0.07 + sway;
  float angX = 0.04;
  float elbow = 0.18;
  // pointing: the right arm straight out towards the ring (a few people, more when it is loud)
  float bPoint = step(0.93, fract(aSeed.x * 11.7 + floor(t * 0.16 + aSeed.y * 5.0) * 0.37)) * env * step(0.2, cheer) * (1.0 - bUp);
  // clap
  float clapP = 0.5 + 0.5 * sin(t * 8.5 + aSeed.x * 9.0);
  angZ = mix(angZ, -side * (0.5 + 0.3 * clapP), bClap);
  angX = mix(angX, 1.15, bClap);
  elbow = mix(elbow, 1.25, bClap);
  // phone: the right arm holds it up, the left hangs
  float holder = step(0.38, aSeed.w);
  float ph = bPhone * holder;
  if (side > 0.0) {
    angZ = mix(angZ, -0.28, ph);
    angX = mix(angX, 1.5, ph);
    elbow = mix(elbow, 1.2, ph);
  }
  if (side > 0.0) {
    angZ = mix(angZ, -0.05, bPoint);
    angX = mix(angX, 1.48, bPoint);
    elbow = mix(elbow, 0.06, bPoint);
  }
  // arms up, waving
  float wv = sin(t * (5.0 + aSeed.x * 3.0) + aSeed.z * 30.0 + side * 1.6);
  float up = bUp * (0.55 + 0.45 * step(0.4, aSeed.w));
  angZ = mix(angZ, side * (2.55 + 0.35 * wv), up);
  angX = mix(angX, 0.15, up);
  elbow = mix(elbow, 0.3 + 0.35 * wv * wv, up);
  // gasp: hands to the head
  angZ = mix(angZ, -side * 0.7, gasp);
  angX = mix(angX, 1.5, gasp);
  elbow = mix(elbow, 2.1, gasp);

  float propHand = (aPart > 4.5 && aPart < 5.5) || aPart > 8.5 ? 1.0 : 0.0;
  if (aPart > 2.5 && aPart < 3.5 || propHand > 0.5) {
    vec3 S = vec3(side * 0.26, 1.36, 0.0);
    vec3 d = p - S;
    float fa = smoothstep(0.44, 0.58, aArm.y);
    if (propHand > 0.5) fa = 1.0;
    // elbow flex about the elbow point
    vec3 E = vec3(0.0, -0.26, 0.0);
    vec3 q = d - E;
    q.yz = rot(-elbow * fa) * q.yz;
    d = mix(d, q + E, fa);
    d.yz = rot(-angX) * d.yz;
    d.xy = rot(angZ) * d.xy;
    p = S + d;
  }
  // head nods with the cheering and snaps back on a gasp
  if ((aPart > 0.5 && aPart < 2.5) || (aPart > 5.5 && aPart < 8.5)) {
    vec3 N0 = vec3(0.0, 1.42, 0.0);
    vec3 d = p - N0;
    d.yz = rot(gasp * 0.35 + 0.05 * sin(t * 3.0 + aSeed.x * 20.0) * (0.3 + cheer)) * d.yz;
    p = N0 + d;
  }
  // lean back on a gasp, jump with the crowd
  if (aPart < 4.5 || (aPart > 5.5 && aPart < 8.5)) {
    p.yz = rot(-gasp * 0.12) * p.yz;
  }
  // sitters (a share of the upper rows): hunched down until the crowd is on its feet
  float sitK = step(0.84, fract(aSeed.y * 3.7 + aSeed.z * 1.3)) * (1.0 - smoothstep(0.3, 0.85, cheer + 0.5 * wave + 0.4 * gasp));
  p.y *= 1.0 - 0.26 * sitK;
  p.y += hop * smoothstep(0.0, 0.9, position.y + 0.1);
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vS = aSeed; vL = aLook; vPart = aPart; vHeight = position.y; vP0 = position;
  // phones: visible only for holders that raise them; camera flashes on events and now and then at random
  float show = ph;
  float flashEvt = exp(-max(t - uFlashT - aSeed.x * 0.45, 0.0) * 6.0) * step(0.0, t - uFlashT - aSeed.x * 0.45) * uFlashK;
  float rnd = step(0.992, fract(sin(floor(t * 3.0) * 12.9898 + aSeed.y * 78.2) * 43758.5453)) * (0.35 + cheer);
  vFlash = max(flashEvt, rnd) * show;
  vPhone = show;
  if (aPart > 4.5 && aPart < 5.5) {
    // hide the phone when it is not being held up
    if (show < 0.5) { wp.xyz = vec3(0.0, -500.0, 0.0); }
  }
  // per-person accessories: caps (~22%), long hair (~28%), signs (~11% of the people who raise their arms)
  float capF = step(0.78, fract(aLook.y * 13.7 + aLook.x * 3.1));
  float longF = step(0.72, fract(aLook.w * 9.3 + aLook.x * 5.7)) * (1.0 - capF);
  float signF = step(0.89, fract(aLook.z * 3.7 + aLook.w * 5.1)) * step(0.5, aSeed.w) * step(0.35, up);
  if (aPart > 6.5 && aPart < 7.5 && capF < 0.5) wp.xyz = vec3(0.0, -500.0, 0.0);
  if (aPart > 7.5 && aPart < 8.5 && longF < 0.5) wp.xyz = vec3(0.0, -500.0, 0.0);
  if (aPart > 8.5 && signF < 0.5) wp.xyz = vec3(0.0, -500.0, 0.0);
  vec4 mv = viewMatrix * wp;
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform float uTime; uniform vec3 uTint; uniform vec3 uKey; uniform vec3 uRim; uniform vec3 uFog; uniform float uFogD; uniform vec3 uPhone; uniform vec3 uTeam; uniform vec3 uTeam2; uniform float uCheer;
varying vec3 vN; varying vec4 vS; varying vec4 vL; varying float vPart; varying vec3 vW; varying float vDist; varying float vHeight; varying float vFlash; varying float vPhone; varying vec3 vP0;
vec3 skin(float k){
  if (k < 0.16) return vec3(0.52, 0.33, 0.24);
  if (k < 0.32) return vec3(0.38, 0.22, 0.15);
  if (k < 0.5) return vec3(0.22, 0.12, 0.08);
  if (k < 0.68) return vec3(0.6, 0.42, 0.32);
  if (k < 0.84) return vec3(0.72, 0.52, 0.42);
  return vec3(0.1, 0.06, 0.045);
}
vec3 hair(float k){
  if (k < 0.2) return vec3(0.02, 0.018, 0.018);
  if (k < 0.4) return vec3(0.07, 0.04, 0.025);
  if (k < 0.55) return vec3(0.19, 0.11, 0.05);
  if (k < 0.66) return vec3(0.38, 0.26, 0.1);
  if (k < 0.76) return vec3(0.3, 0.3, 0.32);
  if (k < 0.86) return uTeam * 0.8;
  return uTeam2 * 0.7;
}
vec3 shirt(float k, float k2){
  if (k < 0.12) return vec3(0.7, 0.7, 0.72);
  if (k < 0.24) return vec3(0.03, 0.03, 0.04);
  if (k < 0.34) return uTeam * 0.8;
  if (k < 0.44) return uTeam2 * 0.8;
  if (k < 0.54) return vec3(0.5, 0.08, 0.06);
  if (k < 0.63) return vec3(0.04, 0.12, 0.38);
  if (k < 0.72) return vec3(0.05, 0.3, 0.14);
  if (k < 0.8) return vec3(0.55, 0.36, 0.07);
  if (k < 0.88) return vec3(0.12, 0.11, 0.2) * (0.6 + k2);
  return vec3(0.28, 0.27, 0.26);
}
void main(){
  vec3 N = normalize(vN);
  vec3 toC = normalize(vec3(-vW.x, 0.0, -vW.z));
  float front = max(dot(N, toC), 0.0);
  float rad = length(vW.xz);
  vec3 base;
  if (vPart < 0.5) { base = shirt(vL.z, vL.w); if (vL.x > 0.8 && vHeight > 1.12) base = mix(base, uTeam * 0.9, 0.9); }
  else if (vPart < 1.5) base = skin(vL.x);
  else if (vPart < 2.5) { base = vL.y > 0.93 ? uTeam * 0.9 : hair(vL.y); }
  else if (vPart > 8.5) {
    // sign: wooden pole, board with dashed 'lettering'
    if (vP0.y > 0.36) base = vec3(0.16, 0.1, 0.05);
    else {
      vec3 bc = vS.x < 0.33 ? vec3(0.9, 0.9, 0.86) : vS.x < 0.66 ? uTeam * 1.3 : vec3(0.95, 0.75, 0.1);
      float row = step(abs(fract(vP0.y * 9.0 + 0.2) - 0.5), 0.2);
      float dash = step(0.3, fract(floor((vP0.x + 0.3) * 14.0) * 0.618 + vS.y * 7.0));
      base = mix(bc, vec3(0.03), row * dash * 0.9);
    }
  }
  else if (vPart > 7.5) base = hair(vL.y * 0.6 + 0.05);
  else if (vPart > 6.5) base = vL.z < 0.5 ? uTeam * 0.9 : (vL.w < 0.5 ? vec3(0.04, 0.05, 0.08) : vec3(0.55, 0.12, 0.08));
  else if (vPart < 3.5) { base = vHeight < 0.95 ? skin(vL.x) : shirt(vL.z, vL.w) * (vL.y > 0.5 ? 1.0 : 0.85); }
  else if (vPart < 4.5) { float q = fract(vL.x * 7.3 + vL.y * 3.1); base = q < 0.45 ? vec3(0.03, 0.045, 0.1) : q < 0.75 ? vec3(0.03, 0.03, 0.035) : vec3(0.1, 0.085, 0.06); }
  else if (vPart < 5.5) base = vec3(0.02);
  else if (vPart < 6.5) base = skin(vL.x);
  // calmer, slightly desaturated clothes so the ring stays the brightest thing in the room
  base = mix(vec3(dot(base, vec3(0.3, 0.55, 0.15))), base, 0.95);
  // dark venue: the hall is nearly black, the people nearest the ring catch a little neutral spill from it, and the LED boards
  // rim their shoulders. Phones and camera flashes (below) are the bright points of the stands.
  float spill = exp(-max(rad - 8.8, 0.0) * 0.38);
  float hemi = 0.5 + 0.5 * N.y;
  vec3 col = base * (0.016 + 0.032 * hemi);
  col += base * uKey * front * spill * 0.16;
  col += uRim * pow(1.0 - abs(N.y), 2.0) * front * 0.07 * (0.3 + spill);
  col *= 0.5 + 0.5 * smoothstep(0.0, 1.5, vHeight + 0.3);
  col *= 0.8 + 0.4 * vS.w;
  if (vPart > 4.5 && vPart < 5.5) {
    float blink = 0.55 + 0.45 * step(0.4, fract(uTime * 0.37 + vS.y * 9.0));
    col = uPhone * (1.6 * blink + 7.0 * vFlash);
  }
  float fogF = 1.0 - exp(-pow(vDist * uFogD, 2.0));
  col = mix(col, uFog, clamp(fogF, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * Instanced crowd: stylised people (shaped torso, head with hair, bendable arms, legs, phones) standing on the bleacher rows.
 * Two LODs (full people near the ring, cheap ones further back) = two draw calls. Idle sway, clapping, phones, arms-up cheers,
 * travelling waves, gasps and camera-flash bursts all run in the vertex shader; JS only sets a few uniforms.
 */
export function createCrowd(theme: ArenaTheme, u: ArenaUniforms, tiers: TierSpec[], count: number, nearBudget: number, seed = 5): Crowd {
  const rng = new Rng(seed);
  const near = personNear();
  const far = personFar();

  const nRows = tiers.length;
  const placements: Array<{ x: number; y: number; z: number; yaw: number; sc: number; row: number }> = [];
  const v = new Vector3();
  // density: people every ~0.58 m along each row; thin out the rows when the budget is smaller
  const full = tiers.reduce((acc, t) => acc + 8 * Math.max(2, Math.floor((2 * t.a * Math.tan(Math.PI / 8) * 0.86 * 2) / 0.58)), 0);
  const keep = Math.min(1, count / full);
  tiers.forEach((t, ti) => {
    const half = t.a * Math.tan(Math.PI / 8);
    const per = Math.max(2, Math.floor((half * 2 * 0.86 * 2) / 0.58));
    // thin the farthest rows first; a thinned row keeps an even stride (a half-full block), not random holes
    const rowKeep = Math.min(1, keep * (1.45 - (ti / Math.max(1, nRows - 1)) * 0.9));
    const stride = Math.max(1, Math.round(1 / Math.max(0.12, rowKeep)));
    for (let e = 0; e < 8; e++) {
      for (let j = 0; j < per; j++) {
        if ((j + ti + e) % stride !== 0 && stride > 1) continue;
        const s = -0.86 + (1.72 * (j + 0.5)) / per;
        if (e === 4 && ti < 3 && Math.abs(s) < 0.46) continue; // tunnel gate at the foot of the west stands
        if (rng.next() > 0.94) continue;
        perimeterPoint(t.a + rng.range(-0.1, 0.1), e, s + rng.range(-0.012, 0.012), v);
        const yaw = Math.atan2(-v.x, -v.z) + rng.range(-0.22, 0.22);
        placements.push({ x: v.x, y: t.y, z: v.z, yaw, sc: rng.range(0.9, 1.1), row: ti });
      }
    }
  });
  while (placements.length > count) placements.splice(rng.int(0, placements.length), 1);

  // the nearest rows (lowest index) get the detailed model, up to the budget
  const nearList = placements.filter((p) => p.row < 4).slice(0, nearBudget);
  const nearSet = new Set(nearList);
  const farList = placements.filter((p) => !nearSet.has(p));

  const make = (list: typeof placements, lod: PersonLod): InstancedMesh => {
    const g = lod.geo.clone();
    const m = new InstancedMesh(g, undefined, Math.max(1, list.length));
    m.count = list.length;
    const seeds = new Float32Array(Math.max(1, list.length) * 4);
    const looks = new Float32Array(Math.max(1, list.length) * 4);
    const o = new Object3D();
    list.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.yaw, 0);
      o.scale.set(p.sc * rng.range(0.94, 1.06), p.sc * rng.range(0.92, 1.1), p.sc);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      for (let k = 0; k < 4; k++) {
        seeds[i * 4 + k] = rng.next();
        looks[i * 4 + k] = rng.next();
      }
    });
    g.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
    g.setAttribute('aLook', new InstancedBufferAttribute(looks, 4));
    m.instanceMatrix.needsUpdate = true;
    m.frustumCulled = false;
    return m;
  };
  const nearMesh = make(nearList, near);
  const farMesh = make(farList, far);
  const total = nearList.length + farList.length;

  const material = new ShaderMaterial({
    fog: false,
    uniforms: {
      uTime: u.uTime,
      uCheer: new Uniform(0.15),
      uGasp: new Uniform(0),
      uWaveT: new Uniform(-100),
      uFlashT: new Uniform(-100),
      uFlashK: new Uniform(1),
      uTint: new Uniform(new Color(theme.crowdTint)),
      uKey: new Uniform(new Color(0xe9eefb).lerp(new Color(theme.screenB), 0.15)),
      uRim: new Uniform(new Color(theme.led).lerp(new Color(0xffffff), 0.4)),
      uFog: new Uniform(new Color(theme.fog)),
      uFogD: new Uniform(theme.fogDensity),
      uPhone: new Uniform(new Color(0xcfe6ff)),
      uTeam: new Uniform(new Color(theme.led).lerp(new Color(0x9aa4b4), 0.5)),
      uTeam2: new Uniform(new Color(theme.led2).lerp(new Color(0x9aa4b4), 0.5)),
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  nearMesh.material = material;
  farMesh.material = material;

  let gasp = 0;
  const uni = material.uniforms;
  const fullNear = nearList.length, fullFar = farList.length;
  return {
    meshes: [nearMesh, farMesh],
    material,
    count: total,
    triangles: near.tris * nearList.length + far.tris * farList.length,
    setCheer(c: number): void {
      (uni.uCheer as Uniform<number>).value = c;
    },
    cue(kind: CrowdCue, strength = 1): void {
      const now = (u.uTime as Uniform<number>).value;
      if (kind === 'gasp') gasp = Math.min(1, gasp + 0.9 * strength);
      else if (kind === 'flash') {
        (uni.uFlashT as Uniform<number>).value = now;
        (uni.uFlashK as Uniform<number>).value = Math.min(1.4, 0.6 + strength);
      } else if (kind === 'wave') (uni.uWaveT as Uniform<number>).value = now;
      else if (kind === 'cheer') {
        (uni.uFlashT as Uniform<number>).value = now;
        (uni.uFlashK as Uniform<number>).value = 1;
      }
    },
    update(dt: number): void {
      gasp = Math.max(0, gasp - dt * 0.9);
      (uni.uGasp as Uniform<number>).value = gasp > 0.02 ? Math.min(1, gasp * 1.2) : 0;
    },
    setFx(level: number): void {
      // governor effect cut: draw fewer far people (instances are ordered, the tail is dropped)
      farMesh.count = level >= 2 ? Math.round(fullFar * 0.55) : level >= 1 ? Math.round(fullFar * 0.8) : fullFar;
      nearMesh.count = level >= 2 ? Math.round(fullNear * 0.75) : fullNear;
    },
    dispose(): void {
      near.geo.dispose();
      far.geo.dispose();
      nearMesh.geometry.dispose();
      farMesh.geometry.dispose();
      material.dispose();
      nearMesh.dispose();
      farMesh.dispose();
    },
  };
}
