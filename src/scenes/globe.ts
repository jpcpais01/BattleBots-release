import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Line,
  LineBasicMaterial,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { GradeConfig } from '../render/post';
import { CUPS } from '../meta/cups';
import type { GameScene, SceneContext } from './types';

/** Rough continent outlines [lat, lon]; rasterised into a low-res land mask at boot. */
const LAND: number[][][] = [
  // North America
  [[71, -156], [70, -141], [69, -125], [68, -110], [70, -95], [66, -90], [62, -93], [58, -94], [56, -80], [62, -78], [60, -70], [52, -56], [47, -53], [45, -61], [43, -66], [41, -70], [35, -75], [31, -81], [25, -80], [30, -84], [29, -90], [29, -95], [26, -97], [21, -97], [18, -95], [21, -87], [16, -88], [15, -83], [9, -82], [8, -77], [8, -80], [9, -84], [14, -92], [17, -101], [23, -106], [31, -114], [24, -110], [23, -110], [32, -117], [40, -124], [48, -125], [55, -130], [58, -137], [60, -147], [58, -153], [55, -160], [58, -162], [64, -166], [68, -166]],
  // South America
  [[12, -72], [10, -62], [5, -52], [0, -50], [-5, -35], [-13, -38], [-23, -42], [-27, -48], [-34, -53], [-39, -62], [-46, -67], [-52, -69], [-55, -68], [-54, -72], [-47, -75], [-40, -73], [-30, -71], [-18, -70], [-14, -76], [-5, -81], [1, -80], [8, -77], [11, -74]],
  // Eurasia
  [[36, -9], [43, -9], [44, -2], [48, -5], [51, 2], [54, 8], [57, 10], [56, 13], [60, 19], [65, 25], [69, 21], [71, 28], [69, 40], [67, 41], [68, 45], [70, 60], [73, 70], [77, 105], [74, 113], [72, 130], [71, 150], [69, 170], [66, 178], [64, 178], [60, 163], [56, 162], [51, 157], [59, 150], [59, 143], [54, 140], [49, 141], [43, 132], [40, 129], [35, 129], [38, 125], [40, 122], [37, 121], [39, 118], [31, 122], [25, 119], [21, 110], [21, 106], [16, 108], [10, 107], [9, 105], [13, 100], [8, 100], [1, 104], [6, 100], [16, 97], [22, 92], [22, 89], [16, 82], [8, 77], [20, 73], [24, 67], [25, 57], [30, 50], [26, 56], [22, 59], [16, 52], [12, 44], [15, 42], [28, 34], [31, 34], [36, 36], [37, 27], [40, 26], [41, 29], [42, 28], [45, 30], [41, 40], [45, 37], [46, 31], [41, 28], [40, 24], [38, 24], [36, 23], [40, 19], [44, 13], [41, 16], [38, 16], [40, 10], [43, 6], [43, 3], [39, 0], [36, -2], [37, -6]],
  // Africa
  [[37, 10], [33, 12], [31, 20], [32, 25], [31, 32], [22, 37], [12, 43], [11, 51], [2, 46], [-5, 40], [-12, 40], [-18, 36], [-25, 35], [-34, 26], [-35, 20], [-30, 17], [-22, 14], [-12, 13], [-5, 12], [4, 9], [5, 2], [5, -8], [10, -15], [15, -17], [21, -17], [28, -13], [33, -8], [36, -5]],
  // Australia
  [[-11, 131], [-12, 136], [-17, 141], [-11, 142], [-19, 147], [-25, 153], [-33, 152], [-38, 146], [-35, 138], [-32, 133], [-34, 123], [-35, 117], [-26, 113], [-21, 115], [-14, 126]],
  [[83, -35], [81, -20], [76, -18], [70, -22], [65, -40], [60, -44], [62, -49], [68, -53], [76, -60], [78, -72], [82, -62]],
  [[50, -5], [51, 1], [53, 0], [55, -2], [58, -3], [58, -6], [55, -6], [53, -4], [51, -5]],
  [[52, -10], [54, -10], [55, -7], [53, -6]],
  [[31, 131], [34, 135], [35, 140], [38, 141], [41, 141], [45, 142], [43, 145], [41, 142], [36, 141], [34, 136], [33, 131]],
  [[5, 95], [-6, 106], [-5, 104], [2, 98]],
  [[7, 117], [1, 119], [-4, 116], [-2, 110], [2, 109]],
  [[-6, 106], [-8, 114], [-8, 108]],
  [[-1, 131], [-3, 141], [-9, 147], [-9, 141], [-4, 133]],
  [[18, 121], [10, 126], [7, 126], [13, 121]],
  [[-35, 173], [-41, 175], [-47, 167], [-41, 172]],
  [[-12, 49], [-25, 47], [-24, 44], [-16, 44]],
  [[66, -24], [66, -15], [64, -14], [63, -20], [64, -23]],
  [[23, -84], [22, -77], [20, -74], [21, -78]],
  [[-90, -180], [-90, 180], [-72, 180], [-70, 120], [-67, 60], [-69, 0], [-72, -60], [-72, -120], [-72, -180]],
];

