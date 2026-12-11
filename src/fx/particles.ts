import {
  CanvasTexture,
  CustomBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Float32BufferAttribute,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  SRGBColorSpace,
  Uniform,
} from 'three';

/**
 * One GPU particle system for the whole fight (DESIGN 11: all particles in 1-2 draw calls): a single instanced quad
 * mesh over a ring buffer. Motion is evaluated analytically in the vertex shader from the spawn data (position,
 * velocity, drag, gravity, spin, size/colour over life), so the CPU only writes a record when a particle is born and
 * nothing is iterated per frame. One shared procedural atlas, premultiplied-alpha blending with an additive mix.
 */
export const TILE = { glow: 0, dot: 1, smoke: 2, streak: 3, ring: 4, flare: 5, chip: 6, paper: 7, flame: 8, dust: 9 } as const;
type Tile = (typeof TILE)[keyof typeof TILE];

const VERT = /* glsl */ `
uniform float uTime;
uniform float uFloor;
attribute vec3 aPos;
attribute vec3 aVel;
attribute vec4 aLife;   // spawn, life, size0, size1
attribute vec4 aCol0;
attribute vec4 aCol1;
attribute vec4 aMisc;   // gravity, drag, spin, stretch
attribute vec2 aExtra;  // tile, additive
varying vec2 vUv;
varying vec4 vCol;
varying float vAdd;
float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main(){
  float t = uTime - aLife.x;
  float k = t / aLife.y;
  if (t < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vUv = vec2(0.0); vAdd = 0.0; return; }
  float drag = max(aMisc.y, 0.0005);
  float f = (1.0 - exp(-drag * t)) / drag;
  vec3 p = aPos + aVel * f;
  p.y -= 0.5 * aMisc.x * t * t * (1.0 - 0.6 * min(drag, 1.0));
  float floorY = uFloor + 0.012;
  if (p.y < floorY) p.y = floorY;
  float ease = 1.0 - (1.0 - k) * (1.0 - k);
  float size = mix(aLife.z, aLife.w, ease);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec2 q = position.xy;
  if (aMisc.w > 0.5) {
    vec3 v = aVel * exp(-drag * t) - vec3(0.0, aMisc.x * t, 0.0);
    vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz;
    float l = length(vv.xy);
    vec2 d = l > 1e-4 ? vv.xy / l : vec2(1.0, 0.0);
    float len = size * aMisc.w * clamp(length(v) * 0.12, 0.35, 1.6);
    q = mat2(d.x, d.y, -d.y, d.x) * (q * vec2(len, size));
  } else {
    float a = aMisc.z * t + hash(aPos + aVel) * 6.2831;
    float c = cos(a), s = sin(a);
    q = mat2(c, s, -s, c) * q * size;
  }
  mv.xy += q;
  gl_Position = projectionMatrix * mv;
  float tile = aExtra.x;
  vec2 cell = vec2(mod(tile, 4.0), floor(tile / 4.0));
  vUv = (cell + position.xy + 0.5) * 0.25;
  float fadeIn = smoothstep(0.0, 0.05, k);
  float fadeOut = 1.0 - smoothstep(0.5, 1.0, k);
  vCol = mix(aCol0, aCol1, k);
  vCol.a *= fadeIn * fadeOut;
  vAdd = aExtra.y;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
varying float vAdd;
void main(){
  vec4 tx = texture2D(uMap, vUv);
  float a = tx.a * vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(tx.rgb * vCol.rgb * a, a * (1.0 - vAdd));
}`;

