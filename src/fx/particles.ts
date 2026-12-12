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
import { DECAL, FloorDecals } from './decals';

/**
 * One GPU particle system for the whole fight (DESIGN 11: all particles in 1-2 draw calls): a single instanced quad
 * mesh over a ring buffer. Motion is evaluated analytically in the vertex shader from the spawn data (position,
 * velocity, drag, gravity, spin, size/colour over life), so the CPU only writes a record when a particle is born and
 * nothing is iterated per frame. One shared procedural atlas, premultiplied-alpha blending with an additive mix.
 */
export const TILE = { glow: 0, dot: 1, smoke: 2, streak: 3, ring: 4, flare: 5, chip: 6, paper: 7, flame: 8, dust: 9, smoke2: 10, steam: 11, drop: 12, burst: 13, lick: 14, wisp: 15 } as const;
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
varying float vK;
varying float vEr;
varying vec2 vLoc;
float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main(){
  float t = uTime - aLife.x;
  float k = t / aLife.y;
  if (t < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec4(0.0); vUv = vec2(0.0); vAdd = 0.0; vK = 1.0; vEr = 0.0; vLoc = vec2(0.0); return; }
  float drag = max(aMisc.y, 0.0005);
  float f = (1.0 - exp(-drag * t)) / drag;
  vec3 p = aPos + aVel * f;
  float grav = aMisc.x * (1.0 - 0.6 * min(drag, 1.0));
  p.y -= 0.5 * grav * t * t;
  float floorY = uFloor + 0.012;
  float bounceFlag = step(1.5, aExtra.y);
  float addv = aExtra.y - 2.0 * bounceFlag;
  float vyNow = aVel.y * exp(-drag * t) - aMisc.x * t;
  if (bounceFlag > 0.5 && grav > 0.5) {
    // two analytic bounces off the floor (restitution .42, then .45 of that), sliding slows after the first hit
    float y0 = aPos.y - floorY;
    float vy = aVel.y;
    float t0 = (vy + sqrt(max(vy * vy + 2.0 * grav * max(y0, 0.0), 0.0))) / grav;
    if (t > t0) {
      float vOut = (grav * t0 - vy) * 0.42;
      float tau = t - t0;
      float t1 = 2.0 * vOut / grav;
      float h = 0.0;
      vyNow = vOut - grav * tau;
      if (tau >= t1) {
        float tau2 = tau - t1;
        float vOut2 = vOut * 0.45;
        float t2 = 2.0 * vOut2 / grav;
        h = tau2 < t2 ? vOut2 * tau2 - 0.5 * grav * tau2 * tau2 : 0.0;
        vyNow = tau2 < t2 ? vOut2 - grav * tau2 : 0.0;
      } else h = vOut * tau - 0.5 * grav * tau * tau;
      float f0 = (1.0 - exp(-drag * t0)) / drag;
      p.xz = aPos.xz + aVel.xz * (f0 + (f - f0) * 0.5);
      p.y = floorY + h;
    }
  }
  float ease = 1.0 - (1.0 - k) * (1.0 - k);
  float size = mix(aLife.z, aLife.w, ease);
  int tileI = int(aExtra.x + 0.5);
  bool softTile = ((53004 >> tileI) & 1) == 1;   // smoke, flame, dust, steam, lick, wisp: noise-eroded sprites
  bool stretchTile = ((3076 >> tileI) & 1) == 1;  // smoke A/B, steam
  bool plumeTile = ((1028 >> tileI) & 1) == 1;    // smoke A/B: dark-cored plumes
  // soft smoke: a big opaque billboard centred on the floor would be cut by it in a hard line, so lift smoke / dust / steam sprites by a third of
  // their size (their faded rim then ends above the floor) and let them thin out over the last bit of the lift
  if (addv < 0.5 && aMisc.w < 0.5 && bounceFlag < 0.5) p.y = max(p.y, floorY + min(size * 0.34, 0.26));
  if (p.y < floorY) p.y = floorY;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec2 q = position.xy;
  if (aMisc.w > 0.5) {
    vec3 v = vec3(aVel.x * exp(-drag * t), vyNow, aVel.z * exp(-drag * t));
    vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz;
    float l = length(vv.xy);
    vec2 d = l > 1e-4 ? vv.xy / l : vec2(1.0, 0.0);
    float len = size * aMisc.w * clamp(length(v) * 0.12, 0.35, 1.6);
    q = mat2(d.x, d.y, -d.y, d.x) * (q * vec2(len, size));
  } else {
    float h1 = hash(aPos + aVel);
    float a = aMisc.z * t + h1 * 6.2831;
    if (softTile) {
      // soft sprites keep their baked light / flame tip roughly upright, are mirrored at random and grow taller (rising, stretching) as they age
      a = aMisc.z * t * 0.5 + (h1 - 0.5) * 1.3;
      q.x *= h1 > 0.5 ? -1.0 : 1.0;
    }
    float c = cos(a), s = sin(a);
    q = mat2(c, s, -s, c) * q * size;
    // plumes stretch with their rise speed on top of ageing (a fast jet draws out into a column, a lazy wisp stays a puff)
    if (softTile) q.y *= 1.0 + (stretchTile ? 0.95 : 0.35) * k + (plumeTile ? clamp(vyNow * 0.2, 0.0, 0.5) : 0.0);
  }
  float depth = -mv.z;
  mv.xy += q;
  gl_Position = projectionMatrix * mv;
  float tile = aExtra.x;
  vec2 cell = vec2(mod(tile, 4.0), 3.0 - floor(tile / 4.0)); // canvas rows run top-down, the texture is flipped
  vUv = (cell + position.xy + 0.5) * 0.25;
  float fadeIn = smoothstep(0.0, 0.05, k);
  float fadeOut = 1.0 - smoothstep(0.5, 1.0, k);
  // hot streaks cool fast at first (white -> orange) and then glow a long dim red; they also flicker like real sparks
  bool hotStreak = aMisc.w > 0.5 && addv > 0.5;
  float ck = hotStreak ? 1.0 - pow(1.0 - k, 2.2) : k;
  vCol = mix(aCol0, aCol1, ck);
  if (hotStreak) vCol.rgb *= 0.72 + 0.56 * hash(vec3(aPos.x * 7.0, aVel.y, floor(t * 45.0)));
  vCol.a *= fadeIn * fadeOut;
  // soft opaque sprites that come close to the lens or cover a big part of the screen dissolve instead of becoming a grey wall (also saves fill rate)
  if (softTile && addv < 0.3) {
    float frac = size * projectionMatrix[1][1] * 0.5 / max(depth, 0.05);
    vCol.a *= (1.0 - smoothstep(0.26, 0.55, frac)) * smoothstep(0.35, 1.4, depth);
  }
  vAdd = addv;
  vK = k;
  vEr = softTile ? (plumeTile ? 2.0 : 1.0) : 0.0;
  vLoc = position.xy;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
varying float vAdd;
varying float vK;
varying float vEr;
varying vec2 vLoc;
void main(){
  vec4 tx = texture2D(uMap, vUv);
  float ta = tx.a;
  // noise erosion: the sprite's own noise is eaten away as it ages, so smoke and fire dissolve in ragged tatters instead of fading as a ball
  if (vEr > 1.5) ta = pow(ta, 0.6); // fill the baked interior holes: plumes are dense bodies, only the rim is ragged
  if (vEr > 0.5) { float e = vK * 0.7; ta = smoothstep(e, e + (vEr > 1.5 ? 0.45 : 0.2), ta) * ta; }
  float a = ta * vCol.a;
  if (a < 0.004) discard;
  vec3 c = tx.rgb * vCol.rgb;
  // plumes: dense, dark core with a lighter, thinner rim (self-shadowed volume); the rim is also what erodes first
  if (vEr > 1.5) {
    float rr = length(vLoc) * 2.0;
    c *= 1.0 - 0.5 * (1.0 - smoothstep(0.05, 0.8, rr)) * (1.0 - vK * 0.4);
    a *= 0.55 + 0.45 * (1.0 - smoothstep(0.55, 1.0, rr));
  }
  // hue-preserving HDR cap: the brightest channel may not pass CAP, so hot cores stay coloured instead of blooming to white
  float m = max(c.r, max(c.g, c.b));
  c *= min(1.0, 1.75 / max(m, 1e-4));
  gl_FragColor = vec4(c * a, a * (1.0 - vAdd));
}`;


// ---- procedural noise tiles ------------------------------------------------------------------------------------------------
function ihash(x: number, y: number, sd: number): number {
  let h = (x * 374761393 + y * 668265263 + sd * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, sd: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = ihash(xi, yi, sd), b = ihash(xi + 1, yi, sd), c = ihash(xi, yi + 1, sd), d = ihash(xi + 1, yi + 1, sd);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, sd: number, oct = 4): number {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x, y, sd + i * 17);
    n += a;
    x = x * 2.03 + 11.7;
    y = y * 2.03 + 5.3;
    a *= 0.5;
  }
  return s / n;
}
const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * paint one atlas cell per pixel. `fn(u, v)` gets u,v in -1..1 (v up) and returns [brightness 0..1, alpha 0..1]; the brightness is baked
 * self-shadowing, the particle colour tints it. Nothing may touch the cell edge.
 */
function paintCell(g: CanvasRenderingContext2D, S: number, ox: number, oy: number, fn: (u: number, v: number) => [number, number]): void {
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const u = ((px + 0.5) / S) * 2 - 1, v = 1 - ((py + 0.5) / S) * 2;
      const edge = 1 - sstep(0.8, 0.99, Math.max(Math.abs(u), Math.abs(v)));
      const [l, a] = fn(u, v);
      const o = (py * S + px) * 4;
      const al = Math.max(0, Math.min(1, a * edge));
      const lv = Math.round(255 * Math.max(0, Math.min(1, l)));
      d[o] = d[o + 1] = d[o + 2] = lv;
      d[o + 3] = Math.round(al * 255);
    }
  }
  g.putImageData(img, ox, oy);
}

/** a billowing puff with a ragged, domain-warped silhouette: feathery edge, interior holes and baked top-lit shading */
function smokeFn(sd: number, ax: number, ay: number, fill: number, freq: number, cap = 1): (u: number, v: number) => [number, number] {
  return (u, v) => {
    const wx = fbm(u * 1.5 + sd, v * 1.5, sd, 3) - 0.5, wy = fbm(u * 1.5, v * 1.5 + sd * 2, sd + 5, 3) - 0.5;
    const n = fbm(u * freq + wx * 1.6 + sd, v * freq + wy * 1.6, sd + 9, 5);
    const r = Math.hypot(u * ax, v * ay) + (n - 0.5) * 0.55;
    const body = 1 - sstep(0.12, 0.92, r);
    const al = sstep(0.05, 0.75, body * (0.3 + fill * n));
    const lit = sstep(0.28, 0.72, fbm(u * freq * 0.8 + 3.1, v * freq * 0.8 - sd, sd + 21, 3));
    // deep creases between the billows (0.3) up to lit crowns (1.0), a little lighter toward the top
    // `cap` scales the baked brightness (night-fight smoke tiles stay <= 0.35 linear so a plume never reads as a pale wall)
    return [Math.min(1, (0.3 + 0.7 * lit) * (0.8 + 0.2 * al) + 0.12 * v) * cap, Math.min(1, al * 1.25)];
  };
}
/** a tongue along +x (root at the left, tip at the right) with a wavering centre line and eroded edge: flame / smoke streamer */
function tongueFn(sd: number, rootW: number, hot: boolean): (u: number, v: number) => [number, number] {
  return (u, v) => {
    const k = (u + 0.92) / 1.84; // 0 root .. 1 tip
    if (k < 0 || k > 1) return [0, 0];
    const cl = (fbm(u * 1.8 + sd, sd, sd, 3) - 0.5) * 0.5 * k;
    const w = rootW * Math.pow(Math.sin(Math.PI * Math.pow(k, 0.62)), 0.85) * (1 - 0.35 * k) + 0.02;
    const n = fbm(u * 3.2 + sd, v * 3.2, sd + 3, 4);
    const d = Math.abs(v - cl) / w + (n - 0.5) * 0.9;
    const al = sstep(1.0, 0.25, d);
    const core = hot ? 1 - sstep(0, 0.8, d) : 0.5 + 0.5 * n;
    return [hot ? 0.38 + 0.62 * core * (1 - 0.35 * k) : (0.45 + 0.55 * core), Math.min(1, al * (hot ? 1.1 : 1.2))];
  };
}
/** an upright teardrop flame with a licking, eroded edge and a bright core that sits low */
function flameFn(sd: number): (u: number, v: number) => [number, number] {
  return (u, v) => {
    const k = (v + 0.85) / 1.75; // 0 base .. 1 tip
    if (k < 0 || k > 1) return [0, 0];
    const sway = (fbm(v * 2 + sd, sd, sd, 3) - 0.5) * 0.3 * k;
    const w = 0.55 * Math.pow(Math.sin(Math.PI * Math.pow(k, 0.7)), 0.8) * (1 - 0.45 * k) + 0.03;
    const n = fbm(u * 3 + sd, v * 3 - sd, sd + 4, 4);
    const d = Math.abs(u - sway) / w + (n - 0.5) * 0.85;
    const al = sstep(1.0, 0.3, d);
    const core = (1 - sstep(0, 0.8, d)) * (1 - sstep(0.1, 0.9, k));
    return [0.4 + 0.6 * core, Math.min(1, al * 1.15)];
  };
}

let atlas: CanvasTexture | null = null;
function buildAtlas(): CanvasTexture {
  if (atlas) return atlas;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S * 4;
  const g = c.getContext('2d')!;
  let seed = 7;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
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
  cell(0, (x, y) => radial(x, y, S / 2, [[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.78)'], [0.5, 'rgba(255,255,255,0.22)'], [0.8, 'rgba(255,255,255,0.04)'], [1, 'rgba(255,255,255,0)']]));
  // dot
  cell(1, (x, y) => radial(x, y, S / 2, [[0, 'rgba(255,255,255,1)'], [0.55, 'rgba(255,255,255,0.97)'], [0.85, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']]));
  // smoke puff A and B (different shapes so a plume does not repeat), steam wisp
  paintCell(g, S, 2 * S, 0, smokeFn(2.1, 1.0, 1.05, 1.35, 2.6, 0.35));
  paintCell(g, S, 2 * S, 2 * S, smokeFn(7.7, 0.95, 1.0, 1.3, 3.0, 0.35));
  paintCell(g, S, 3 * S, 2 * S, smokeFn(4.4, 0.8, 1.0, 1.05, 3.6));
  paintCell(g, S, 0 * S, 2 * S, flameFn(3.3));
  paintCell(g, S, 1 * S, 2 * S, smokeFn(9.2, 1.15, 1.5, 1.1, 3.0));
  paintCell(g, S, 2 * S, 3 * S, tongueFn(5.1, 0.34, true));
  paintCell(g, S, 3 * S, 3 * S, tongueFn(8.8, 0.46, false));
  // streak (long axis = x): hot white head at the front, thin tail fading to nothing
  cell(3, (x, y) => {
    const gr = g.createLinearGradient(x - S / 2, y, x + S / 2, y);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    gr.addColorStop(0.85, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0.7)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x - S / 2, y);
    g.quadraticCurveTo(x + S * 0.05, y - S * 0.14, x + S * 0.5, y);
    g.quadraticCurveTo(x + S * 0.05, y + S * 0.14, x - S / 2, y);
    g.fill();
    radial(x + S * 0.38, y, S * 0.17, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
  });
  // shock ring: crisp bright rim with a soft inner and outer falloff
  cell(4, (x, y) => radial(x, y, S / 2, [[0, 'rgba(255,255,255,0)'], [0.6, 'rgba(255,255,255,0)'], [0.74, 'rgba(255,255,255,0.18)'], [0.84, 'rgba(255,255,255,1)'], [0.89, 'rgba(255,255,255,0.8)'], [0.96, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]));
  // flare: hot core, long thin cross, short diagonals
  cell(5, (x, y) => {
    radial(x, y, S / 2, [[0, 'rgba(255,255,255,1)'], [0.12, 'rgba(255,255,255,0.8)'], [0.3, 'rgba(255,255,255,0.2)'], [0.6, 'rgba(255,255,255,0.04)'], [1, 'rgba(255,255,255,0)']]);
    const ray = (ang: number, len: number, w: number): void => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      const gr = g.createLinearGradient(-len, 0, len, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(-len, 0);
      g.quadraticCurveTo(0, -w, len, 0);
      g.quadraticCurveTo(0, w, -len, 0);
      g.fill();
      g.restore();
    };
    ray(0, S * 0.5, S * 0.07);
    ray(Math.PI / 2, S * 0.5, S * 0.07);
    ray(Math.PI / 4, S * 0.3, S * 0.035);
    ray(-Math.PI / 4, S * 0.3, S * 0.035);
  });
  // chip: a faceted shard (varied grey so it catches light like cut metal)
  cell(6, (x, y) => {
    const pts: Array<[number, number]> = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const an = (i / n) * 6.283 + rnd() * 0.5;
      const rr = S * (0.2 + rnd() * 0.16);
      pts.push([x + Math.cos(an) * rr * 1.2, y + Math.sin(an) * rr * 0.8]);
    }
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    pts.forEach((pt, i) => (i ? g.lineTo(pt[0], pt[1]) : g.moveTo(pt[0], pt[1])));
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(120,120,120,1)';
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    g.lineTo(pts[2][0], pts[2][1]);
    g.lineTo(pts[4][0], pts[4][1]);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(190,190,190,1)';
    g.beginPath();
    g.moveTo(pts[1][0], pts[1][1]);
    g.lineTo(pts[2][0], pts[2][1]);
    g.lineTo(x, y);
    g.closePath();
    g.fill();
  });
  // paper (confetti rect)
  cell(7, (x, y) => {
    g.fillStyle = 'rgba(255,255,255,1)';
    g.fillRect(x - S * 0.4, y - S * 0.18, S * 0.8, S * 0.36);
  });
  // dust

  // teardrop (fat head toward +x so it follows the velocity)
  cell(12, (x, y) => {
    g.fillStyle = 'rgba(255,255,255,1)';
    g.beginPath();
    g.moveTo(x - S * 0.5, y);
    g.bezierCurveTo(x - S * 0.1, y - S * 0.02, x + S * 0.02, y - S * 0.2, x + S * 0.26, y - S * 0.2);
    g.arc(x + S * 0.26, y, S * 0.2, -Math.PI / 2, Math.PI / 2);
    g.bezierCurveTo(x + S * 0.02, y + S * 0.2, x - S * 0.1, y + S * 0.02, x - S * 0.5, y);
    g.fill();
    // wet highlight
    radial(x + S * 0.32, y - S * 0.08, S * 0.09, [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);
  });
  // starburst: thin rays out of a hot centre (the impact flash)
  cell(13, (x, y) => {
    g.save();
    g.translate(x, y);
    const rays = 14;
    for (let i = 0; i < rays; i++) {
      const an = (i / rays) * 6.283 + rnd() * 0.18;
      const len = S * (0.26 + rnd() * 0.24);
      const w = S * (0.012 + rnd() * 0.022);
      g.save();
      g.rotate(an);
      const gr = g.createLinearGradient(0, 0, len, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, -w);
      g.lineTo(len, 0);
      g.lineTo(0, w);
      g.fill();
      g.restore();
    }
    g.restore();
    radial(x, y, S * 0.3, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.55)'], [1, 'rgba(255,255,255,0)']]);
  });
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
  /** floor decals (oil puddles, glowing scuffs, light pools): one extra instanced draw call, child of the particle mesh */
  readonly decals: FloorDecals;
  /** effect density of this tier (the low tier keeps the readable core of every effect and drops the extras) */
  private readonly kd: number;
  private readonly floorY: number;
  private head = 0;
  private total = 0;
  private dirty = false;
  private clock = 0;
  /** spawn delay for the next emit() calls (a splash born at the moment a drop lands) */
  private delay = 0;
  private seed = 1234567;

  constructor(capacity = 900, floorY = 0.02) {
    this.capacity = capacity;
    this.floorY = floorY + 0.012;
    this.kd = capacity <= 800 ? 0.6 : capacity <= 1050 ? 0.85 : 1;
    this.decals = new FloorDecals(capacity <= 800 ? 20 : capacity <= 1050 ? 30 : 40, floorY);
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
    this.mesh.add(this.decals.mesh);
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
    this.decals.setTime(t);
  }

  /** upload newly spawned particles (once per frame, after all emitters ran) */
  flush(): void {
    if (this.dirty) {
      this.aPos.needsUpdate = this.aVel.needsUpdate = this.aLife.needsUpdate = true;
      this.aCol0.needsUpdate = this.aCol1.needsUpdate = this.aMisc.needsUpdate = this.aExtra.needsUpdate = true;
      this.dirty = false;
    }
    this.geo.instanceCount = Math.min(this.total, this.capacity);
    this.decals.flush();
  }

  clear(): void {
    this.aLife.array.fill(0);
    for (let i = 0; i < this.capacity; i++) this.aLife.array[i * 4 + 1] = 1e-3;
    this.total = 0;
    this.head = 0;
    this.dirty = true;
    this.decals.clear();
  }

  dispose(): void {
    this.decals.dispose();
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
    gravity: number, drag: number, spin: number, stretch: number, tile: Tile, additive: number, bounce = 0,
  ): void {
    const i = this.head;
    this.head = (this.head + 1) % this.capacity;
    this.total++;
    const t = this.clock + this.delay;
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
    e2[i * 2] = tile; e2[i * 2 + 1] = additive + 2 * bounce;
    this.dirty = true;
  }

  // ---- presets ---------------------------------------------------------------------------------------

  /**
   * where (xz) and when (s after now) a bouncing particle first touches the floor, mirroring the vertex shader's maths.
   * Returns the landing time or -1 (never within `life`, or no gravity); the point is left in `land`.
   */
  private readonly land = { x: 0, z: 0 };
  private landing(x: number, y: number, z: number, vx: number, vy: number, vz: number, grav: number, drag: number, life: number): number {
    const gE = grav * (1 - 0.6 * Math.min(drag, 1));
    if (gE <= 0.5) return -1;
    const y0 = y - this.floorY;
    const t0 = (vy + Math.sqrt(Math.max(vy * vy + 2 * gE * Math.max(y0, 0), 0))) / gE;
    if (!(t0 > 0) || t0 > life * 0.85) return -1;
    const f = (1 - Math.exp(-drag * t0)) / drag;
    this.land.x = x + vx * f;
    this.land.z = z + vz * f;
    // only inside the ring (the arena is centred on the origin, the wall apothem is 4.9)
    return this.land.x * this.land.x + this.land.z * this.land.z < 4.6 * 4.6 ? t0 : -1;
  }

  /** an oil puddle that appears where a drop lands `delay` seconds from now */
  oilSpot(x: number, z: number, size: number, delay = 0): void {
    this.decals.add(DECAL.oil, x, z, size, this.clock + delay, 55);
  }

  /** a hot scuff: soot mark with a glowing core that cools, along a heading */
  scuff(x: number, z: number, size: number, heading: number, delay = 0, r = 2.4, g = 0.95, b = 0.25): void {
    this.decals.addDirected(DECAL.scorch, x, z, size, this.clock + delay, 12, heading, r, g, b);
  }

  /** a web of fissures with a dark crater (the quake stomp): the cracks glow `r,g,b` for a moment and stay as scars for `life` s */
  crack(x: number, z: number, radius: number, life = 9, r = 2.2, g = 0.8, b = 0.25): void {
    if (x * x + z * z > 5.6 * 5.6) return;
    this.decals.add(DECAL.crack, x, z, radius, this.clock, life, r, g, b, 1);
  }

  /** the floor lights up under a flash for an instant */
  floorLight(x: number, z: number, radius: number, strength: number, r: number, g: number, b: number, life = 0.22): void {
    if (x * x + z * z > 5.2 * 5.2) return;
    this.decals.add(DECAL.pool, x, z, radius, this.clock, life, r, g, b, strength);
  }

  /** a spray of hot sparks along (dx,dy,dz) with spread: white-hot streaks that cool to orange then dim red, bounce on the floor and leave glowing scuffs */
  sparks(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, power: number, r = 2.6, g = 1.35, b = 0.45): void {
    n = Math.max(1, Math.round(n * this.kd));
    const cold = b > r;
    // white-hot at birth, the base colour as it cools, then a dim ember red (or a faint blue for arcs)
    const hr = cold ? r * 0.5 + 0.55 : r * 0.5 + 1.2, hg = cold ? g * 0.5 + 0.8 : g * 0.5 + 0.8, hb = cold ? b * 0.7 + 0.5 : b * 0.5 + 0.35;
    const cr = cold ? r * 0.35 : r * 0.62, cg = cold ? g * 0.5 : g * 0.17, cb = cold ? b * 0.75 : b * 0.05;
    let scuffs = 0;
    for (let i = 0; i < n; i++) {
      const sp = power * this.rr(0.45, 1.25);
      const vx = dx * sp + this.rr(-1, 1) * power * 0.55;
      const vy = dy * sp + this.rr(-0.2, 1) * power * 0.55;
      const vz = dz * sp + this.rr(-1, 1) * power * 0.55;
      const q = this.rnd();
      if (q < 0.2) {
        // ember: slower, fatter, glows orange then red, bounces and lingers
        this.emit(x, y, z, vx * 0.5, vy * 0.6 + 0.6, vz * 0.5, this.rr(0.9, 1.7), 0.11, 0.04, hr * 0.8, hg * 0.55, hb * 0.3, 1, cr * 0.6, cg * 0.5, 0, 0.85, 7.5, 0.8, 0, 2.0, TILE.streak, 1, 1);
      } else if (q < 0.45) {
        // hero spark: faster, longer, thinner, brief
        this.emit(x, y, z, vx * 1.25, vy * 1.2, vz * 1.25, this.rr(0.28, 0.55), 0.12, 0.03, hr, hg, hb, 1, cr, cg, cb, 0.9, 9.8, 0.7, 0, 5.2, TILE.streak, 1, 1);
      } else {
        const life = this.rr(0.3, 0.85);
        this.emit(x, y, z, vx, vy, vz, life, 0.14, 0.045, hr, hg, hb, 1, cr, cg, cb, 0.9, 9.8, 0.9, 0, 3.2, TILE.streak, 1, 1);
        if (!cold && scuffs < 2 && n >= 5 && this.rnd() < 0.3) {
          const t0 = this.landing(x, y, z, vx, vy, vz, 9.8, 0.9, life);
          if (t0 > 0) {
            this.scuff(this.land.x, this.land.z, 0.07 + 0.06 * this.rnd(), Math.atan2(vz, vx), t0, r, g * 0.8, b);
            scuffs++;
          }
        }
      }
    }
  }

  /** a jet of steam / hot vapour from a damaged joint along (dx,dy,dz): pale, fast, billowing */
  steam(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, speed = 1.6, size = 0.22): void {
    n = Math.max(1, Math.round(n * 0.6));
    for (let i = 0; i < n; i++) {
      const sp = speed * this.rr(0.6, 1.2);
      this.emit(
        x + this.rr(-0.02, 0.02), y, z + this.rr(-0.02, 0.02),
        dx * sp + this.rr(-0.25, 0.25), dy * sp + this.rr(0.1, 0.5), dz * sp + this.rr(-0.25, 0.25),
        this.rr(0.6, 1.1), size * 0.3, size * 1.8, 0.55, 0.55, 0.56, 0.35, 0.4, 0.4, 0.42, 0,
        -0.45, 1.6, this.rr(-1.2, 1.2), 0, TILE.steam, 0,
      );
    }
  }

  /** oil / coolant drops falling from a wound: teardrops that each leave a small glossy spot where they land */
  drip(x: number, y: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const px = x + this.rr(-0.03, 0.03), pz = z + this.rr(-0.03, 0.03);
      const vx = this.rr(-0.15, 0.15), vy = this.rr(-0.1, 0.1), vz = this.rr(-0.15, 0.15);
      let life = this.rr(0.5, 0.9);
      const t0 = this.landing(px, y, pz, vx, vy, vz, 9.8, 0.1, life * 1.6);
      // the drop ends where it lands: a glossy spot appears there and a few droplets jump
      if (t0 > 0) life = t0 + 0.02;
      this.emit(px, y, pz, vx, vy, vz, life, 0.06, 0.05, 0.1, 0.07, 0.035, 0.95, 0.05, 0.035, 0.02, 0.9, 9.8, 0.1, 0, 2.6, TILE.drop, 0, 1);
      if (t0 > 0) {
        this.splash(this.land.x, this.land.z, t0);
        if (this.rnd() < 0.7) this.oilSpot(this.land.x, this.land.z, 0.07 + 0.06 * this.rnd(), t0);
      }
    }
  }

  /** a tiny oil splash on the floor `delay` s from now */
  private splash(x: number, z: number, delay: number): void {
    this.delay = delay;
    for (let j = 0; j < 3; j++) {
      const a = this.rr(0, 6.283), s = this.rr(0.2, 0.7);
      this.emit(x, this.floorY, z, Math.cos(a) * s, this.rr(0.8, 1.6), Math.sin(a) * s, 0.28, 0.03, 0.02, 0.1, 0.07, 0.04, 0.9, 0.05, 0.035, 0.02, 0.6, 9.8, 0.2, 0, 1.4, TILE.dot, 0, 0);
    }
    this.delay = 0;
  }

  /** a short flickering glow at a wound (orange-white): re-emitted a few times a second for heat shimmer */
  glow(x: number, y: number, z: number, size = 0.3, r = 2.4, g = 0.9, b = 0.2): void {
    this.emit(x, y, z, 0, 0, 0, 0.16, size * 0.7, size, r, g, b, 0.85, r * 0.6, g * 0.3, b * 0.1, 0, 0, 0, 0, 0, TILE.glow, 1);
    if (this.kd > 0.7) this.emit(x, y, z, 0, 0, 0, 0.1, size * 0.25, size * 0.4, r * 0.6 + 1.2, g * 0.6 + 1.2, b + 1.0, 0.9, r, g, b, 0, 0, 0, 0, 0, TILE.glow, 1);
  }

  /**
   * the contact flash: a hot white core, a starburst of rays, a crisp shock ring, a soft glow that lights the air, radial spikes,
   * and a brief light pool on the floor under the hit
   */
  impactFlash(x: number, y: number, z: number, size: number, r = 1.5, g = 1.2, b = 0.8): void {
    // white-hot core (very short)
    this.emit(x, y, z, 0, 0, 0, 0.085, size * 0.5, size * 0.95, r * 0.7 + 0.55, g * 0.7 + 0.5, b * 0.7 + 0.4, 0.95, r, g * 0.8, b * 0.5, 0, 0, 0, 0, 0, TILE.flare, 1);
    // starburst rays, tinted
    this.emit(x, y, z, 0, 0, 0, 0.14, size * 0.9, size * 1.9, r * 1.1, g * 0.95, b * 0.7, 0.95, r * 0.5, g * 0.35, b * 0.2, 0, 0, 0, this.rr(-0.6, 0.6), 0, TILE.burst, 1);
    // crisp shock ring
    this.emit(x, y, z, 0, 0, 0, 0.17, size * 0.25, size * 1.2, r * 0.9, g * 0.8, b * 0.6, 0.8, r * 0.3, g * 0.22, b * 0.15, 0, 0, 0, 0, 0, TILE.ring, 1);
    // soft halo that lights the surroundings
    this.emit(x, y, z, 0, 0, 0, 0.2, size * 0.9, size * 1.9, r * 0.55, g * 0.4, b * 0.22, 0.3, r * 0.2, g * 0.12, b * 0.06, 0, 0, 0, 0, 0, TILE.glow, 1);
    if (this.kd > 0.7) {
      // radial spikes: a handful of very fast, very short streaks
      const k = this.kd > 0.9 ? 7 : 4;
      for (let i = 0; i < k; i++) {
        const a = this.rr(0, 6.283), e = this.rr(-0.6, 0.9), ce = Math.sqrt(1 - e * e);
        const sp = size * this.rr(9, 15);
        this.emit(x, y, z, Math.cos(a) * ce * sp, e * sp, Math.sin(a) * ce * sp, this.rr(0.07, 0.13), size * 0.18, size * 0.06, r * 0.4 + 1.8, g * 0.4 + 1.5, b * 0.4 + 1.0, 1, r, g * 0.4, b * 0.15, 0, 0, 3.5, 0, 5.5, TILE.streak, 1);
      }
    }
    this.floorLight(x, z, size * 2.4, Math.max(0.12, 0.62 - y * 0.2) * Math.min(1.3, size), r * 0.8 + 0.3, g * 0.6 + 0.2, b * 0.4 + 0.1);
  }

  /**
   * smoke plumes: a few very big, sparse, dark, long-lived sprites (the shader erodes their rim, stretches them with their rise and fades the
   * ones that crowd the lens). Callers still pass the legacy puff size / count / darkness: size is scaled up x2.3 (0.35 -> 0.8 m), the count
   * is x0.7 (0.28 of n) so overdraw stays roughly flat on the dark, thin sprites, and `dark` is scaled to 0.44 (0.18 -> 0.08)
   */
  smoke(x: number, y: number, z: number, n: number, size = 0.35, life = 1.2, rise = 0.9, dark = 0.18, vx = 0, vz = 0): void {
    const m = n * 0.4 * 0.9 * (this.kd < 0.7 ? 0.8 : 1);
    const cnt = Math.floor(m) + (this.rnd() < m - Math.floor(m) ? 1 : 0);
    size *= 2.3;
    dark *= 0.6;
    for (let i = 0; i < cnt; i++) {
      // freshly vented smoke is a touch warm and charcoal; it cools to soot grey while it climbs and thins out
      const b = dark * this.rr(0.5, 0.7) + 0.02;
      this.emit(
        x + this.rr(-0.08, 0.08), y, z + this.rr(-0.08, 0.08),
        vx + this.rr(-0.18, 0.18), rise * this.rr(0.65, 1.2), vz + this.rr(-0.18, 0.18),
        life * this.rr(1.25, 1.9), size * 0.9, size * 3.2, b * 1.18, b * 1.0, b * 0.88, 0.82, b * 0.6, b * 0.58, b * 0.56, 0.5,
        -0.7, 0.9, this.rr(-0.6, 0.6), 0, this.rnd() < 0.5 ? TILE.smoke : TILE.smoke2, 0,
      );
    }
  }

  /** dark oil spurting from a stump: thick drops and ribbons that land as glossy puddles */
  oil(x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number): void {
    let pools = 0;
    n = Math.max(2, Math.round(n * (this.kd < 0.7 ? 0.7 : 1)));
    for (let i = 0; i < n; i++) {
      const sp = this.rr(1.2, 3.4);
      const vx = dx * sp + this.rr(-0.6, 0.6), vy = dy * sp + this.rr(0.4, 2.2), vz = dz * sp + this.rr(-0.6, 0.6);
      let life = this.rr(0.55, 1.2);
      const ribbon = this.rnd() < 0.35;
      const t0 = this.landing(x, y, z, vx, vy, vz, 9.8, 0.4, life * 1.5);
      if (t0 > 0) life = t0 + 0.02;
      this.emit(x, y, z, vx, vy, vz, life, ribbon ? 0.085 : 0.075, 0.04, 0.05, 0.035, 0.02, 0.95, 0.03, 0.02, 0.01, 0, 9.8, 0.4, 0, ribbon ? 2.8 : 1.6, ribbon ? TILE.drop : TILE.dot, 0, 1);
      if (t0 > 0 && pools < 6) {
        this.splash(this.land.x, this.land.z, t0);
        if (this.rnd() < 0.5) this.oilSpot(this.land.x, this.land.z, 0.12 + 0.16 * this.rnd(), t0);
        pools++;
      }
    }
  }

  /** hot metal chips / debris pieces: glow orange at first, then cool to bare metal; they bounce on the floor */
  chips(x: number, y: number, z: number, n: number, power: number, r = 0.45, g = 0.42, b = 0.4): void {
    n = Math.max(1, Math.round(n * (this.kd < 0.7 ? 0.7 : 1)));
    for (let i = 0; i < n; i++) {
      this.emit(
        x, y, z, this.rr(-1, 1) * power, this.rr(0.3, 1.2) * power, this.rr(-1, 1) * power,
        this.rr(0.6, 1.3), 0.075, 0.06, r + 1.3, g + 0.55, b + 0.12, 1, r * 0.8, g * 0.8, b * 0.8, 0.9, 12, 0.3, this.rr(-14, 14), 0, TILE.chip, 0, 1,
      );
    }
  }

  /** big reactor explosion: fireball, shock ring, embers, smoke, chips, a scorched floor */
  explosion(x: number, y: number, z: number, scale = 1): void {
    const kd = this.kd < 0.7 ? 0.75 : 1;
    this.emit(x, y, z, 0, 0, 0, 0.16, 1.1 * scale, 3.0 * scale, 3.4, 3.0, 2.4, 1, 2.2, 1.1, 0.4, 0, 0, 0, 0, 0, TILE.flare, 1);
    this.emit(x, y, z, 0, 0, 0, 0.3, 1.3 * scale, 4.2 * scale, 2.2, 1.5, 0.8, 0.9, 0.9, 0.4, 0.15, 0, 0, 0, this.rr(-0.5, 0.5), 0, TILE.burst, 1);
    this.emit(x, y, z, 0, 0, 0, 0.5, 0.5 * scale, 5.2 * scale, 1.8, 1.2, 0.6, 0.85, 0.7, 0.3, 0.12, 0, 0, 0, 0, 0, TILE.ring, 1);
    this.emit(x, y, z, 0, 0, 0, 0.35, 1.6 * scale, 4.0 * scale, 1.2, 0.7, 0.3, 0.45, 0.3, 0.12, 0.05, 0, 0, 0, 0, 0, TILE.glow, 1);
    for (let i = 0, nn = Math.round(16 * kd); i < nn; i++) {
      const a = this.rr(0, 6.283);
      const e = this.rr(-0.4, 1);
      const s = this.rr(1.2, 4.6) * scale;
      this.emit(x, y, z, Math.cos(a) * s * (1 - e * 0.3), e * s * 0.9 + 1.2, Math.sin(a) * s * (1 - e * 0.3), this.rr(0.5, 1.1), 0.8 * scale, 1.9 * scale, 2.6, 1.5, 0.5, 0.95, 0.6, 0.12, 0.04, 0, -0.5, 2.4, this.rr(-2, 2), 0, TILE.flame, 1);
    }
    // smoke kept light (about 40% fewer, thinner, shorter-lived puffs) so the wreck and the winner read through the blast after ~0.3 s
    for (let i = 0, nn = Math.round(4 * kd); i < nn; i++) {
      const a = this.rr(0, 6.283);
      const s = this.rr(0.6, 2.4) * scale;
      this.emit(x, y, z, Math.cos(a) * s, this.rr(0.6, 2.6) * scale, Math.sin(a) * s, this.rr(0.6, 1.1), 1.0 * scale, 3.0 * scale, 0.09, 0.07, 0.06, 0.45, 0.05, 0.05, 0.05, 0, -0.9, 1.4, this.rr(-0.8, 0.8), 0, this.rnd() < 0.5 ? TILE.smoke : TILE.smoke2, 0);
    }
    this.sparks(x, y, z, 0, 0.5, 0, 36, 7 * scale, 1.9, 1.0, 0.4);
    this.chips(x, y, z, 14, 5.5 * scale);
    this.floorLight(x, z, 3.2 * scale, 0.9, 2.2, 1.2, 0.5, 0.4);
    const n = this.kd < 0.7 ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + this.rr(-0.3, 0.3);
      this.scuff(x + Math.cos(a) * 0.5 * scale, z + Math.sin(a) * 0.5 * scale, 0.55 * scale, a, 0.05, 2.2, 0.8, 0.2);
    }
  }

  /** an electric short: a crackle of blue-white sparks and a few jagged bolts that live one flicker */
  arcs(x: number, y: number, z: number, n: number, power = 3): void {
    this.sparks(x, y, z, 0, 0.2, 0, n, power, 0.5, 1.2, 2.2);
    this.emit(x, y, z, 0, 0, 0, 0.12, 0.3, 0.7, 0.9, 1.5, 2.8, 0.9, 0.2, 0.5, 1.4, 0, 0, 0, 0, 0, TILE.flare, 1);
    this.emit(x, y, z, 0, 0, 0, 0.18, 0.5, 1.0, 0.25, 0.55, 1.3, 0.35, 0.08, 0.2, 0.5, 0, 0, 0, 0, 0, TILE.glow, 1);
    const bolts = this.kd < 0.7 ? 1 : n >= 8 ? 3 : 2;
    for (let i = 0; i < bolts; i++) {
      const a = this.rr(0, 6.283), e = this.rr(-0.5, 0.8), ce = Math.sqrt(1 - e * e);
      const L = 0.16 + power * 0.07 * this.rr(0.6, 1.2);
      this.bolt(x, y, z, x + Math.cos(a) * ce * L, y + e * L, z + Math.sin(a) * ce * L, 4, L * 0.2, 0.35, 0.8, 2.4, 0.07);
    }
  }

  /** a jagged bolt of stretched streaks: a bright white core inside a coloured glow, lives about one flicker */
  bolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, segs: number, amp: number, r: number, g: number, b: number, w = 0.1): void {
    let px = ax, py = ay, pz = az;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    for (let i = 1; i <= segs; i++) {
      const k = i / segs;
      const last = i === segs;
      const x = ax + dx * k + (last ? 0 : this.rr(-amp, amp));
      const y = ay + dy * k + (last ? 0 : this.rr(-amp, amp));
      const z = az + dz * k + (last ? 0 : this.rr(-amp, amp));
      const sx = x - px, sy = y - py, sz = z - pz;
      const L = Math.hypot(sx, sy, sz);
      if (L > 1e-4) {
        const mx = (x + px) * 0.5, my = (y + py) * 0.5, mz = (z + pz) * 0.5;
        const vx = (sx / L) * 0.03, vy = (sy / L) * 0.03, vz = (sz / L) * 0.03;
        const life = this.rr(0.06, 0.11);
        this.emit(mx, my, mz, vx, vy, vz, life, w * 1.6, w * 1.3, r, g, b, 0.8, r * 0.5, g * 0.5, b * 0.6, 0, 0, 2, 0, (L * 1.25) / (w * 1.6 * 0.35), TILE.streak, 1);
        this.emit(mx, my, mz, vx, vy, vz, life, w * 0.7, w * 0.5, 1.5, 1.0, 2.4, 1, 0.8, 0.7, 1.8, 0, 0, 2, 0, (L * 1.2) / (w * 0.7 * 0.35), TILE.streak, 1);
      }
      px = x; py = y; pz = z;
    }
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

  /**
   * victory pyro (not wired to a caller yet, call it from the KO/victory moment): two confetti cannons that pop up and fan out, a sparkler fountain and
   * a few star bursts. `scale` 1 = full; the cost is about 90 particles.
   */
  victoryBurst(x: number, z: number, scale = 1): void {
    const k = Math.max(0.4, scale) * (this.kd < 0.7 ? 0.6 : 1);
    for (let s = -1; s <= 1; s += 2) {
      const cx = x + s * 1.6;
      this.confetti(cx, 0.3, z, Math.round(22 * k), 0.15, 7.5);
      this.emit(cx, 0.3, z, 0, 0, 0, 0.18, 0.4, 1.3, 2.6, 2.0, 1.0, 0.9, 1.2, 0.7, 0.3, 0, 0, 0, 0, 0, TILE.flare, 1);
      for (let i = 0, n = Math.round(14 * k); i < n; i++) {
        this.emit(cx, 0.3, z, this.rr(-0.8, 0.8), this.rr(4, 8), this.rr(-0.8, 0.8), this.rr(0.6, 1.2), 0.1, 0.03, 2.8, 2.2, 1.2, 1, 1.4, 0.5, 0.1, 0.8, 9.8, 0.5, 0, 3.6, TILE.streak, 1, 1);
      }
    }
    for (let i = 0, n = Math.round(3 * k); i < n; i++) {
      this.emit(x + this.rr(-1.2, 1.2), 3.2 + this.rr(0, 1), z + this.rr(-0.8, 0.8), 0, 0, 0, 0.5, 0.4, 2.0, this.rr(1, 2.6), this.rr(0.8, 2), this.rr(0.4, 2.4), 0.9, 0.3, 0.2, 0.2, 0, 0, 0, this.rr(-1, 1), 0, TILE.burst, 1);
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
