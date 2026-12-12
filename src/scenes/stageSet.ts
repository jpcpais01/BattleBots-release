import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  BufferAttribute,
  BufferGeometry as BG,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  ShaderMaterial,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Cheap backstage set for the menu stage (garage, shop, results, VS): a curved back wall with emissive light strips and the logo
 * (one draw call, one canvas texture), two soft light beams from behind (one merged additive draw) and, for the VS screen, a wide
 * plane with both fighters' names set huge behind the bots (one draw). The wall is never reflected by a second pass of its own;
 * the garage floor's existing planar reflection simply sees it too.
 */

const WALL_R = 11.5;
const WALL_H = 8;
const WALL_ARC = (160 * Math.PI) / 180;

const WALL_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vW;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WALL_FRAG = /* glsl */ `
varying vec2 vUv; varying vec3 vW;
uniform sampler2D tMask; uniform vec3 uAccent; uniform vec3 uBase;
uniform vec3 uTintL; uniform vec3 uTintR; uniform float uVs; uniform float uTime; uniform float uLogo;
float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec3 m = texture2D(tMask, vec2(1.0 - vUv.x, vUv.y)).rgb;
  float y = vW.y;
  float x = vW.x;
  // panelled steel: B holds seams and shading
  vec3 base = uBase * (0.25 + 0.95 * m.b);
  // pools of stage light on the wall behind the subject (accent on the right, cool white on the left)
  float poolA = exp(-((((x - 2.6) * 0.24)*((x - 2.6) * 0.24)) + (((y - 2.4) * 0.34)*((y - 2.4) * 0.34))));
  float poolB = exp(-((((x + 3.2) * 0.2)*((x + 3.2) * 0.2)) + (((y - 3.0) * 0.3)*((y - 3.0) * 0.3))));
  base += uAccent * 0.05 * poolA * (0.4 + m.b) + vec3(0.10, 0.14, 0.2) * 0.09 * poolB * (0.4 + m.b);
  // light strips (hot: they bloom) and the logo (flat, below the bloom threshold)
  float pulse = 0.92 + 0.08 * sin(uTime * 1.3 + x * 0.35);
  vec3 strip = uAccent * (m.r * 1.6 * pulse);
  vec3 logo = (vec3(0.86, 0.9, 1.0) * 0.5 + uAccent * 0.2) * m.g * mix(1.0, 0.12, uVs) * uLogo;
  // VS: both corners of the wall catch their fighter's colour
  float side = smoothstep(-7.0, 7.0, x);
  vec3 vs = mix(uTintL, uTintR, side) * (0.05 + 0.22 * pow(abs(side - 0.5) * 2.0, 1.6)) * (0.5 + m.b);
  vec3 col = base + strip + logo + vs * uVs;
  // floor bounce and a falloff into the dark at the top
  col += uAccent * 0.05 * exp(-y * 0.9);
  col *= mix(1.0, 0.35, smoothstep(3.5, 8.0, y));
  col *= 0.8 + 0.2 * smoothstep(0.0, 0.7, y);
  col += (h21(gl_FragCoord.xy) - 0.5) * 0.0012;
  gl_FragColor = vec4(col, 1.0);
}`;

