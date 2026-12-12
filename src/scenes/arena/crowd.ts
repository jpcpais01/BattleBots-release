import {
  BufferGeometry,
  DoubleSide,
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
import { washOf, type ArenaTheme } from './themes';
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

/**
 * near LOD (~550 tris incl. the optional cap / long hair / sign / hood, ~400 always visible): 8-sided shaped torso with sloping
 * shoulders (no hexagon section), a 4-ring head (chin / cheek / brow / crown) under a half-ellipsoid of hair, nose, bendable arms with a
 * rounded shoulder, forearm taper and a fist mass at the wrist, legs, phone. All normals are smooth ellipse normals.
 */
export function personNear(): PersonLod {
  const g: GB = { pos: [], nor: [], part: [], arm: [], idx: [] };
  // torso: hips -> waist -> chest -> shoulders -> a short neck base (replaces the old separate collar flare)
  loft(g, [
    { y: 0.74, rx: 0.17, rz: 0.1 },
    { y: 0.98, rx: 0.15, rz: 0.095 },
    { y: 1.2, rx: 0.205, rz: 0.115 },
    { y: 1.34, rx: 0.236, rz: 0.108 },
    { y: 1.385, rx: 0.165, rz: 0.092 },
    { y: 1.428, rx: 0.058, rz: 0.056 },
  ], 8, 0, { capBot: true });
  // legs
  for (const sx of [-1, 1]) loft(g, [{ y: 0.0, rx: 0.065, rz: 0.075, x: sx * 0.085 }, { y: 0.4, rx: 0.075, rz: 0.08, x: sx * 0.09 }, { y: 0.78, rx: 0.09, rz: 0.095, x: sx * 0.085 }], 5, 4, { capBot: true });
  // neck + head (chin, cheek, brow, crown: a rounded skull, narrow jaw) + hair
  loft(g, [{ y: 1.4, rx: 0.045, rz: 0.045 }, { y: 1.5, rx: 0.04, rz: 0.04 }], 5, 6);
  loft(g, [
    { y: 1.51, rx: 0.048, rz: 0.058, z: 0.026 },
    { y: 1.572, rx: 0.084, rz: 0.094, z: 0.01 },
    { y: 1.655, rx: 0.088, rz: 0.1, z: 0.004 },
    { y: 1.73, rx: 0.05, rz: 0.062, z: -0.004 },
  ], 8, 1, { capTop: true, capBot: true });
  ellipsoid(g, 0, 1.655, -0.012, 0.098, 0.095, 0.108, 8, 2, 2, true);
  // nose (skin, moves with the head)
  ellipsoid(g, 0, 1.603, 0.098, 0.016, 0.026, 0.022, 4, 1, 1);
  // arms (shoulder at y 1.36, elbow t = 0.5): rounded shoulder, upper arm, elbow, forearm taper, wrist, fist mass
  for (const side of [-1, 1]) {
    const x = side * 0.265;
    loft(g, [
      { y: 1.385, rx: 0.03, rz: 0.03, x, t: 0 },
      { y: 1.355, rx: 0.056, rz: 0.054, x, t: 0 },
      { y: 1.1, rx: 0.047, rz: 0.046, x: x + side * 0.01, t: 0.5 },
      { y: 0.88, rx: 0.036, rz: 0.038, x: x + side * 0.015, t: 0.92 },
      { y: 0.83, rx: 0.05, rz: 0.054, x: x + side * 0.015, t: 1 },
      { y: 0.775, rx: 0.032, rz: 0.036, x: x + side * 0.015, t: 1 },
    ], 5, 3, { side, capTop: true, capBot: true });
  }
  // phone (rides the right hand)
  loft(g, [{ y: 0.74, rx: 0.026, rz: 0.006, x: 0.28, z: 0.04, t: 1.1 }, { y: 0.88, rx: 0.026, rz: 0.006, x: 0.28, z: 0.04, t: 1.1 }], 4, 5, { side: 1, capTop: true, capBot: true, rot: Math.PI / 4 });
  // cap: crown + flat brim (part 7, only drawn for "cap" people)
  ellipsoid(g, 0, 1.665, -0.008, 0.103, 0.075, 0.112, 8, 2, 7, true);
  loft(g, [{ y: 1.652, rx: 0.075, rz: 0.058, z: 0.135 }, { y: 1.658, rx: 0.07, rz: 0.05, z: 0.14 }], 6, 7, { capTop: true });
  // long hair / ponytail behind the head and shoulders (part 8, only drawn for "long hair" people)
  loft(g, [{ y: 1.7, rx: 0.095, rz: 0.06, z: -0.065 }, { y: 1.52, rx: 0.108, rz: 0.06, z: -0.095 }, { y: 1.3, rx: 0.1, rz: 0.04, z: -0.115 }, { y: 1.16, rx: 0.05, rz: 0.03, z: -0.12 }], 6, 8, { capTop: true });
  // hand-held sign: pole + board (part 9, aArm follows the right hand like the phone, board extends along the raised arm)
  loft(g, [{ y: 0.8, rx: 0.012, rz: 0.012, x: 0.285, z: 0.03, t: 1.1 }, { y: 0.1, rx: 0.012, rz: 0.012, x: 0.285, z: 0.03, t: 1.1 }], 4, 9, { side: 1, rot: Math.PI / 4 });
  loft(g, [{ y: -0.12, rx: 0.3, rz: 0.008, x: 0.285, z: 0.03, t: 1.1 }, { y: 0.34, rx: 0.3, rz: 0.008, x: 0.285, z: 0.03, t: 1.1 }], 4, 9, { side: 1, capTop: true, capBot: true, rot: Math.PI / 4 });
  // hood bunched behind the neck and over the shoulders (part 10, only drawn for "hoodie" people)
  loft(g, [{ y: 1.3, rx: 0.19, rz: 0.075, z: -0.07 }, { y: 1.46, rx: 0.15, rz: 0.1, z: -0.085 }, { y: 1.56, rx: 0.075, rz: 0.06, z: -0.07 }], 6, 10, { capTop: true });
  return finish(g);
}

export interface Crowd {
  /** near (3D people) and far (shader impostor people) instanced meshes: 2 draw calls */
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

// ---- shared GLSL -----------------------------------------------------------------------------------------------------------------

/** behaviour state shared by the 3D people and the impostors (one pose per person, all driven by the arena clock + a few uniforms) */
const BEHAVE = /* glsl */ `
uniform float uTime; uniform float uCheer; uniform float uGasp; uniform float uWaveT; uniform float uFlashT; uniform float uFlashK;
float gUp, gClap, gPhoneB, gPoint, gWave, gHop, gGasp, gCheer, gSit, gClapP;
void behave(vec3 ip, vec4 aSeed){
  float t = uTime;
  float ang = atan(ip.z, ip.x);
  gCheer = clamp(uCheer, 0.0, 1.3);
  // behaviour window (~6 s): idle / clap / phone / arms up, eased in and out so poses never snap
  float u = fract(t * 0.16 + aSeed.z * 5.0);
  float env = smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u);
  float sel = fract(aSeed.y * 7.31 + floor(t * 0.16 + aSeed.z * 5.0) * 0.618);
  float pUp = smoothstep(0.3, 1.0, gCheer) * 0.78;
  float pPhone = 0.16 + 0.1 * gCheer;
  float pClap = 0.22 + 0.3 * gCheer;
  float bUp = step(sel, pUp);
  float bPhone = (1.0 - bUp) * step(sel, pUp + pPhone);
  float bClap = (1.0 - bUp) * (1.0 - bPhone) * step(sel, pUp + pPhone + pClap);
  bUp *= env; bPhone *= env; bClap *= env;
  // travelling wave round the bowl (event driven) + the slow ambient swell
  float wphase = ang * 2.0 - (t - uWaveT) * 4.5;
  float waveOn = smoothstep(7.0, 0.0, t - uWaveT) * smoothstep(0.0, 0.4, t - uWaveT);
  gWave = pow(0.5 + 0.5 * sin(wphase), 5.0) * waveOn;
  float swell = pow(0.5 + 0.5 * sin(ang * 3.0 - t * 1.1 + ip.y * 0.7), 12.0) * 0.5;
  bUp = max(bUp, max(gWave, swell * (0.4 + gCheer)));
  float bob = 0.5 + 0.5 * sin(t * (2.0 + aSeed.x * 2.6) + aSeed.x * 60.0);
  gHop = bob * (0.015 + 0.09 * gCheer * (0.4 + 0.6 * bUp)) + gWave * 0.12;
  gGasp = clamp(uGasp, 0.0, 1.0);
  gPoint = step(0.93, fract(aSeed.x * 11.7 + floor(t * 0.16 + aSeed.y * 5.0) * 0.37)) * env * step(0.2, gCheer) * (1.0 - bUp);
  gClapP = 0.5 + 0.5 * sin(t * 8.5 + aSeed.x * 9.0);
  gUp = bUp; gClap = bClap; gPhoneB = bPhone;
  // sitters (a share of the upper rows): hunched down until the crowd is on its feet
  gSit = step(0.84, fract(aSeed.y * 3.7 + aSeed.z * 1.3)) * (1.0 - smoothstep(0.3, 0.85, gCheer + 0.5 * gWave + 0.4 * gGasp));
}
float phoneFlash(vec4 aSeed, float show){
  float t = uTime;
  float evt = exp(-max(t - uFlashT - aSeed.x * 0.45, 0.0) * 6.0) * step(0.0, t - uFlashT - aSeed.x * 0.45) * uFlashK;
  float rnd = step(0.992, fract(sin(floor(t * 3.0) * 12.9898 + aSeed.y * 78.2) * 43758.5453)) * (0.35 + gCheer);
  return max(evt, rnd) * show;
}
`;

/** colours, lighting and the sweeping house lights shared by both fragment shaders */
const PALETTE = /* glsl */ `
uniform float uTime; uniform vec3 uRim; uniform vec3 uFog; uniform float uFogD; uniform vec3 uPhone; uniform vec3 uTeam; uniform vec3 uTeam2; uniform float uCheer; uniform float uWaveT;
vec3 hsv(float h, float s, float v){ vec3 k = clamp(abs(fract(h + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1.0), k, s); }
vec3 skin(float k){
  if (k < 0.16) return vec3(0.5, 0.33, 0.25);
  if (k < 0.32) return vec3(0.4, 0.25, 0.18);
  if (k < 0.5) return vec3(0.3, 0.18, 0.13);
  if (k < 0.68) return vec3(0.56, 0.4, 0.31);
  if (k < 0.84) return vec3(0.62, 0.46, 0.38);
  return vec3(0.2, 0.125, 0.095);
}
vec3 hair(float k){
  if (k < 0.2) return vec3(0.055, 0.05, 0.05);
  if (k < 0.4) return vec3(0.1, 0.062, 0.04);
  if (k < 0.55) return vec3(0.19, 0.11, 0.055);
  if (k < 0.66) return vec3(0.32, 0.23, 0.1);
  if (k < 0.76) return vec3(0.26, 0.26, 0.28);
  if (k < 0.86) return uTeam * 0.55;
  return uTeam2 * 0.5;
}
vec3 shirt(float k, float k2){
  if (k < 0.1) return vec3(0.34, 0.34, 0.35);
  if (k < 0.2) return vec3(0.05, 0.05, 0.062);
  if (k < 0.3) return uTeam * 0.55;
  if (k < 0.38) return uTeam2 * 0.55;
  if (k < 0.46) return vec3(0.07, 0.11, 0.2) * (0.8 + 0.5 * k2);
  // the rest: muted, narrow value range (the crowd is a texture behind the fight, not the subject)
  return hsv(fract(k * 7.7 + k2 * 3.1), 0.22 + 0.22 * fract(k2 * 5.3), 0.2 + 0.2 * fract(k2 * 9.1 + k));
}
/** printed detail on a shirt at local (x across, y up): hoops, a chest logo, a zip line; the rest stay plain */
vec3 shirtPattern(vec3 col, float x, float y, float k, float k2){
  float m = fract(k * 3.7 + k2 * 1.3);
  if (m < 0.16) col = mix(col, col * 0.4 + uTeam2 * 0.12, step(0.5, fract(y * 8.0)));
  else if (m < 0.3) { if (abs(x) < 0.075 && y > 1.02 && y < 1.2) col *= 0.6; }
  else if (m < 0.42) { col *= 1.0 - 0.6 * step(abs(x), 0.014); if (y > 1.26) col *= 1.35; }
  return col;
}
/** row-depth haze: the further rows sink into a theme-tinted atmosphere (lifted, desaturated), which also makes the first rows pop */
vec3 rowFog(vec3 col, vec3 w){
  float d = smoothstep(8.6, 19.0, length(w.xz));
  float l = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(col, vec3(l), 0.5 * d);
  return mix(col, uFog * 1.0 + uRim * 0.02, d * 0.55);
}
/** the rows right behind the fight are lit by the same key as the ring: pull them down and mute them so the fighters own the frame */
vec3 nearMute(vec3 col, vec3 w){
  float n = 1.0 - smoothstep(9.4, 14.0, length(w.xz));
  float l = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(col, vec3(l), 0.55 * n);
  return col * (1.0 - 0.62 * n);
}
/** pseudo depth-of-field: toward the top of the frame (rows far behind the focal plane) contrast and saturation sink into the fog colour */
vec3 dofFade(vec3 col, float ny){
  float k = smoothstep(-0.1, 0.85, ny);
  float l = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(col, vec3(l), 0.4 * k);
  col = mix(col, mix(uFog * 1.6, vec3(l), 0.5) + 0.01, 0.5 * k);
  return col;
}
vec3 pants(float k){ float q = fract(k * 7.3); return q < 0.45 ? vec3(0.03, 0.045, 0.1) : q < 0.75 ? vec3(0.03, 0.03, 0.035) : vec3(0.1, 0.085, 0.06); }
`;

/** lighting on a person, evaluated once per person in the vertex shader (needs uTime / uCheer from BEHAVE) */
const IRR = /* glsl */ `
uniform vec3 uKey; uniform vec3 uRim; uniform vec3 uTeam2;
/** three slow house lights that sweep the stands (white + the two theme colours): a person catches them as they pass */
vec3 sweepLight(vec3 w){
  float a = atan(w.z, w.x);
  vec3 s = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float a0 = uTime * (0.1 + 0.032 * fi) * (i == 1 ? -1.0 : 1.0) + fi * 2.1;
    float da = abs(mod(a - a0 + 3.14159, 6.28318) - 3.14159);
    float h0 = 1.6 + 1.1 * sin(uTime * 0.27 + fi * 1.9);
    float dh = (w.y - h0) / 2.3;
    float k = exp(-da * da * 11.0 - dh * dh);
    s += (i == 0 ? vec3(1.0, 0.98, 0.94) : i == 1 ? uRim : uTeam2) * k;
  }
  return s;
}
/** light on a person at world position w: the ring's spill (falls with distance), sweeps, then depth darkening */
vec3 crowdIrradiance(vec3 w){
  float rad = length(w.xz);
  float spill = exp(-max(rad - 8.8, 0.0) * 0.3);
  float rowDark = 1.0 - 0.36 * smoothstep(9.0, 18.0, rad);
  // venue fill: a faint theme-tinted ambient (house lights / reflected glow) so the bowl never sinks to black in wide shots; kept low
  // enough that the ring and the near rows still carry the focus
  vec3 fill = mix(uKey, uRim, 0.45) * 0.045 * (0.6 + 0.4 * smoothstep(9.0, 15.0, rad));
  return (uKey * spill * 0.16 + fill + sweepLight(w) * 0.62 * (0.45 + 0.55 * smoothstep(0.0, 1.2, uCheer + 0.4))) * rowDark;
}
`;

// ---- 3D people (near rows) ---------------------------------------------------------------------------------------------------------

const VERT = /* glsl */ `
attribute vec4 aSeed; attribute vec4 aLook; attribute float aPart; attribute vec2 aArm;
${BEHAVE}
${IRR}
varying vec3 vN; varying vec4 vS; varying vec4 vL; varying float vPart; varying vec3 vW; varying float vDist; varying float vHeight; varying float vFlash; varying vec3 vP0; varying vec3 vIrr; varying float vNy; varying vec2 vMood;
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
void main(){
  vec3 p = position;
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float t = uTime;
  behave(ip, aSeed);
  vIrr = crowdIrradiance(ip + vec3(0.0, 1.2, 0.0));
  float cheer = gCheer, gasp = gGasp;

  // ---- arm pose (angZ = swing out, angX = swing forward, elbow = forearm flex)
  float side = aArm.x;
  float sway = sin(t * 1.3 + aSeed.x * 40.0 + side) * 0.05;
  float angZ = side * 0.07 + sway;
  float angX = 0.04;
  float elbow = 0.18;
  angZ = mix(angZ, -side * (0.5 + 0.3 * gClapP), gClap);
  angX = mix(angX, 1.15, gClap);
  elbow = mix(elbow, 1.25, gClap);
  // phone: the right arm holds it up, the left hangs
  float holder = step(0.38, aSeed.w);
  float ph = gPhoneB * holder;
  if (side > 0.0) {
    angZ = mix(angZ, -0.28, ph);
    angX = mix(angX, 1.5, ph);
    elbow = mix(elbow, 1.2, ph);
    angZ = mix(angZ, -0.05, gPoint);
    angX = mix(angX, 1.48, gPoint);
    elbow = mix(elbow, 0.06, gPoint);
  }
  // arms up, waving
  float wv = sin(t * (5.0 + aSeed.x * 3.0) + aSeed.z * 30.0 + side * 1.6);
  float up = gUp * (0.55 + 0.45 * step(0.4, aSeed.w));
  // arm-raise variety: some raise one arm only, the reach ranges from a half-hearted fist at head height to a full stretch, bent or straight
  float oneArm = step(0.68, fract(aLook.y * 4.1 + aLook.w * 1.7));
  float upS = up * (1.0 - oneArm * step(0.0, side * (fract(aLook.x * 5.3) - 0.5)));
  float reach = 1.95 + 0.9 * fract(aLook.w * 3.3 + aLook.z);
  angZ = mix(angZ, side * (reach + 0.3 * wv), upS);
  angX = mix(angX, 0.15 + 0.5 * fract(aLook.x * 7.1), upS);
  elbow = mix(elbow, (0.3 + 0.9 * fract(aLook.z * 2.9)) * (0.4 + wv * wv), upS);
  // gasp: hands to the head
  angZ = mix(angZ, -side * 0.7, gasp);
  angX = mix(angX, 1.5, gasp);
  elbow = mix(elbow, 2.1, gasp);

  float propHand = (aPart > 4.5 && aPart < 5.5) || (aPart > 8.5 && aPart < 9.5) ? 1.0 : 0.0;
  if (aPart > 2.5 && aPart < 3.5 || propHand > 0.5) {
    vec3 S = vec3(side * 0.26, 1.36, 0.0);
    vec3 d = p - S;
    float fa = smoothstep(0.44, 0.58, aArm.y);
    if (propHand > 0.5) fa = 1.0;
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
  if (aPart < 4.5 || (aPart > 5.5 && aPart < 8.5)) p.yz = rot(-gasp * 0.12) * p.yz;
  // body variety per person: shoulder width, head size / shape, a lazy idle sway and its own bob rhythm
  float sw = 0.84 + 0.34 * fract(aLook.z * 5.3 + aLook.x * 1.9);
  float hs = 0.9 + 0.2 * fract(aLook.w * 7.1 + aLook.y * 2.3);
  float hlong = 0.94 + 0.14 * fract(aLook.x * 11.3 + aLook.z * 3.9);
  if (aPart < 0.5 || (aPart > 2.5 && aPart < 3.5) || (aPart > 4.5 && aPart < 5.5) || (aPart > 8.5 && aPart < 9.5)) p.x *= sw;
  else if (aPart > 9.5) p.x *= mix(1.0, sw, 0.8);
  if ((aPart > 0.5 && aPart < 2.5) || (aPart > 5.5 && aPart < 6.5) || (aPart > 6.5 && aPart < 8.5)) {
    vec3 N1 = vec3(0.0, 1.42, 0.0);
    vec3 dh = p - N1;
    dh.x *= hs; dh.z *= hs * (0.95 + 0.1 * fract(aLook.y * 3.1)); dh.y *= hs * hlong;
    p = N1 + dh;
  }
  p.x += sin(t * (0.5 + aSeed.y * 0.7) + aSeed.z * 31.0) * 0.018 * smoothstep(0.7, 1.7, position.y) * (1.0 - 0.6 * gUp);
  p.y *= 1.0 - 0.26 * gSit;
  p.y += gHop * (0.7 + 0.6 * fract(aSeed.w * 7.7)) * smoothstep(0.0, 0.9, position.y + 0.1);
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vS = aSeed; vL = aLook; vPart = aPart; vHeight = position.y; vP0 = position;
  // phones: visible only for holders that raise them; camera flashes on events and now and then at random
  vFlash = phoneFlash(aSeed, ph);
  if (aPart > 4.5 && aPart < 5.5 && ph < 0.5) wp.xyz = vec3(0.0, -500.0, 0.0);
  // per-person accessories: caps (~22%), long hair (~28%), signs (~11% of the people who raise their arms)
  float capF = step(0.78, fract(aLook.y * 13.7 + aLook.x * 3.1));
  float longF = step(0.72, fract(aLook.w * 9.3 + aLook.x * 5.7)) * (1.0 - capF);
  float signF = step(0.89, fract(aLook.z * 3.7 + aLook.w * 5.1)) * step(0.5, aSeed.w) * step(0.35, up);
  if (aPart > 6.5 && aPart < 7.5 && capF < 0.5) wp.xyz = vec3(0.0, -500.0, 0.0);
  if (aPart > 7.5 && aPart < 8.5 && longF < 0.5) wp.xyz = vec3(0.0, -500.0, 0.0);
  if (aPart > 8.5 && aPart < 9.5 && signF < 0.5) wp.xyz = vec3(0.0, -500.0, 0.0);
  float hoodF = step(0.8, fract(aLook.x * 7.9 + aLook.z * 2.3)) * (1.0 - capF);
  if (aPart > 9.5 && hoodF < 0.5) wp.xyz = vec3(0.0, -500.0, 0.0);
  vec4 mv = viewMatrix * wp;
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
  vNy = gl_Position.y / max(gl_Position.w, 1e-3);
  // face mood: how wide the mouth is open (cheering / waving crowd, a talking flutter on top) and the gasp
  float talk = 0.5 + 0.5 * sin(t * (7.0 + 4.0 * aSeed.x) + aSeed.z * 40.0);
  vMood = vec2(clamp(gUp * 0.9 + gCheer * 0.45 - 0.1, 0.0, 1.0) * (0.55 + 0.45 * talk), gasp);
}`;

const FRAG = /* glsl */ `
${PALETTE}
varying vec3 vN; varying vec4 vS; varying vec4 vL; varying float vPart; varying vec3 vW; varying float vDist; varying float vHeight; varying float vFlash; varying vec3 vP0; varying vec3 vIrr; varying float vNy; varying vec2 vMood;
/** hairline height at head-local x: rounded, widow's peak, ragged fringe or receding M (a few people are bald); the head's front is +z */
float hairlineY(float x, vec4 L){
  float ax = abs(x);
  float m = fract(L.x * 23.1 + L.w * 5.7);
  float q = ((min(ax / 0.09, 1.4))*(min(ax / 0.09, 1.4)));
  if (m < 0.34) return 1.69 - 0.03 * q;
  if (m < 0.58) return 1.678 + 0.014 * (1.0 - smoothstep(0.0, 0.035, ax)) - 0.024 * q;
  if (m < 0.8) return 1.666 + 0.006 * sin(x * 210.0 + L.z * 40.0) - 0.008 * smoothstep(0.05, 0.09, ax);
  return 1.695 + 0.012 * smoothstep(0.0, 0.04, ax) - 0.035 * q;
}
vec3 hairColA(vec4 L){ return L.y > 0.93 ? uTeam * 0.9 : hair(L.y); }
float soft(float d, float w){ return 1.0 - smoothstep(0.0, w, d); }
void main(){
  float fd = 1.0 - smoothstep(8.5, 20.0, vDist);   // face detail fades out with distance so the far rows stay calm
  float faceSpec = 0.0;
  vec3 N = normalize(vN);
  vec3 toC = normalize(vec3(-vW.x, 0.0, -vW.z));
  float front = max(dot(N, toC), 0.0);
  vec3 base;
  float styleK = fract(vL.y * 5.3 + vL.x * 2.7);
  vec3 shirtA = shirt(vL.z, vL.w);
  vec3 shirtB = shirt(fract(vL.w * 3.1 + 0.37), vL.x);
  if (vPart < 0.5) {
    base = shirtA;
    if (vL.x > 0.8 && vHeight > 1.12) base = mix(base, uTeam * 0.9, 0.9);
    if (styleK < 0.3) {
      // jacket / hoodie over a contrasting tee: open front panel, pocket band, darker side seams
      float panel = step(abs(vP0.x), 0.055 + 0.03 * smoothstep(1.0, 1.35, vP0.y)) * step(0.0, vP0.z);
      base = mix(base, shirtB, panel);
      base *= 1.0 - 0.45 * panel * step(abs(vP0.x), 0.012);
      base *= 1.0 - 0.3 * step(0.86, vP0.y) * step(vP0.y, 0.98) * (1.0 - panel) * step(0.0, vP0.z);
    } else if (styleK < 0.62) {
      base = shirtPattern(base, vP0.x, vP0.y, vL.y, vL.z);
      // contrast yoke across the shoulders
      base = mix(base, shirtB * 0.9, smoothstep(1.3, 1.34, vP0.y) * 0.8);
    } else base = shirtPattern(base, vP0.x, vP0.y, vL.y, vL.z);
    base *= 0.92 + 0.08 * sin(vP0.y * 11.0 + vP0.x * 7.0 + vS.y * 40.0);
    // belt / trousers at the hip, open collar, armpit shading
    if (vHeight < 0.86) base = mix(pants(vL.x + vL.y * 0.37), vec3(0.015), step(vHeight, 0.79));
    if (vHeight > 1.3 && abs(vP0.x) < 0.045 && vP0.z > 0.0 && styleK > 0.3) base = skin(vL.x);
    base *= 1.0 - 0.45 * smoothstep(0.13, 0.2, abs(vP0.x)) * smoothstep(0.98, 1.1, vP0.y) * smoothstep(1.32, 1.22, vP0.y);
  }
  else if (vPart < 1.5) {
    base = skin(vL.x);
    // per-person complexion (warm / cool, lighter / darker) + cheek warmth
    float cx = fract(vL.w * 13.7 + vL.z * 3.3);
    base *= vec3(0.9 + 0.2 * cx, 0.94 + 0.1 * fract(cx * 7.0), 0.92 + 0.14 * (1.0 - cx));
    base = mix(base, base * vec3(1.18, 0.9, 0.86), 0.45 * smoothstep(0.03, 0.08, abs(vP0.x)) * step(0.0, vP0.z) * smoothstep(1.6, 1.57, vP0.y));
    // ---- procedural face (head-local coords; front is +z). Soft shapes, all faded out with distance.
    float fx = vP0.x, fy = vP0.y, ax = abs(fx);
    float F = fd * smoothstep(0.03, 0.075, vP0.z);
    float open = vMood.x, gaspM = vMood.y;
    vec3 hc = vL.y > 0.93 ? vec3(0.07, 0.05, 0.04) : hair(vL.y);
    float bald = step(0.95, fract(vL.y * 3.3 + vL.z * 5.1));
    // hairline: hair colour above it, a soft forehead shadow just below
    float hl = mix(1.655, mix(hairlineY(fx, vL), 9.0, bald), fd);
    vec3 hb = hairColA(vL) * (0.85 + 0.3 * fract(vL.x * 17.0) + 0.12 * smoothstep(1.62, 1.78, fy));
    base *= 1.0 - 0.2 * fd * (1.0 - smoothstep(0.0, 0.014, hl - fy)) * step(fy, hl) * smoothstep(0.0, 0.02, vP0.z + 0.02);
    base = mix(base, hb, smoothstep(hl - 0.002, hl + 0.003, fy) * (1.0 - bald * fd));
    // ears + flushed cheeks that deepen when the person cheers
    base *= 1.0 - 0.16 * fd * smoothstep(0.076, 0.088, ax) * exp(-(((fy - 1.6) / 0.02)*((fy - 1.6) / 0.02)));
    base = mix(base, base * vec3(1.12, 0.88, 0.86), F * (0.2 + 0.5 * open) * exp(-((((ax - 0.052) / 0.026)*((ax - 0.052) / 0.026)) + (((fy - 1.592) / 0.02)*((fy - 1.592) / 0.02)))));
    // beard (full / goatee / moustache) on ~22%
    float beardF = step(0.78, fract(vL.z * 17.3 + vL.y * 3.9));
    float bst = fract(vL.x * 29.0 + vL.z * 7.0);
    float bfz = smoothstep(-0.03, 0.02, vP0.z) * fd;
    float bm = bst < 0.5 ? smoothstep(1.602, 1.584, fy) : bst < 0.78 ? smoothstep(0.03, 0.02, ax) * smoothstep(1.552, 1.536, fy) : 0.0;
    bm = max(bm, smoothstep(0.038, 0.028, ax) * smoothstep(1.564, 1.57, fy) * smoothstep(1.586, 1.578, fy));
    bm *= beardF * bfz * (0.8 + 0.2 * sin(fx * 420.0 + fy * 310.0));
    base = mix(base, hc * (0.9 + 0.35 * fract(vL.w * 5.1)), clamp(bm, 0.0, 1.0) * 0.72);
    // nose: shadow under the tip, shaded sides, nostrils
    vec2 nd = vec2(fx / 0.026, (fy - 1.589) / 0.0085);
    base *= 1.0 - F * (0.3 * exp(-dot(nd, nd)) + 0.1 * soft(abs(ax - 0.021), 0.006) * step(1.592, fy) * step(fy, 1.626));
    base *= 1.0 - 0.35 * F * soft(length(vec2(ax - 0.0085, fy - 1.588)), 0.004);
    // eyes: soft socket, white, iris, tiny specular, lid; blink now and then, wide on a gasp
    vec2 ec = vec2(ax - 0.037, fy - 1.627);
    float bl = step(0.965, fract(uTime * 0.21 + vS.x * 9.0));
    float eh = (0.0062 + 0.002 * gaspM + 0.0016 * open) * (1.0 - 0.9 * bl);
    float sock = exp(-dot(ec / vec2(0.026, 0.0145), ec / vec2(0.026, 0.0145)));
    base = mix(base, base * vec3(0.72, 0.58, 0.6), 0.55 * sock * F);
    float eW = smoothstep(1.0, 0.55, length(ec / vec2(0.0125, eh)));
    float gz = 0.0026 * sin(uTime * 0.6 + vS.z * 30.0);
    float iR = length((ec - vec2(gz - sign(fx) * 0.0012, 0.0)) / vec2(0.0058, min(0.0058, eh * 1.15)));
    vec3 irisC = vL.w < 0.12 ? vec3(0.08, 0.14, 0.2) : vL.w < 0.2 ? vec3(0.1, 0.15, 0.08) : vec3(0.06, 0.035, 0.025);
    base = mix(base, base * 0.35 + vec3(0.62, 0.6, 0.58) * 0.65 * (1.0 - 0.5 * bl), eW * 0.8 * F * (1.0 - bl));
    base = mix(base, irisC, smoothstep(1.0, 0.7, iR) * eW * F);
    base *= 1.0 - 0.28 * F * soft(abs(ec.y - eh * 1.05), 0.0035) * smoothstep(0.016, 0.01, abs(ec.x));
    faceSpec += F * (1.0 - bl) * eW * smoothstep(0.0034, 0.0008, length(ec - vec2(gz + 0.0022, 0.0022)));
    // brows (lift on a cheer, jump on a gasp), thicker on some
    float by = 1.649 + 0.0035 * smoothstep(0.015, 0.055, ax) - 0.0025 * smoothstep(0.045, 0.06, ax) + 0.003 * open + 0.005 * gaspM;
    float bth = 0.0028 + 0.0022 * fract(vL.x * 31.0);
    float brow = soft(abs(fy - by), bth) * smoothstep(0.026, 0.018, abs(ax - 0.037));
    base = mix(base, hc * 0.8, 0.6 * brow * F);
    // mouth: a lip line that smiles and opens (teeth) on cheers, a small round O on a gasp, lip colour
    float mw = 0.027 * (1.0 + 0.22 * open) * (1.0 - 0.38 * gaspM);
    float mxn = ax / mw;
    float cl = 1.558 + 0.0045 * (0.3 + 0.7 * open) * mxn * mxn * (1.0 - gaspM);
    float oh = (0.0012 + 0.0125 * open + 0.012 * gaspM) * sqrt(max(0.0, 1.0 - mxn * mxn));
    float lipA = exp(-(mxn * mxn * 0.8 + (((fy - 1.5585) / 0.0058)*((fy - 1.5585) / 0.0058))));
    base = mix(base, base * vec3(1.28, 0.78, 0.78), 0.4 * lipA * F);
    float ln = soft(abs(fy - cl), 0.0022) * smoothstep(1.0, 0.7, mxn);
    float dm = abs(fy - cl + oh * 0.5) - oh * 0.5;
    float inM = (1.0 - smoothstep(-0.0008, 0.0012, dm)) * smoothstep(1.0, 0.8, mxn) * step(0.0009, oh);
    base *= 1.0 - 0.5 * F * ln * (1.0 - inM);
    base = mix(base, vec3(0.09, 0.012, 0.018), inM * F);
    base = mix(base, vec3(0.8, 0.76, 0.7), inM * F * smoothstep(0.35, 0.65, open) * (1.0 - gaspM) * soft(max(cl - fy - 0.0008, 0.0), 0.0046));
    // glasses (~16%, a quarter of them sunglasses): rings, bridge, arms, a lens glint
    float glF = step(0.84, fract(vL.w * 5.9 + vL.x * 3.3));
    if (glF > 0.5) {
      float sun = step(0.75, fract(vL.y * 9.7));
      vec2 gd = vec2((ax - 0.04) / 0.0225, (fy - 1.626) / 0.0175);
      float gr = length(gd);
      float frame = soft(abs(gr - 1.0), 0.16) + soft(abs(fy - 1.634), 0.0028) * step(ax, 0.02) + soft(abs(fy - 1.636), 0.0026) * step(0.062, ax);
      vec3 fcol = fract(vL.z * 13.0) < 0.5 ? vec3(0.03) : vec3(0.28, 0.16, 0.07);
      float lens = 1.0 - smoothstep(0.95, 1.05, gr);
      base = mix(base, vec3(0.015, 0.016, 0.022), sun * lens * 0.9 * fd * step(0.0, vP0.z));
      base = mix(base, fcol, clamp(frame, 0.0, 1.0) * 0.85 * fd * step(0.0, vP0.z));
      faceSpec += fd * lens * soft(abs(gd.x * 0.7 + gd.y - 0.35), 0.18) * (0.4 + 0.6 * sun) * 0.6 * F;
    }
    base *= 0.8 + 0.2 * smoothstep(1.5, 1.66, vP0.y);
  }
  else if (vPart < 2.5) {
    base = hairColA(vL); base *= 0.85 + 0.3 * fract(vL.x * 17.0) + 0.12 * smoothstep(1.62, 1.78, vP0.y);
    // hairline instead of a flat cap: the front of the hair is cut away along the person's own hairline (bald people lose it all)
    float bald = step(0.95, fract(vL.y * 3.3 + vL.z * 5.1));
    float hl = mix(1.655, mix(hairlineY(vP0.x, vL), 9.0, bald), fd);
    if (vP0.y < hl && (vP0.z > 0.0 || bald * fd > 0.5)) discard;
    base *= (1.0 + 0.1 * fd * sin(vP0.x * 170.0 + vP0.y * 30.0)) * (1.0 - 0.3 * fd * step(0.0, vP0.z) * (1.0 - smoothstep(0.0, 0.014, vP0.y - hl)));
  }
  else if (vPart > 9.5) base = shirtA * 0.9;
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
  else if (vPart < 3.5) {
    // sleeves: short (bare forearm), long, or a contrasting raglan sleeve; a cuff line at the wrist
    bool shortSl = styleK > 0.62 && vL.y > 0.45;
    base = (shortSl && vHeight < 1.1) || vHeight < 0.84 ? skin(vL.x) : (styleK >= 0.3 && styleK < 0.62 ? shirtB : shirtA) * (vHeight < 0.9 ? 0.6 : 1.0);
  }
  else if (vPart < 4.5) base = pants(vL.x + vL.y * 0.37);
  else if (vPart < 5.5) base = vec3(0.02);
  else if (vPart < 6.5) base = skin(vL.x);
  vec3 irr = vIrr;
  float hemi = 0.5 + 0.5 * N.y;
  vec3 col = base * (0.03 + 0.05 * hemi);
  float wrap = smoothstep(-0.35, 1.0, dot(N, toC));
  float isFace = (vPart > 0.5 && vPart < 1.5) || (vPart > 5.5 && vPart < 6.5) ? 1.0 : 0.0;
  col += base * irr * (0.3 + 0.7 * wrap) * (1.2 + 0.4 * isFace);
  // soft rim from the ring lights: shoulders / hair / head-tops facing the ring catch a thin theme-coloured edge
  float ringL = exp(-max(length(vW.xz) - 8.8, 0.0) * 0.22);
  col += uRim * (((1.0 - abs(N.y))*(1.0 - abs(N.y))) * front * 0.05 + ((max(N.y, 0.0))*(max(N.y, 0.0))) * 0.045) * ringL * (0.4 + irr.r);
  col *= 0.5 + 0.5 * smoothstep(0.0, 1.5, vHeight + 0.3);
  col *= 0.8 + 0.4 * vS.w;
  col += vec3(1.0, 0.97, 0.92) * faceSpec * (0.04 + 0.7 * dot(irr, vec3(0.33)));
  if (vPart > 4.5 && vPart < 5.5) {
    float blink = 0.55 + 0.45 * step(0.4, fract(uTime * 0.37 + vS.y * 9.0));
    // a third are lighters: a small warm flickering point instead of a cold screen
    bool lighter = fract(vS.y * 17.3) < 0.34;
    col = lighter ? vec3(1.0, 0.55, 0.16) * (2.4 + 1.2 * sin(uTime * 17.0 + vS.x * 60.0) + 4.0 * vFlash * 0.5) : uPhone * (1.6 * blink + 7.0 * vFlash);
  } else col = dofFade(rowFog(nearMute(col, vW), vW), vNy) * 0.78;
  float fogF = 1.0 - exp(-((vDist * uFogD)*(vDist * uFogD)));
  col = mix(col, uFog, clamp(fogF, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

// ---- impostors (everything behind the first rows): one quad per person, the figure is drawn in the fragment shader -----------------

const IMP_VERT = /* glsl */ `
attribute vec4 aSeed; attribute vec4 aLook;
${BEHAVE}
${IRR}
varying vec3 vIrr; varying float vNy;
varying vec2 vLoc; varying vec4 vS; varying vec4 vL; varying vec3 vW; varying float vDist;
varying vec4 vArmL; varying vec4 vArmR; varying vec4 vSt; varying float vBW; varying float vSign; varying float vHop; varying vec2 vMood;
vec4 armPose(float s, float bw, vec4 sd, float holder){
  float t = uTime;
  float sway = sin(t * 1.3 + sd.x * 40.0 + s) * 0.03;
  vec2 hand = vec2(s * 0.3 * bw + sway, 0.84);
  vec2 elb = vec2(s * 0.31 * bw, 1.1);
  hand = mix(hand, vec2(s * (0.03 + 0.1 * gClapP), 1.26), gClap);
  elb = mix(elb, vec2(s * 0.3 * bw, 1.05), gClap);
  if (s > 0.0) {
    float ph = gPhoneB * holder;
    hand = mix(hand, vec2(0.15 * bw, 1.78), ph);
    elb = mix(elb, vec2(0.33 * bw, 1.46), ph);
    hand = mix(hand, vec2(0.62, 1.5), gPoint);
    elb = mix(elb, vec2(0.38, 1.38), gPoint);
  }
  float wv = sin(t * (5.0 + sd.x * 3.0) + sd.z * 30.0 + s * 1.6);
  float up = gUp * (0.55 + 0.45 * step(0.4, sd.w));
  hand = mix(hand, vec2(s * (0.36 + 0.12 * wv), 2.0 + 0.1 * wv * wv), up);
  elb = mix(elb, vec2(s * 0.4 * bw, 1.66), up);
  hand = mix(hand, vec2(s * 0.1, 1.58), gGasp);
  elb = mix(elb, vec2(s * 0.28, 1.28), gGasp);
  return vec4(elb, hand);
}
void main(){
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
  behave(ip, aSeed);
  vIrr = crowdIrradiance(ip + vec3(0.0, 1.2, 0.0));
  float bw = 0.9 + 0.26 * fract(aSeed.x * 13.1 + aLook.y * 3.7);
  float holder = step(0.38, aSeed.w);
  float up = gUp * (0.55 + 0.45 * step(0.4, aSeed.w));
  vArmL = armPose(-1.0, bw, aSeed, holder);
  vArmR = armPose(1.0, bw, aSeed, holder);
  float ph = gPhoneB * holder * (1.0 - up);
  vSt = vec4(ph, phoneFlash(aSeed, ph), gSit, 0.012 * sin(uTime * 3.0 + aSeed.x * 20.0) * (0.3 + gCheer) + gGasp * 0.02);
  vBW = bw; vHop = gHop; vS = aSeed; vL = aLook;
  vMood = vec2(clamp(gUp * 0.9 + gCheer * 0.45 - 0.1, 0.0, 1.0), gGasp);
  vSign = step(0.89, fract(aLook.z * 3.7 + aLook.w * 5.1)) * step(0.5, aSeed.w) * step(0.35, up);
  // cylindrical billboard: half towards the ring centre, half towards the camera, so the flat figure never turns edge-on
  vec2 toC = normalize(-ip.xz + 1e-4);
  vec2 toCam = normalize(cameraPosition.xz - ip.xz + 1e-4);
  vec2 f = normalize(mix(toC, toCam, 0.6) + 1e-4);
  vec3 r = vec3(f.y, 0.0, -f.x);
  vLoc = vec2(position.x * 1.3, position.y * 2.35);
  vec3 wp = ip + r * (vLoc.x * sx) + vec3(0.0, vLoc.y * sy, 0.0);
  vW = wp;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
  vNy = gl_Position.y / max(gl_Position.w, 1e-3);
}`;

const IMP_FRAG = /* glsl */ `
${PALETTE}
varying vec3 vIrr; varying float vNy;
varying vec2 vLoc; varying vec4 vS; varying vec4 vL; varying vec3 vW; varying float vDist;
varying vec4 vArmL; varying vec4 vArmR; varying vec4 vSt; varying float vBW; varying float vSign; varying float vHop; varying vec2 vMood;
float sdSeg(vec2 p, vec2 a, vec2 b, float r){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - r; }
float sdEll(vec2 p, vec2 c, vec2 r){ return (length((p - c) / r) - 1.0) * min(r.x, r.y); }
float sdBox(vec2 p, vec2 c, vec2 hb, float r){ vec2 q = abs(p - c) - hb + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  float bw = vBW;
  vec2 q = vLoc + vec2(0.0, 0.2 * vSt.z - vHop);
  vec2 hc = vec2(0.0, 1.57 + vSt.w);
  vec2 shL = vec2(-0.235 * bw, 1.33), shR = vec2(0.235 * bw, 1.33);
  float hv = fract(vL.w * 7.1 + vL.y * 2.3);
  vec2 hr = vec2(0.096 + 0.04 * hv, 0.118 + 0.03 * fract(vL.x * 11.3 + vL.z * 3.9));
  float dHead = sdEll(q, hc, hr);
  float dNeck = sdSeg(q, vec2(0.0, 1.36), vec2(0.0, 1.48), 0.056);
  float dTor = sdBox(q, vec2(0.0, 0.98), vec2(0.225 * bw, 0.43), 0.1);
  float dLeg = sdBox(q, vec2(0.0, 0.3), vec2(0.17 * bw, 0.4), 0.04);
  float dAL = min(sdSeg(q, shL, vArmL.xy, 0.05), sdSeg(q, vArmL.xy, vArmL.zw, 0.042));
  float dAR = min(sdSeg(q, shR, vArmR.xy, 0.05), sdSeg(q, vArmR.xy, vArmR.zw, 0.042));
  float dA = min(dAL, dAR);
  // long hair / cap
  float capF = step(0.78, fract(vL.y * 13.7 + vL.x * 3.1));
  float longF = step(0.72, fract(vL.w * 9.3 + vL.x * 5.7)) * (1.0 - capF);
  float dHair = longF > 0.5 ? sdBox(q, vec2(0.0, 1.42), vec2(0.108, 0.2), 0.05) : 1.0;
  float dCap = capF > 0.5 ? min(sdEll(q, hc + vec2(0.0, 0.035), vec2(0.12, 0.09)), sdBox(q, hc + vec2(0.0, 0.045), vec2(0.15, 0.014), 0.01)) : 1.0;
  float d = min(min(min(dHead, dNeck), min(dTor, dLeg)), min(dA, min(dHair, dCap)));
  // phone and sign (drawn over everything)
  vec2 hR = vArmR.zw;
  float dPhone = vSt.x > 0.5 ? sdBox(q, hR + vec2(0.0, 0.07), vec2(0.03, 0.055), 0.008) : 1.0;
  float dBoard = 1.0, dPole = 1.0;
  if (vSign > 0.5) { dBoard = sdBox(q, hR + vec2(0.0, 0.5), vec2(0.3, 0.19), 0.01); dPole = sdSeg(q, hR, hR + vec2(0.0, 0.32), 0.014); }
  d = min(d, min(dPhone, min(dBoard, dPole)));
  if (d > 0.0) discard;

  vec3 col;
  float yy = q.y;
  vec3 sk = skin(vL.x);
  vec3 sh = shirt(vL.z, vL.w);
  if (vL.x > 0.8) sh = mix(sh, uTeam * 0.9, 0.9);
  vec3 sleeve = sh * 0.82;
  float edge = smoothstep(-0.05, 0.0, d);
  float ao = 1.0;
  if (dLeg < 0.0) col = pants(vL.x + vL.y * 0.37);
  else col = vec3(0.0);
  if (dHair < 0.0) col = hair(vL.y * 0.6 + 0.05);
  if (dTor < 0.0) {
    col = shirtPattern(sh, q.x, yy, vL.y, vL.z);
    col *= 0.9 + 0.1 * sin(yy * 11.0 + q.x * 7.0 + vS.y * 40.0);
    if (yy > 1.25 && abs(q.x) < 0.04 + (yy - 1.25) * 0.25 && yy < 1.42) col = sk;
    // sleeves darken where an arm crosses the torso
    ao = mix(0.6, 1.0, smoothstep(0.0, 0.05, dA));
    col *= ao;
  }
  if (dNeck < 0.0) col = sk * 0.85;
  float faceSpec = 0.0;
  if (dHead < 0.0) {
    float cx = fract(vL.w * 13.7 + vL.z * 3.3);
    vec2 hp = q - hc;
    float fd = 1.0 - smoothstep(9.0, 21.0, vDist);   // face hints fade out with distance so the far rows stay calm
    float ax = abs(hp.x);
    float hl = hp.y - 0.045 + 1.5 * hp.x * hp.x;
    float bald = 0.0;
    if (fd > 0.01) {
      // hairline variety (same hashes as the near people): rounded / widow's peak / ragged fringe / receding M / bald
      float m = fract(vL.x * 23.1 + vL.w * 5.7);
      bald = step(0.95, fract(vL.y * 3.3 + vL.z * 5.1)) * step(vL.y, 0.93);
      float off = m < 0.34 ? 0.045 : m < 0.58 ? 0.04 - 0.012 * (1.0 - smoothstep(0.0, 0.035, ax)) : m < 0.8 ? -0.004 + 0.006 * sin(hp.x * 210.0 + vL.z * 40.0) : 0.072 - 0.03 * (1.0 - smoothstep(0.0, 0.045, ax));
      float kq = m < 0.8 ? 1.5 : 1.0;
      hl = mix(hl, hp.y - off + kq * hp.x * hp.x, fd);
      hl = mix(hl, -0.2, bald * fd);
    }
    col = hl > 0.0 ? hair(vL.y) * (0.85 + 0.3 * fract(vL.x * 17.0)) : sk * vec3(0.9 + 0.2 * cx, 0.94 + 0.1 * fract(cx * 7.0), 0.92 + 0.14 * (1.0 - cx));
    if (vL.y > 0.93 && hl > 0.0) col = uTeam * 0.9;
    // shadow under the brow / chin
    if (hl <= 0.0) col *= 0.86 + 0.14 * smoothstep(1.5, 1.62, q.y);
    if (fd > 0.01 && hl <= 0.0) {
      float ex = 0.4 * hr.x, eyc = -0.014;
      float open = vMood.x, gaspM = vMood.y;
      vec3 hcol = vL.y > 0.93 ? vec3(0.07, 0.05, 0.04) : hair(vL.y);
      // forehead shadow under the hairline, bald scalp sheen
      col *= 1.0 - 0.18 * fd * (1.0 - smoothstep(0.0, 0.02, -hl)) * (1.0 - bald);
      col += sk * 0.12 * fd * bald * smoothstep(0.02, 0.1, hp.y);
      // eye sockets + cheek flush + soft nose shadow
      vec2 se = vec2((ax - ex) / 0.024, (hp.y - eyc) / 0.015);
      col *= 1.0 - 0.28 * fd * exp(-dot(se, se));
      vec2 ck = vec2((ax - ex * 1.2) / 0.03, (hp.y + 0.04) / 0.02);
      col = mix(col, col * vec3(1.16, 0.88, 0.86), fd * (0.2 + 0.4 * open) * exp(-dot(ck, ck)));
      vec2 nd = vec2(hp.x / 0.014, (hp.y + 0.045) / 0.011);
      col *= 1.0 - 0.26 * fd * exp(-dot(nd, nd));
      // eyes: two soft dark dots (blink now and then, wide on a gasp), brows that lift on a cheer
      float bl = step(0.965, fract(uTime * 0.21 + vS.x * 9.0));
      float eh = (0.0075 + 0.0025 * gaspM) * (1.0 - 0.85 * bl);
      vec2 ec = vec2(ax - ex, hp.y - eyc);
      float eye = 1.0 - smoothstep(0.5, 1.0, length(ec / vec2(0.0125, eh)));
      col = mix(col, vec3(0.04, 0.03, 0.03), 0.8 * fd * eye);
      faceSpec += fd * eye * (1.0 - bl) * (1.0 - smoothstep(0.0, 0.004, length(ec - vec2(0.003, 0.003))));
      float by = 0.012 + 0.004 * smoothstep(0.0, 0.05, ax) + 0.003 * open + 0.005 * gaspM;
      float brow = (1.0 - smoothstep(0.0, 0.0045 + 0.002 * fract(vL.x * 31.0), abs(hp.y - by))) * (1.0 - smoothstep(0.0, 0.026, abs(ax - ex)));
      col = mix(col, hcol * 0.8, 0.55 * fd * brow);
      // mouth: lip line that smiles and opens on a cheer, a small O on a gasp
      float mw = 0.027 * (1.0 + 0.22 * open) * (1.0 - 0.38 * gaspM);
      float mx = ax / mw;
      float cl = -0.078 + 0.004 * (0.3 + 0.7 * open) * mx * mx * (1.0 - gaspM);
      float oh = (0.0012 + 0.012 * open + 0.011 * gaspM) * sqrt(max(0.0, 1.0 - mx * mx));
      float dm = abs(hp.y - cl + oh * 0.5) - oh * 0.5;
      float inM = (1.0 - smoothstep(-0.0008, 0.0014, dm)) * smoothstep(1.0, 0.8, mx) * step(0.0009, oh);
      float ln = (1.0 - smoothstep(0.0, 0.0026, abs(hp.y - cl))) * smoothstep(1.0, 0.7, mx);
      col *= 1.0 - 0.4 * fd * ln * (1.0 - inM);
      col = mix(col, vec3(0.09, 0.012, 0.018), inM * fd);
      // beard on ~22% (full / goatee / moustache)
      float beardF = step(0.78, fract(vL.z * 17.3 + vL.y * 3.9));
      float bst = fract(vL.x * 29.0 + vL.z * 7.0);
      float bm = bst < 0.5 ? smoothstep(-0.05, -0.065, hp.y) : bst < 0.78 ? smoothstep(0.03, 0.02, ax) * smoothstep(-0.085, -0.1, hp.y) : 0.0;
      bm = max(bm, smoothstep(0.036, 0.026, ax) * smoothstep(-0.066, -0.06, hp.y) * smoothstep(-0.052, -0.058, hp.y));
      col = mix(col, hcol * 0.9, clamp(bm, 0.0, 1.0) * beardF * 0.7 * fd * (1.0 - inM));
      // glasses on ~16% (a quarter of those sunglasses)
      if (step(0.84, fract(vL.w * 5.9 + vL.x * 3.3)) > 0.5) {
        float sun = step(0.75, fract(vL.y * 9.7));
        vec2 gd = vec2((ax - ex) / 0.022, (hp.y - eyc) / 0.0175);
        float gr = length(gd);
        float frame = (1.0 - smoothstep(0.0, 0.2, abs(gr - 1.0))) + (1.0 - smoothstep(0.0, 0.003, abs(hp.y - eyc - 0.006))) * step(ax, ex * 0.5);
        col = mix(col, vec3(0.015, 0.016, 0.022), sun * (1.0 - smoothstep(0.95, 1.05, gr)) * 0.85 * fd);
        col = mix(col, fract(vL.z * 13.0) < 0.5 ? vec3(0.03) : vec3(0.28, 0.16, 0.07), clamp(frame, 0.0, 1.0) * 0.8 * fd);
      }
    }
  }
  if (dCap < 0.0) col = vL.z < 0.5 ? uTeam * 0.9 : (vL.w < 0.5 ? vec3(0.04, 0.05, 0.08) : vec3(0.55, 0.12, 0.08));
  if (dA < 0.0) {
    float hand = min(length(q - vArmL.zw), length(q - vArmR.zw));
    col = hand < 0.062 ? sk : sleeve;
  }
  if (dBoard < 0.0) {
    vec3 bc = vS.x < 0.33 ? vec3(0.9, 0.9, 0.86) : vS.x < 0.66 ? uTeam * 1.3 : vec3(0.95, 0.75, 0.1);
    float row = step(abs(fract((q.y - hR.y - 0.3) * 9.0 + 0.2) - 0.5), 0.2);
    float dash = step(0.3, fract(floor((q.x - hR.x + 0.3) * 14.0) * 0.618 + vS.y * 7.0));
    col = mix(bc, vec3(0.03), row * dash * 0.9);
  }
  if (dPole < 0.0 && dBoard > 0.0) col = vec3(0.16, 0.1, 0.05);

  // lighting: dark hall, the ring's spill, the sweeping house lights, rim light on every silhouette edge
  vec3 irr = vIrr;
  float topL = smoothstep(0.6, 1.75, yy);
  vec3 lit = col * (0.032 + 0.05 * topL) + col * irr * (0.5 + 0.7 * topL);
  lit += col * irr * 0.3 * step(dHead, 0.0) * step(d, 0.0);   // faces a touch lifted: soft shading, never a black band
  lit += uRim * edge * (0.045 + 0.12 * irr.r + 0.05 * topL) * smoothstep(0.3, 1.2, yy) * exp(-max(length(vW.xz) - 8.8, 0.0) * 0.18);
  lit += vec3(1.0, 0.97, 0.92) * faceSpec * (0.03 + 0.5 * dot(irr, vec3(0.33)));
  lit *= 0.8 + 0.4 * vS.w;
  lit *= 0.55 + 0.45 * smoothstep(0.1, 1.0, yy);
  if (dPhone < 0.0) {
    float blink = 0.55 + 0.45 * step(0.4, fract(uTime * 0.37 + vS.y * 9.0));
    bool lighter = fract(vS.y * 17.3) < 0.34;
    lit = lighter ? vec3(1.0, 0.55, 0.16) * (2.4 + 1.2 * sin(uTime * 17.0 + vS.x * 60.0) + 2.0 * vSt.y) : uPhone * (1.6 * blink + 7.0 * vSt.y);
  } else lit = dofFade(rowFog(nearMute(lit, vW), vW), vNy) * 0.78;
  float fogF = 1.0 - exp(-((vDist * uFogD)*(vDist * uFogD)));
  lit = mix(lit, uFog, clamp(fogF, 0.0, 1.0));
  gl_FragColor = vec4(lit, 1.0);
}`;

function impostorGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/**
 * Instanced crowd. The first rows are real 3D people (shaped torso, head with hair or cap, bendable arms, phones, signs); everything behind
 * them is a one-quad impostor whose figure (head, shoulders, sleeves, hands, phone, sign) is drawn in the fragment shader with the same
 * palette and the same per-person behaviour state: idle sway, clapping, phones, arms-up cheers, travelling waves, gasps and camera-flash
 * bursts. JS only sets a few uniforms. Two draw calls in total.
 */
export function createCrowd(theme: ArenaTheme, u: ArenaUniforms, tiers: TierSpec[], count: number, nearBudget: number, seed = 5): Crowd {
  const rng = new Rng(seed);
  const near = personNear();

  const nRows = tiers.length;
  const placements: Array<{ x: number; y: number; z: number; yaw: number; sc: number; sx: number; row: number }> = [];
  const v = new Vector3();
  const SPACING = 0.46;
  const perOf = (t: TierSpec): number => Math.max(2, Math.floor((2 * t.a * Math.tan(Math.PI / 8) * 0.86 * 2) / (SPACING * 2)));
  const full = tiers.reduce((acc, t) => acc + 8 * perOf(t), 0);
  const keep = Math.min(1, count / full);
  tiers.forEach((t, ti) => {
    const per = perOf(t);
    // thin the farthest rows first; a thinned row keeps an even stride (a half-full block), not random holes
    const rowKeep = Math.min(1, keep * (1.45 - (ti / Math.max(1, nRows - 1)) * 0.9));
    const stride = Math.max(1, Math.round(1 / Math.max(0.12, rowKeep)));
    for (let e = 0; e < 8; e++) {
      for (let j = 0; j < per; j++) {
        if ((j + ti + e) % stride !== 0 && stride > 1) continue;
        const s = -0.86 + (1.72 * (j + 0.5)) / per;
        if (e === 4 && ti < 3 && Math.abs(s) < 0.46) continue; // tunnel gate at the foot of the west stands
        // empty seats, thicker in the upper rows
        if (rng.next() > 0.97 - 0.07 * (ti / Math.max(1, nRows - 1))) continue;
        // not a rigid grid: jitter along the row and in depth, a person leans into the aisle now and then
        perimeterPoint(t.a + rng.range(-0.16, 0.16), e, s + rng.range(-0.02, 0.02), v);
        const yaw = Math.atan2(-v.x, -v.z) + rng.range(-0.3, 0.3);
        // heights 1.55..1.95 m equivalents, a few kids and a few very tall people
        const r = rng.next();
        const sc = r < 0.06 ? rng.range(0.72, 0.82) : r > 0.94 ? rng.range(1.12, 1.2) : rng.range(0.9, 1.08);
        placements.push({ x: v.x, y: t.y, z: v.z, yaw, sc, sx: rng.range(0.92, 1.14), row: ti });
      }
    }
  });
  while (placements.length > count) placements.splice(rng.int(0, placements.length), 1);

  // the nearest rows (lowest index) get the 3D model, up to the budget
  const nearList = placements.filter((p) => p.row < 4).slice(0, nearBudget);
  const nearSet = new Set(nearList);
  const farList = placements.filter((p) => !nearSet.has(p));

  const make = (list: typeof placements, geo: BufferGeometry): InstancedMesh => {
    const g = geo.clone();
    const m = new InstancedMesh(g, undefined, Math.max(1, list.length));
    m.count = list.length;
    const seeds = new Float32Array(Math.max(1, list.length) * 4);
    const looks = new Float32Array(Math.max(1, list.length) * 4);
    const o = new Object3D();
    list.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.yaw, 0);
      o.scale.set(p.sc * p.sx, p.sc * rng.range(0.96, 1.06), p.sc);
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
  const impGeo = impostorGeometry();
  const nearMesh = make(nearList, near.geo);
  const farMesh = make(farList, impGeo);
  const total = nearList.length + farList.length;

  const shared = (): Record<string, Uniform> => ({
    uTime: u.uTime,
    uCheer: cheerU,
    uGasp: gaspU,
    uWaveT: waveU,
    uFlashT: flashTU,
    uFlashK: flashKU,
    uTint: new Uniform(new Color(theme.crowdTint)),
    uKey: new Uniform(new Color(0xe9eefb).lerp(new Color(theme.screenB), 0.15)),
    uRim: new Uniform(new Color(washOf(theme)).lerp(new Color(0xffffff), 0.4)),
    uFog: new Uniform(new Color(theme.fog)),
    uFogD: new Uniform(theme.fogDensity),
    uPhone: new Uniform(new Color(0xcfe6ff)),
    uTeam: new Uniform(new Color(washOf(theme)).lerp(new Color(0x9aa4b4), 0.5)),
    uTeam2: new Uniform(new Color(theme.led2).lerp(new Color(0x9aa4b4), 0.5)),
  });
  const cheerU = new Uniform(0.15), gaspU = new Uniform(0), waveU = new Uniform(-100), flashTU = new Uniform(-100), flashKU = new Uniform(1);
  const material = new ShaderMaterial({ fog: false, uniforms: shared(), vertexShader: VERT, fragmentShader: FRAG });
  const impMaterial = new ShaderMaterial({ fog: false, side: DoubleSide, uniforms: shared(), vertexShader: IMP_VERT, fragmentShader: IMP_FRAG });
  nearMesh.material = material;
  farMesh.material = impMaterial;

  let gasp = 0;
  const fullNear = nearList.length, fullFar = farList.length;
  return {
    meshes: [nearMesh, farMesh],
    material,
    count: total,
    triangles: near.tris * nearList.length + 2 * farList.length,
    setCheer(c: number): void {
      cheerU.value = c;
    },
    cue(kind: CrowdCue, strength = 1): void {
      const now = u.uTime.value;
      if (kind === 'gasp') gasp = Math.min(1, gasp + 0.9 * strength);
      else if (kind === 'flash') {
        flashTU.value = now;
        flashKU.value = Math.min(1.4, 0.6 + strength);
      } else if (kind === 'wave') waveU.value = now;
      else if (kind === 'cheer') {
        flashTU.value = now;
        flashKU.value = 1;
      }
    },
    update(dt: number): void {
      gasp = Math.max(0, gasp - dt * 0.9);
      gaspU.value = gasp > 0.02 ? Math.min(1, gasp * 1.2) : 0;
    },
    setFx(level: number): void {
      // governor effect cut: draw fewer far people (instances are ordered, the tail is dropped)
      farMesh.count = level >= 2 ? Math.round(fullFar * 0.55) : level >= 1 ? Math.round(fullFar * 0.8) : fullFar;
      nearMesh.count = level >= 2 ? Math.round(fullNear * 0.75) : fullNear;
    },
    dispose(): void {
      near.geo.dispose();
      impGeo.dispose();
      nearMesh.geometry.dispose();
      farMesh.geometry.dispose();
      material.dispose();
      impMaterial.dispose();
      nearMesh.dispose();
      farMesh.dispose();
    },
  };
}