let maskCache: CanvasTexture | null = null;
function landMask(): CanvasTexture {
  if (maskCache) return maskCache;
  const W = 720, H = 360;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.lineJoin = 'round';
  for (const poly of LAND) {
    g.beginPath();
    poly.forEach(([lat, lon], i) => {
      const x = (lon + 180) * (W / 360);
      const y = (90 - lat) * (H / 180);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
    g.fill();
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  maskCache = t;
  return t;
}

const GLOBE_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vNV;
void main(){ vN = normal; vNV = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const GLOBE_FRAG = /* glsl */ `
precision highp float;
varying vec3 vN; varying vec3 vV; varying vec3 vNV;
uniform sampler2D uMask; uniform float uTime; uniform vec3 uLand; uniform vec3 uSea;
const float PI = 3.14159265;
vec3 dir(float lat, float lon){ return vec3(cos(lat)*sin(lon), sin(lat), cos(lat)*cos(lon)); }
void main(){
  vec3 n = normalize(vN);
  float lat = asin(clamp(n.y, -1.0, 1.0));
  float lon = atan(n.x, n.z);
  float step_ = radians(2.4);
  float row = floor((lat + PI*0.5) / step_);
  float latC = (row + 0.5) * step_ - PI*0.5;
  float cols = max(1.0, floor(2.0*PI*cos(latC) / step_));
  float lonStep = 2.0*PI / cols;
  float cidx = floor((lon + PI) / lonStep);
  float lonC = (cidx + 0.5) * lonStep - PI;
  vec3 c = dir(latC, lonC);
  float d = distance(n, c);
  float land = texture2D(uMask, vec2((lonC + PI) / (2.0*PI), (latC + PI*0.5) / PI)).r;
  land = step(0.5, land);
  float rad = step_ * (land > 0.5 ? 0.36 : 0.13);
  float dot_ = smoothstep(rad, rad*0.55, d);
  vec3 nv = normalize(vNV);
  float fres = pow(1.0 - max(dot(nv, normalize(vV)), 0.0), 2.4);
  // faint graticule
  vec2 gr = abs(fract(vec2(lon / (PI/12.0), lat / (PI/12.0)) + 0.5) - 0.5);
  float grat = (smoothstep(0.012, 0.0, gr.x) + smoothstep(0.012, 0.0, gr.y)) * 0.5;
  float sweep = 0.5 + 0.5*sin(lat * 5.0 + lon * 1.5 - uTime * 0.9);
  float sheen = 0.5 + 0.7 * pow(max(dot(nv, normalize(vec3(-0.45, 0.55, 0.75))), 0.0), 1.5);
  vec3 col = mix(vec3(0.012, 0.03, 0.06), vec3(0.02, 0.07, 0.13), fres);
  col += uSea * grat * 0.22;
  col += uSea * dot_ * (1.0 - land) * 0.2;
  col += uLand * dot_ * land * sheen * (0.42 + 0.22*sweep);
  col += uSea * fres * 0.7;
  gl_FragColor = vec4(col, 1.0);
}`;
const ATMO_FRAG = /* glsl */ `
varying vec3 vN; varying vec3 vV; uniform vec3 uCol;
void main(){ float f = pow(max(dot(normalize(vN), vV), 0.0), 2.2); gl_FragColor = vec4(uCol * f * 1.6, f); }`;
const ATMO_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;

export type CupVis = 'locked' | 'open' | 'done';

const dirOf = (lat: number, lon: number, r = 1): Vector3 => {
  const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
  return new Vector3(Math.cos(la) * Math.sin(lo) * r, Math.sin(la) * r, Math.cos(la) * Math.cos(lo) * r);
};

interface Pin {
  id: string;
  group: Group;
  core: Mesh;
  ring: Mesh;
  beam: Mesh;
  vis: CupVis;
  accent: Color;
  lat: number;
  lon: number;
  onGlobe: boolean;
}

/** Holographic globe: procedural dotted land from a low-res mask, atmosphere fresnel, glowing cup pins, drag to spin. */
export class GlobeScene implements GameScene {
  readonly id = 'globe';
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(32, 16 / 9, 0.1, 100);
  readonly grade: GradeConfig = { shadowTint: [0.9, 0.98, 1.15], highTint: [1.0, 1.02, 1.06], saturation: 1.15, contrast: 1.1, exposure: 1.0, lift: 0.6 };
  readonly tone = 'aces' as const;
  /** globe pose */
  yaw = 0;
  pitch = 0.3;
  yawT = 0;
  pitchT = 0.3;
  viewShift = 0;
  viewShiftTarget = 0;
  autoSpin = 0.07;
  private globe = new Group();
  private pins: Pin[] = [];
  private arcs: Array<{ line: Line; a: string; b: string }> = [];
  private moon = new Group();
  private time = 0;
  private idle = 0;
  private vel = 0;
  private dragging = false;
  private pointer = new Map<number, { x: number; y: number }>();
  private disposables: Array<{ dispose(): void }> = [];
  private globeMat: ShaderMaterial;
  private lastShift = NaN;
  private tmp = new Vector3();
  private tmp2 = new Vector3();
  private dist = 4.6;

  constructor(private ctx: SceneContext) {
    this.camera.position.set(0, 0, this.dist);
    this.scene.background = new Color(0x04060c);
    // stars
    const sp: number[] = [];
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 520; i++) {
      const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      sp.push(Math.cos(a) * r * 40, u * 40, Math.sin(a) * r * 40);
    }
    const sg = new BufferGeometry();
    sg.setAttribute('position', new Float32BufferAttribute(sp, 3));
    const sm = new PointsMaterial({ size: 1.8, sizeAttenuation: false, color: new Color(0.55, 0.7, 1.1), transparent: true, opacity: 0.75, depthWrite: false });
    this.scene.add(new Points(sg, sm));
    this.disposables.push(sg, sm);

    const geo = new SphereGeometry(1, 96, 64);
    this.globeMat = new ShaderMaterial({
      vertexShader: GLOBE_VERT,
      fragmentShader: GLOBE_FRAG,
      uniforms: { uMask: { value: landMask() }, uTime: { value: 0 }, uLand: { value: new Color(0.15, 0.85, 1.2) }, uSea: { value: new Color(0.1, 0.55, 1.0) } },
    });
    const globeMesh = new Mesh(geo, this.globeMat);
    this.globe.add(globeMesh);
    const atmoGeo = new SphereGeometry(1.14, 48, 32);
    const atmoMat = new ShaderMaterial({ vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG, uniforms: { uCol: { value: new Color(0.1, 0.55, 1.0) } }, side: BackSide, transparent: true, blending: AdditiveBlending, depthWrite: false });
    const atmo = new Mesh(atmoGeo, atmoMat);
    this.scene.add(atmo);
    this.disposables.push(geo, atmoGeo, atmoMat, this.globeMat);
    this.scene.add(this.globe);

    // pins
    const coreGeo = new SphereGeometry(0.02, 12, 8);
    const ringGeo = new RingGeometry(0.034, 0.046, 40);
    const beamGeo = new CylinderGeometry(0.0035, 0.0035, 0.2, 6, 1, true);
    beamGeo.translate(0, 0.1, 0);
    this.disposables.push(coreGeo, ringGeo, beamGeo);
    for (const cup of CUPS) {
      const g = new Group();
      const accent = new Color(cup.accent);
      const mat = (a: number): MeshBasicMaterial => new MeshBasicMaterial({ color: accent.clone().multiplyScalar(2.4), transparent: true, opacity: a, blending: AdditiveBlending, depthWrite: false });
      const core = new Mesh(coreGeo, mat(1));
      const ring = new Mesh(ringGeo, mat(0.8));
      ring.rotation.x = -Math.PI / 2;
      const beam = new Mesh(beamGeo, mat(0.55));
      core.position.y = 0.012;
      ring.position.y = 0.004;
      g.add(core, ring, beam);
      const onGlobe = cup.lat !== null && cup.lon !== null;
      if (onGlobe) {
        const p = dirOf(cup.lat!, cup.lon!);
        g.position.copy(p);
        g.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), p.clone().normalize());
        this.globe.add(g);
      } else {
        this.moon.add(g);
      }
      this.pins.push({ id: cup.id, group: g, core, ring, beam, vis: 'locked', accent, lat: cup.lat ?? 0, lon: cup.lon ?? 0, onGlobe });
      this.disposables.push(core.material as MeshBasicMaterial, ring.material as MeshBasicMaterial, beam.material as MeshBasicMaterial);
    }

    // orbit moon for the Orbital Championship
    const moonGeo = new IcosahedronGeometry(0.17, 2);
    const moonMat = new MeshBasicMaterial({ color: new Color(0.05, 0.04, 0.12) });
    const moonWire = new MeshBasicMaterial({ color: new Color(0.7, 0.4, 2.2), wireframe: true, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false });
    const mm = new Mesh(moonGeo, moonMat);
    const mw = new Mesh(moonGeo, moonWire);
    mw.scale.setScalar(1.01);
    this.moon.add(mm, mw);
    const moonPin = this.pins.find((p) => p.id === 'orbital')!;
    moonPin.group.position.set(0, 0.17, 0);
    this.moon.position.set(1.35, 0.62, 0.3);
    this.scene.add(this.moon);
    this.disposables.push(moonGeo, moonMat, moonWire);

    // route arcs between the globe cups
    const globePins = this.pins.filter((p) => p.onGlobe);
    for (let i = 0; i < globePins.length - 1; i++) {
      const a = globePins[i], b = globePins[i + 1];
      const pa = dirOf(a.lat, a.lon), pb = dirOf(b.lat, b.lon);
      const pts: number[] = [];
      const ang = pa.angleTo(pb);
      for (let k = 0; k <= 40; k++) {
        const t = k / 40;
        const v = this.tmp.copy(pa).lerp(pb, t).normalize().multiplyScalar(1 + Math.sin(Math.PI * t) * ang * 0.12 + 0.004);
        pts.push(v.x, v.y, v.z);
      }
      const lg = new BufferGeometry();
      lg.setAttribute('position', new Float32BufferAttribute(pts, 3));
      const lm = new LineBasicMaterial({ color: new Color(0.3, 0.6, 1.4), transparent: true, opacity: 0.25, blending: AdditiveBlending, depthWrite: false });
      const line = new Line(lg, lm);
      this.globe.add(line);
      this.arcs.push({ line, a: a.id, b: b.id });
      this.disposables.push(lg, lm);
    }
    this.attach(ctx.canvas);
    this.applyRotation();
  }

  /** set cup states (locked / open / done) */
  setStates(states: Record<string, CupVis>): void {
    for (const p of this.pins) {
      p.vis = states[p.id] ?? 'locked';
      const m = (o: Mesh): MeshBasicMaterial => o.material as MeshBasicMaterial;
      const base = p.vis === 'locked' ? new Color(0.35, 0.4, 0.5).multiplyScalar(0.9) : p.vis === 'done' ? new Color(0.3, 1.6, 0.7) : p.accent.clone().multiplyScalar(2.6);
      m(p.core).color.copy(base);
      m(p.ring).color.copy(base);
      m(p.beam).color.copy(base);
      p.beam.visible = p.vis !== 'locked';
      m(p.ring).opacity = p.vis === 'locked' ? 0.35 : 0.9;
    }
    for (const a of this.arcs) {
      const sa = states[a.a], sb = states[a.b];
      const lm = a.line.material as LineBasicMaterial;
      lm.color.set(sa === 'done' && sb !== 'locked' ? new Color(0.3, 1.5, 0.8) : new Color(0.3, 0.6, 1.4));
      lm.opacity = sa === 'done' && sb !== 'locked' ? 0.9 : 0.22;
    }
  }

  /** rotate the globe so a cup faces the camera */
  focusCup(id: string): void {
    const p = this.pins.find((x) => x.id === id);
    if (!p || !p.onGlobe) return;
    const lonT = -(p.lon * Math.PI) / 180;
    // shortest way round
    let d = lonT - this.yawT;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yawT += d;
    this.pitchT = Math.max(-0.9, Math.min(0.9, (p.lat * Math.PI) / 180 * 0.85));
    this.idle = -2.5;
    this.vel = 0;
  }

  /** screen position (css px inside the canvas) of a cup pin and whether it faces the camera */
  project(id: string): { x: number; y: number; visible: boolean } {
    const p = this.pins.find((x) => x.id === id);
    const { width, height } = this.ctx.gl.size;
    if (!p) return { x: -999, y: -999, visible: false };
    p.core.getWorldPosition(this.tmp);
    let visible = true;
    if (p.onGlobe) {
      this.tmp2.copy(this.tmp).normalize();
      visible = this.tmp2.dot(this.tmp.clone().sub(this.camera.position).normalize().negate()) > 0.16;
    }
    this.tmp.project(this.camera);
    return { x: (this.tmp.x * 0.5 + 0.5) * width, y: (-this.tmp.y * 0.5 + 0.5) * height, visible: visible && Math.abs(this.tmp.x) < 1.05 };
  }

  private applyRotation(): void {
    this.globe.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
  }

  private attach(el: HTMLElement): void {
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointermove', this.onMove);
    el.addEventListener('pointerup', this.onUp);
    el.addEventListener('pointercancel', this.onUp);
  }

  private onDown = (e: PointerEvent): void => {
    this.ctx.canvas.setPointerCapture(e.pointerId);
    this.pointer.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.dragging = true;
    this.vel = 0;
    this.idle = 0;
  };
  private onMove = (e: PointerEvent): void => {
    const p = this.pointer.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    this.yawT += dx * 0.0062;
    this.pitchT = Math.max(-1.0, Math.min(1.0, this.pitchT + dy * 0.0042));
    this.vel = dx * 0.0062 * 60;
    this.idle = 0;
  };
  private onUp = (e: PointerEvent): void => {
    this.pointer.delete(e.pointerId);
    if (this.pointer.size === 0) this.dragging = false;
  };

  update(): void {
    /* no fixed-step simulation */
  }

  render(_a: number, dt: number): void {
    this.time += dt;
    this.idle += dt;
    this.globeMat.uniforms.uTime.value = this.time;
    if (!this.dragging) {
      if (Math.abs(this.vel) > 0.02) {
        this.yawT += this.vel * dt;
        this.vel *= Math.exp(-3 * dt);
      } else if (this.idle > 2) this.yawT += this.autoSpin * dt;
    }
    this.yaw += (this.yawT - this.yaw) * (1 - Math.exp(-10 * dt));
    this.pitch += (this.pitchT - this.pitch) * (1 - Math.exp(-8 * dt));
    this.applyRotation();
    this.moon.rotation.y += dt * 0.25;
    this.moon.position.y = 0.62 + Math.sin(this.time * 0.6) * 0.03;
    // pin pulses
    for (const p of this.pins) {
      const pulse = (this.time * 0.9 + p.lon * 0.01) % 1;
      if (p.vis === 'locked') {
        p.ring.scale.setScalar(1);
        continue;
      }
      p.ring.scale.setScalar(0.8 + pulse * 1.5);
      (p.ring.material as MeshBasicMaterial).opacity = (1 - pulse) * 0.9;
      p.core.scale.setScalar(1 + Math.sin(this.time * 4 + p.lat) * 0.12);
    }
    const { width, height } = this.ctx.gl.size;
    if (Math.abs(this.camera.aspect - width / height) > 1e-3) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    // fit the globe: keep it fully visible on short / narrow screens
    const wantFov = this.camera.aspect < 1.5 ? 44 : 32;
    if (this.camera.fov !== wantFov) {
      this.camera.fov = wantFov;
      this.camera.updateProjectionMatrix();
    }
    this.viewShift += (this.viewShiftTarget - this.viewShift) * (1 - Math.exp(-7 * dt));
    if (Math.abs(this.viewShift - this.lastShift) > 1e-4 || !Number.isFinite(this.lastShift)) {
      this.lastShift = this.viewShift;
      if (Math.abs(this.viewShift) < 1e-3) this.camera.clearViewOffset();
      else this.camera.setViewOffset(width, height, -this.viewShift * width, 0, width, height);
    }
  }

  getState(): Record<string, unknown> {
    return { yaw: +this.yaw.toFixed(2), pitch: +this.pitch.toFixed(2), pins: this.pins.map((p) => `${p.id}:${p.vis}`) };
  }

  dispose(): void {
    const el = this.ctx.canvas;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointermove', this.onMove);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('pointercancel', this.onUp);
    for (const d of this.disposables) d.dispose();
  }
}