const BEAM_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vT;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
  vT = clamp(uv.y, 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const BEAM_FRAG = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vT;
uniform vec3 uColA; uniform vec3 uColB;
void main(){
  float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
  float a = f * pow(1.0 - vT, 1.8) * 0.3;
  gl_FragColor = vec4(mix(uColA, uColB, vT), a);
}`;

const HAZE_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vW;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** a low ground-fog band hugging the base of the wall: lifts the dark room into depth (additive, one draw) */
const HAZE_FRAG = /* glsl */ `
varying vec2 vUv; varying vec3 vW;
uniform vec3 uCol; uniform vec3 uTintL; uniform vec3 uTintR; uniform float uVs; uniform float uTime;
void main(){
  float h = 1.0 - vUv.y;
  float band = pow(1.0 - h, 2.4);
  float swirl = 0.82 + 0.18 * sin(vW.x * 0.9 + uTime * 0.25) * sin(vW.x * 0.37 - uTime * 0.18 + h * 3.0);
  vec3 c = uCol;
  float side = smoothstep(-6.0, 6.0, vW.x);
  c = mix(c, mix(uTintL, uTintR, side), 0.7 * uVs);
  float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
  gl_FragColor = vec4(c * band * swirl * edge * 0.62, 1.0);
}`;

/** paint the wall mask: R light strips, G logo, B panel shading */
function paintWall(): CanvasTexture {
  const W = 2048, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const ppx = W / (WALL_R * WALL_ARC); // pixels per world unit horizontally
  const ppy = H / WALL_H;
  const X = (u: number): number => W / 2 + u * ppx;
  const Y = (y: number): number => H - y * ppy;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  // panels (blue channel only)
  g.globalCompositeOperation = 'lighter';
  const pw = 2.4 * ppx;
  for (let i = -8; i <= 8; i++) {
    const x0 = X(i * 2.4) - pw / 2;
    const gr = g.createLinearGradient(x0, 0, x0 + pw, 0);
    gr.addColorStop(0, 'rgba(0,0,90,0)');
    gr.addColorStop(0.08, 'rgba(0,0,150,1)');
    gr.addColorStop(0.5, 'rgba(0,0,200,1)');
    gr.addColorStop(0.92, 'rgba(0,0,150,1)');
    gr.addColorStop(1, 'rgba(0,0,90,0)');
    g.fillStyle = gr;
    g.fillRect(x0 + 3, 0, pw - 6, H);
  }
  // louvre ribs on alternate panels, horizontal bands and a darker skirting
  g.globalCompositeOperation = 'source-over';
  for (let i = -8; i <= 8; i += 2) {
    const x0 = X(i * 2.4) - pw / 2;
    g.fillStyle = 'rgba(0,0,55,1)';
    for (let k = 0; k < 9; k++) g.fillRect(x0 + pw * 0.18, Y(0.7 + k * 0.1 + 0.06), pw * 0.64, 0.045 * ppy);
  }
  for (const y of [0.9, 2.2, 3.95, 5.8]) {
    g.fillStyle = 'rgba(0,0,40,0.9)';
    g.fillRect(0, Y(y) - 2, W, 4);
  }
  const sk = g.createLinearGradient(0, Y(0.9), 0, Y(0));
  sk.addColorStop(0, 'rgba(0,0,0,0)');
  sk.addColorStop(1, 'rgba(0,0,0,0.55)');
  g.fillStyle = sk;
  g.fillRect(0, Y(0.9), W, 0.9 * ppy);
  // preserve the blue channel only before painting R/G with additive blending
  g.globalCompositeOperation = 'lighter';
  // light strips: dashed runs, the two long horizontal runs only (short verticals read as a wireframe cage)
  const strip = (x: number, y: number, w: number, h: number): void => {
    g.fillStyle = 'rgb(255,0,0)';
    g.fillRect(x, y, w, h);
  };
  for (const [y, h, dash] of [[2.62, 0.06, 3.4], [4.9, 0.07, 5.2], [0.45, 0.04, 1.8]] as Array<[number, number, number]>) {
    for (let u = -13; u < 13; u += dash + 0.28) strip(X(u), Y(y), dash * ppx, h * ppy);
  }
  // logo: emblem + wordmark between the two strips (flat: green channel)
  g.fillStyle = 'rgb(0,255,0)';
  g.strokeStyle = 'rgb(0,255,0)';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `italic 900 ${Math.round(0.9 * ppy)}px "Barlow Condensed", "Arial Narrow", Impact, sans-serif`;
  const word = 'BATTLEBOTS';
  const cy = Y(3.76);
  g.save();
  g.translate(X(0.9), cy);
  g.transform(1, 0, -0.18, 1, 0, 0);
  (g as unknown as { letterSpacing: string }).letterSpacing = `${Math.round(0.08 * ppy)}px`;
  g.fillText(word, 0, 0);
  g.restore();
  // hex emblem to the left of the wordmark
  const ex = X(-2.9), er = 0.5 * ppy;
  g.lineWidth = 0.07 * ppy;
  g.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 6 + (k * Math.PI) / 3;
    const px = ex + Math.cos(a) * er, py = cy + Math.sin(a) * er;
    if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
  }
  g.closePath();
  g.stroke();
  g.fillRect(ex - er * 0.5, cy - er * 0.16, er, er * 0.32);
  const t = new CanvasTexture(c);
  t.anisotropy = 4;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

export interface VsSide {
  name: string;
  color: number;
}

export class StageSet {
  readonly group = new Group();
  private wall: ShaderMaterial;
  private tex: CanvasTexture;
  private beams: Mesh;
  private beamMat: ShaderMaterial;
  private hazeMat: ShaderMaterial;
  private dust: Points;
  private dustSeed: Float32Array;
  private blobs: Mesh[] = [];
  private pool: Mesh;
  private poolMat: MeshBasicMaterial;
  private blobTex: CanvasTexture | null = null;
  private names: { mesh: Mesh; tex: CanvasTexture; mat: ShaderMaterial } | null = null;
  private disposables: Array<{ dispose(): void }> = [];
  private time = 0;
  private logoLevel = 0.22;

  constructor(accent: number) {
    this.tex = paintWall();
    this.wall = new ShaderMaterial({
      vertexShader: WALL_VERT,
      fragmentShader: WALL_FRAG,
      side: BackSide,
      fog: false,
      uniforms: {
        tMask: { value: this.tex },
        uAccent: { value: new Color(accent) },
        uBase: { value: new Color(0x080a0f) },
        uTintL: { value: new Color(0x2f7dff) },
        uTintR: { value: new Color(0xff6a2a) },
        uVs: { value: 0 },
        uTime: { value: 0 },
        uLogo: { value: 0.22 },
      },
    });
    const wg = new CylinderGeometry(WALL_R, WALL_R, WALL_H, 40, 1, true, Math.PI - WALL_ARC / 2, WALL_ARC);
    wg.translate(0, WALL_H / 2, 0);
    const wall = new Mesh(wg, this.wall);
    wall.renderOrder = -5;
    wall.frustumCulled = false;
    this.group.add(wall);
    this.disposables.push(wg, this.wall, this.tex);

    // two stage beams from behind and above, crossing over the pedestal (one merged additive draw)
    const parts: BufferGeometry[] = [];
    const cone = (x: number, tilt: number): void => {
      const cg = new CylinderGeometry(0.06, 1.25, 9, 20, 1, true);
      cg.translate(0, -4.5, 0);
      cg.rotateZ(tilt);
      cg.translate(x, 8.6, -4.2);
      parts.push(cg);
    };
    cone(5.2, 0.5);
    cone(-5.2, -0.5);
    const merged = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    this.beamMat = new ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      fog: false,
      uniforms: { uColA: { value: new Color(0xbcd4ff) }, uColB: { value: new Color(accent) } },
    });
    this.beams = new Mesh(merged, this.beamMat);
    this.beams.renderOrder = 4;
    this.beams.frustumCulled = false;
    this.group.add(this.beams);
    this.disposables.push(merged, this.beamMat);

    // ground haze: a soft fog band along the wall foot, tinted by the accent (and by the two corner colours in VS)
    const hg = new CylinderGeometry(WALL_R - 0.25, WALL_R - 0.25, 4.4, 40, 1, true, Math.PI - WALL_ARC / 2, WALL_ARC);
    hg.translate(0, 2.2, 0);
    this.hazeMat = new ShaderMaterial({
      vertexShader: HAZE_VERT, fragmentShader: HAZE_FRAG, side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false,
      uniforms: { uCol: { value: new Color(0x2a4676).lerp(new Color(accent), 0.35) }, uTintL: { value: new Color(0x2f7dff) }, uTintR: { value: new Color(0xff6a2a) }, uVs: { value: 0 }, uTime: { value: 0 } },
    });
    const haze = new Mesh(hg, this.hazeMat);
    haze.renderOrder = -4;
    haze.frustumCulled = false;
    this.group.add(haze);
    this.disposables.push(hg, this.hazeMat);

    // a few dust motes drifting through the beams (one Points draw, 64 vertices)
    const N = 64;
    const pos = new Float32Array(N * 3);
    this.dustSeed = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      this.dustSeed[i * 4] = Math.random() * 6.28;
      this.dustSeed[i * 4 + 1] = 0.15 + Math.random() * 0.35;
      this.dustSeed[i * 4 + 2] = Math.random();
      this.dustSeed[i * 4 + 3] = (Math.random() - 0.5) * 7;
    }
    const dg = new BG();
    dg.setAttribute('position', new BufferAttribute(pos, 3));
    const dm = new PointsMaterial({ color: 0xcfe0ff, size: 0.035, sizeAttenuation: true, transparent: true, opacity: 0.45, depthWrite: false, blending: AdditiveBlending, fog: false });
    this.dust = new Points(dg, dm);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 5;
    this.group.add(this.dust);
    this.disposables.push(dg, dm);

    // soft key-lit pool of light on the floor around the turntable (one additive draw, shared blob texture); VS has its own pools
    this.poolMat = new MeshBasicMaterial({ map: this.getBlobTex(), color: new Color(0xffe6c8).multiplyScalar(0.2).lerp(new Color(accent), 0.12), transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
    this.pool = new Mesh(new PlaneGeometry(8.5, 8.5), this.poolMat);
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.y = 0.004;
    this.pool.renderOrder = -2;
    this.pool.frustumCulled = false;
    this.group.add(this.pool);
    this.disposables.push(this.pool.geometry, this.poolMat);
    this.update(0);
  }

  private getBlobTex(): CanvasTexture {
    if (!this.blobTex) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.45, 'rgba(255,255,255,.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
      this.blobTex = new CanvasTexture(c);
    }
    return this.blobTex;
  }

  /** soft contact shadows + a tinted floor pool under standing bots (VS); pass null to clear. Each: world x, z, tint colour. */
  setContact(spots: Array<{ x: number; z: number; color: number }> | null): void {
    for (const m of this.blobs) {
      this.group.remove(m);
      m.geometry.dispose();
      (m.material as { dispose(): void }).dispose();
    }
    this.blobs = [];
    this.pool.visible = !spots;
    if (!spots) return;
    this.getBlobTex();
    for (const sp of spots) {
      // tinted pool (additive) under a dark core (normal blend): the bot stands in a puddle of its corner colour with a shadow at its feet
      const pool = new Mesh(new PlaneGeometry(3.6, 2.6), new MeshBasicMaterial({ map: this.getBlobTex(), color: new Color(sp.color).multiplyScalar(0.5), transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
      const core = new Mesh(new PlaneGeometry(1.7, 1.15), new MeshBasicMaterial({ map: this.getBlobTex(), color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
      for (const [m, y, o] of [[pool, 0.003, -2], [core, 0.005, -1]] as Array<[Mesh, number, number]>) {
        m.rotation.x = -Math.PI / 2;
        m.position.set(sp.x, y, sp.z);
        m.renderOrder = o;
        this.group.add(m);
        this.blobs.push(m);
      }
    }
  }

  setAccent(c: number): void {
    (this.wall.uniforms.uAccent.value as Color).set(c);
    (this.beamMat.uniforms.uColB.value as Color).set(c);
    (this.hazeMat.uniforms.uCol.value as Color).set(0x2a4676).lerp(new Color(c), 0.35);
    this.poolMat.color.set(0xffe6c8).multiplyScalar(0.2).lerp(new Color(c), 0.12);
  }

  /** VS staging: both corners lit in the fighters' colours and their names set huge behind the bots. Pass null to switch it off. */
  setVersus(sides: [VsSide, VsSide] | null): void {
    this.wall.uniforms.uVs.value = sides ? 1 : 0;
    this.hazeMat.uniforms.uVs.value = sides ? 1 : 0;
    if (this.names) {
      this.group.remove(this.names.mesh);
      this.names.mesh.geometry.dispose();
      this.names.tex.dispose();
      this.names.mat.dispose();
      this.names = null;
    }
    if (!sides) return;
    (this.wall.uniforms.uTintL.value as Color).set(sides[0].color);
    (this.wall.uniforms.uTintR.value as Color).set(sides[1].color);
    (this.hazeMat.uniforms.uTintL.value as Color).set(sides[0].color);
    (this.hazeMat.uniforms.uTintR.value as Color).set(sides[1].color);
    const W = 2048, H = 512;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d')!;
    g.textBaseline = 'middle';
    const draw = (txt: string, x: number, align: CanvasTextAlign, col: number): void => {
      const t = txt.toUpperCase();
      let size = 400;
      g.font = `italic 900 ${size}px "Barlow Condensed", "Arial Narrow", Impact, sans-serif`;
      const maxW = W * 0.4;
      const w = g.measureText(t).width;
      if (w > maxW) { size = Math.floor((size * maxW) / w); g.font = `italic 900 ${size}px "Barlow Condensed", "Arial Narrow", Impact, sans-serif`; }
      g.textAlign = align;
      const cc = new Color(col);
      const rgb = `${(cc.r * 255) | 0},${(cc.g * 255) | 0},${(cc.b * 255) | 0}`;
      const gr = g.createLinearGradient(0, H * 0.15, 0, H * 0.85);
      gr.addColorStop(0, `rgba(${rgb},0.95)`);
      gr.addColorStop(1, `rgba(${rgb},0.38)`);
      g.fillStyle = gr;
      g.save();
      g.translate(x, H / 2);
      g.transform(1, 0, -0.16, 1, 0, 0);
      g.fillText(t, 0, 0);
      g.restore();
    };
    draw(sides[0].name, W * 0.25, 'center', sides[0].color);
    draw(sides[1].name, W * 0.75, 'center', sides[1].color);
    const tex = new CanvasTexture(c);
    tex.anisotropy = 4;
    const mat = new ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tMap; void main(){ vec4 t = texture2D(tMap, vUv); gl_FragColor = vec4(t.rgb * 0.85, t.a * 0.8); }',
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { tMap: { value: tex } },
    });
    const mesh = new Mesh(new PlaneGeometry(11.2, 2.8), mat);
    mesh.position.set(0, 1.95, -2.6);
    mesh.renderOrder = -3;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.names = { mesh, tex, mat };
  }

  /** the wall logo is hidden while a portrait is rendered (it would sit in the picture's background) */
  setLogo(on: boolean): void {
    this.wall.uniforms.uLogo.value = on ? this.logoLevel : 0;
  }

  /** how strongly the wall wordmark shows (0 = off: the title and settings screens carry their own lockup / heading) */
  setLogoLevel(v: number): void {
    this.logoLevel = v;
    this.wall.uniforms.uLogo.value = v;
  }

  update(dt: number): void {
    this.time += dt;
    this.wall.uniforms.uTime.value = this.time;
    this.hazeMat.uniforms.uTime.value = this.time;
    const pa = this.dust.geometry.getAttribute('position') as BufferAttribute;
    const t = this.time;
    for (let i = 0; i < pa.count; i++) {
      const ph = this.dustSeed[i * 4], sp = this.dustSeed[i * 4 + 1], k = this.dustSeed[i * 4 + 2];
      pa.setXYZ(i, this.dustSeed[i * 4 + 3] + Math.sin(t * 0.18 * sp + ph) * 0.8, ((k + t * 0.03 * sp * 3) % 1) * 5.2, -3.4 + Math.cos(t * 0.13 + ph) * 1.6 + k * 2.2);
    }
    pa.needsUpdate = true;
  }

  dispose(): void {
    this.setVersus(null);
    this.setContact(null);
    this.blobTex?.dispose();
    for (const d of this.disposables) d.dispose();
  }
}

void Vector3;