let atlas: CanvasTexture | null = null;
function buildAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S * 4;
  const g = c.getContext('2d')!;
  const cell = (i: number, fn: (x: number, y: number) => void): void => {
    g.save();
    g.beginPath();
    g.rect((i % 4) * S, Math.floor(i / 4) * S, S, S);
    g.clip();
    fn((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2);
    g.restore();
  };
  const radial = (x: number, y: number, r: number, stops: Array<[number, string]>): void => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr;
    g.fillRect(x - S / 2, y - S / 2, S, S);
  };
  // glow
  cell(0, (x, y) => radial(x, y, S / 2, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.7)'], [0.6, 'rgba(255,255,255,0.15)'], [1, 'rgba(255,255,255,0)']]));
  // dot
  cell(1, (x, y) => radial(x, y, S / 2, [[0, 'rgba(255,255,255,1)'], [0.55, 'rgba(255,255,255,0.95)'], [0.85, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']]));
  // smoke puff: overlapped soft circles
  cell(2, (x, y) => {
    let s = 7;
    const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 12; i++) {
      const a = rnd() * 6.283;
      const d = rnd() * S * 0.2;
      radial(x + Math.cos(a) * d, y + Math.sin(a) * d, S * (0.16 + rnd() * 0.14), [[0, 'rgba(255,255,255,0.4)'], [1, 'rgba(255,255,255,0)']]);
    }
  });
  // streak (long axis = x): bright core fading to both ends
  cell(3, (x, y) => {
    const gr = g.createLinearGradient(x - S / 2, y, x + S / 2, y);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    gr.addColorStop(0.9, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0.6)');
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(x, y, S / 2, S * 0.11, 0, 0, 6.283);
    g.fill();
  });
  // ring
  cell(4, (x, y) => radial(x, y, S / 2, [[0, 'rgba(255,255,255,0)'], [0.62, 'rgba(255,255,255,0)'], [0.82, 'rgba(255,255,255,0.95)'], [0.94, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]));
  // flare (4-point star)
  cell(5, (x, y) => {
    radial(x, y, S / 2, [[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,0.55)'], [0.5, 'rgba(255,255,255,0.08)'], [1, 'rgba(255,255,255,0)']]);
    for (const [w, h] of [[S, 5], [5, S]] as Array<[number, number]>) {
      const gr = g.createRadialGradient(x, y, 0, x, y, S / 2);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(x - w / 2, y - h / 2, w, h);
    }
  });
  // chip (crisp square)
  cell(6, (x, y) => {
    g.fillStyle = 'rgba(255,255,255,1)';
    g.fillRect(x - S * 0.3, y - S * 0.3, S * 0.6, S * 0.6);
    g.fillStyle = 'rgba(0,0,0,0.0)';
  });
  // paper (confetti rect)
  cell(7, (x, y) => {
    g.fillStyle = 'rgba(255,255,255,1)';
    g.fillRect(x - S * 0.4, y - S * 0.18, S * 0.8, S * 0.36);
  });
  // flame blob
  cell(8, (x, y) => {
    radial(x, y, S / 2, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.8)'], [0.7, 'rgba(255,255,255,0.22)'], [1, 'rgba(255,255,255,0)']]);
  });
  // dust
  cell(9, (x, y) => radial(x, y, S / 2, [[0, 'rgba(255,255,255,0.55)'], [0.6, 'rgba(255,255,255,0.2)'], [1, 'rgba(255,255,255,0)']]));
  atlas = new CanvasTexture(c);
  atlas.colorSpace = SRGBColorSpace;
  atlas.minFilter = LinearFilter;
  atlas.magFilter = LinearFilter;
  atlas.generateMipmaps = false;
  return atlas;
}

export class Particles {
  readonly mesh: Mesh;
  private readonly geo: InstancedBufferGeometry;
  private readonly mat: ShaderMaterial;
  private readonly capacity: number;
  private head = 0;
  private total = 0;
  private dirty = false;
  private clock = 0;
  private seed = 1234567;

  constructor(capacity = 900, floorY = 0.02) {
    this.capacity = capacity;
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (size: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.geo = geo;
    this.aPos = mk(3);
    this.aVel = mk(3);
    this.aLife = mk(4);
    this.aCol0 = mk(4);
    this.aCol1 = mk(4);
    this.aMisc = mk(4);
    this.aExtra = mk(2);
    for (let i = 0; i < capacity; i++) this.aLife.array[i * 4 + 1] = 1e-3;
    geo.setAttribute('aPos', this.aPos);
    geo.setAttribute('aVel', this.aVel);
    geo.setAttribute('aLife', this.aLife);
    geo.setAttribute('aCol0', this.aCol0);
    geo.setAttribute('aCol1', this.aCol1);
    geo.setAttribute('aMisc', this.aMisc);
    geo.setAttribute('aExtra', this.aExtra);
    geo.instanceCount = 0;
    this.mat = new ShaderMaterial({
      uniforms: { uTime: new Uniform(0), uFloor: new Uniform(floorY), uMap: new Uniform(buildAtlas()) },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
      fog: false,
    });
    this.mesh = new Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.name = 'particles';
  }

  private aPos: InstancedBufferAttribute;
  private aVel: InstancedBufferAttribute;
  private aLife: InstancedBufferAttribute;
  private aCol0: InstancedBufferAttribute;
  private aCol1: InstancedBufferAttribute;
  private aMisc: InstancedBufferAttribute;
  private aExtra: InstancedBufferAttribute;

  /** particle clock (s) */
  get time(): number {
    return this.clock;
  }

  get alive(): number {
    return Math.min(this.total, this.capacity);
  }

  /** advance to absolute particle time `t` (sim time + render interpolation: hit-stop and slow-mo apply automatically) */
  setTime(t: number): void {
    this.clock = t;
    this.mat.uniforms.uTime.value = t;
  }

  /** upload newly spawned particles (once per frame, after all emitters ran) */
  flush(): void {
    if (this.dirty) {
      this.aPos.needsUpdate = this.aVel.needsUpdate = this.aLife.needsUpdate = true;
      this.aCol0.needsUpdate = this.aCol1.needsUpdate = this.aMisc.needsUpdate = this.aExtra.needsUpdate = true;
      this.dirty = false;
    }
    this.geo.instanceCount = Math.min(this.total, this.capacity);
  }

  clear(): void {
    this.aLife.array.fill(0);
    for (let i = 0; i < this.capacity; i++) this.aLife.array[i * 4 + 1] = 1e-3;
    this.total = 0;
    this.head = 0;
    this.dirty = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  private rr(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }

  /** low level spawn */
  emit(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, size0: number, size1: number,
    r0: number, g0: number, b0: number, a0: number,
    r1: number, g1: number, b1: number, a1: number,
    gravity: number, drag: number, spin: number, stretch: number, tile: Tile, additive: number,
  ): void {
    const i = this.head;
    this.head = (this.head + 1) % this.capacity;
    this.total++;
    const t = this.clock;
    const p3 = this.aPos.array as Float32Array;
    p3[i * 3] = x; p3[i * 3 + 1] = y; p3[i * 3 + 2] = z;
    const v3 = this.aVel.array as Float32Array;
    v3[i * 3] = vx; v3[i * 3 + 1] = vy; v3[i * 3 + 2] = vz;
    const l4 = this.aLife.array as Float32Array;
    l4[i * 4] = t; l4[i * 4 + 1] = life; l4[i * 4 + 2] = size0; l4[i * 4 + 3] = size1;
    const c0 = this.aCol0.array as Float32Array;
    c0[i * 4] = r0; c0[i * 4 + 1] = g0; c0[i * 4 + 2] = b0; c0[i * 4 + 3] = a0;
    const c1 = this.aCol1.array as Float32Array;
    c1[i * 4] = r1; c1[i * 4 + 1] = g1; c1[i * 4 + 2] = b1; c1[i * 4 + 3] = a1;
    const m4 = this.aMisc.array as Float32Array;
    m4[i * 4] = gravity; m4[i * 4 + 1] = drag; m4[i * 4 + 2] = spin; m4[i * 4 + 3] = stretch;
    const e2 = this.aExtra.array as Float32Array;
    e2[i * 2] = tile; e2[i * 2 + 1] = additive;
    this.dirty = true;
  }

  // ---- presets ---------------------------------------------------------------------------------------

  /** a spray of hot sparks along (dx,dy,dz) with spread */
  sparks(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, power: number, r = 1.6, g = 0.85, b = 0.35): void {
    for (let i = 0; i < n; i++) {
      const sp = power * this.rr(0.45, 1.2);
      const vx = dx * sp + this.rr(-1, 1) * power * 0.55;
      const vy = dy * sp + this.rr(-0.2, 1) * power * 0.55;
      const vz = dz * sp + this.rr(-1, 1) * power * 0.55;
      this.emit(x, y, z, vx, vy, vz, this.rr(0.28, 0.7), 0.09, 0.03, r, g, b, 1, r * 0.6, g * 0.25, b * 0.1, 0.9, 9.8, 1.2, 0, 2.6, TILE.streak, 1);
    }
  }

  /** the contact flash: a flare and a shock ring */
  impactFlash(x: number, y: number, z: number, size: number, r = 1.5, g = 1.2, b = 0.8): void {
    this.emit(x, y, z, 0, 0, 0, 0.14, size, size * 1.35, r, g, b, 1, r, g * 0.6, b * 0.4, 0, 0, 0, 0, 0, TILE.flare, 1);
    this.emit(x, y, z, 0, 0, 0, 0.26, size * 0.35, size * 1.9, r * 0.8, g * 0.7, b * 0.5, 0.85, r * 0.5, g * 0.35, b * 0.2, 0, 0, 0, 0, 0, TILE.ring, 1);
  }

  smoke(x: number, y: number, z: number, n: number, size = 0.35, life = 1.2, rise = 0.9, dark = 0.18, vx = 0, vz = 0): void {
    for (let i = 0; i < n; i++) {
      this.emit(
        x + this.rr(-0.08, 0.08), y, z + this.rr(-0.08, 0.08),
        vx + this.rr(-0.25, 0.25), rise * this.rr(0.6, 1.2), vz + this.rr(-0.25, 0.25),
        life * this.rr(0.7, 1.2), size * 0.5, size * 2.1, dark, dark, dark * 1.1, 0.75, dark * 0.6, dark * 0.6, dark * 0.65, 0,
        -0.3, 1.1, this.rr(-0.8, 0.8), 0, TILE.smoke, 0,
      );
    }
  }

  /** dark oil spurting from a stump */
  oil(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const sp = this.rr(1.2, 3.2);
      this.emit(x, y, z, dx * sp + this.rr(-0.6, 0.6), dy * sp + this.rr(0.4, 2.0), dz * sp + this.rr(-0.6, 0.6), this.rr(0.5, 1.1), 0.07, 0.04, 0.05, 0.035, 0.02, 0.95, 0.03, 0.02, 0.01, 0, 9.8, 0.4, 0, 1.5, TILE.dot, 0);
    }
  }

  /** hot metal chips / debris pieces */
  chips(x: number, y: number, z: number, n: number, power: number, r = 0.45, g = 0.42, b = 0.4): void {
    for (let i = 0; i < n; i++) {
      this.emit(
        x, y, z, this.rr(-1, 1) * power, this.rr(0.3, 1.2) * power, this.rr(-1, 1) * power,
        this.rr(0.6, 1.3), 0.06, 0.05, r, g, b, 1, r * 0.8, g * 0.8, b * 0.8, 0.9, 12, 0.3, this.rr(-14, 14), 0, TILE.chip, 0,
      );
    }
  }

  /** big reactor explosion: fireball, shock ring, embers, smoke, chips */
  explosion(x: number, y: number, z: number, scale = 1): void {
    this.emit(x, y, z, 0, 0, 0, 0.22, 1.3 * scale, 3.4 * scale, 2.6, 2.0, 1.2, 1, 1.8, 0.8, 0.3, 0, 0, 0, 0, 0, TILE.flare, 1);
    this.emit(x, y, z, 0, 0, 0, 0.5, 0.5 * scale, 4.6 * scale, 1.8, 1.2, 0.6, 0.8, 0.8, 0.35, 0.15, 0, 0, 0, 0, 0, TILE.ring, 1);
    for (let i = 0; i < 16; i++) {
      const a = this.rr(0, 6.283);
      const e = this.rr(-0.4, 1);
      const s = this.rr(1.2, 4.6) * scale;
      this.emit(x, y, z, Math.cos(a) * s * (1 - e * 0.3), e * s * 0.9 + 1.2, Math.sin(a) * s * (1 - e * 0.3), this.rr(0.5, 1.1), 0.8 * scale, 1.9 * scale, 2.4, 1.3, 0.45, 0.95, 0.6, 0.12, 0.04, 0, -0.5, 2.4, this.rr(-2, 2), 0, TILE.flame, 1);
    }
    for (let i = 0; i < 14; i++) {
      const a = this.rr(0, 6.283);
      const s = this.rr(0.6, 2.4) * scale;
      this.emit(x, y, z, Math.cos(a) * s, this.rr(0.6, 2.6) * scale, Math.sin(a) * s, this.rr(1.3, 2.4), 0.6 * scale, 2.3 * scale, 0.12, 0.11, 0.11, 0.8, 0.1, 0.1, 0.1, 0, -0.9, 1.4, this.rr(-0.8, 0.8), 0, TILE.smoke, 0);
    }
    this.sparks(x, y, z, 0, 0.5, 0, 36, 7 * scale, 1.9, 1.0, 0.4);
    this.chips(x, y, z, 14, 5.5 * scale);
  }

  /** an electric arc burst (blue-white) */
  arcs(x: number, y: number, z: number, n: number, power = 3): void {
    this.sparks(x, y, z, 0, 0.2, 0, n, power, 0.5, 1.2, 2.2);
    this.emit(x, y, z, 0, 0, 0, 0.12, 0.45, 0.8, 0.6, 1.1, 2.4, 0.9, 0.2, 0.5, 1.4, 0, 0, 0, 0, 0, TILE.flare, 1);
  }

  /** a thruster / jet burst along a direction */
  jet(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, speed = 4): void {
    for (let i = 0; i < n; i++) {
      this.emit(x, y, z, dx * speed * this.rr(0.6, 1.1) + this.rr(-0.3, 0.3), dy * speed * this.rr(0.6, 1.1) + this.rr(-0.3, 0.3), dz * speed * this.rr(0.6, 1.1) + this.rr(-0.3, 0.3), this.rr(0.15, 0.32), 0.2, 0.05, 1.5, 1.0, 0.45, 0.95, 0.9, 0.35, 0.1, 0, 0, 1.5, 0, 0, TILE.flame, 1);
    }
  }

  /** confetti shower over a disc */
  confetti(x: number, y: number, z: number, n: number, radius: number, speed = 4): void {
    const cols = [[1.5, 0.25, 0.25], [1.4, 1.2, 0.2], [0.3, 1.2, 1.6], [0.5, 1.6, 0.5], [1.5, 0.5, 1.2], [1.6, 1.6, 1.6]];
    for (let i = 0; i < n; i++) {
      const c = cols[(this.rnd() * cols.length) | 0];
      const a = this.rr(0, 6.283);
      const rr = Math.sqrt(this.rnd()) * radius;
      this.emit(
        x + Math.cos(a) * rr, y, z + Math.sin(a) * rr, this.rr(-1, 1) * speed * 0.3, this.rr(-0.5, 1) * speed, this.rr(-1, 1) * speed * 0.3,
        this.rr(2.2, 4.2), 0.11, 0.1, c[0], c[1], c[2], 1, c[0], c[1], c[2], 1, 2.4, 1.9, this.rr(-9, 9), 0, TILE.paper, 0,
      );
    }
  }

  /** hot dust puff on floor (footfalls, knockdowns) */
  dust(x: number, z: number, n: number, size = 0.35, power = 1): void {
    for (let i = 0; i < n; i++) {
      const a = this.rr(0, 6.283);
      const s = this.rr(0.3, 1.1) * power;
      this.emit(x, 0.05, z, Math.cos(a) * s, this.rr(0.1, 0.5), Math.sin(a) * s, this.rr(0.5, 0.9), size * 0.5, size * 1.6, 0.5, 0.48, 0.45, 0.4, 0.4, 0.38, 0.36, 0, -0.1, 2.0, this.rr(-1, 1), 0, TILE.dust, 0);
    }
  }
}
