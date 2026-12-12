import {
  CanvasTexture,
  Color,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { decodeLand } from './landData';
import { CITIES, DESERTS, FORESTS, ICE, POP, RANGES, STEPPE, type Blob } from './world';
import { BAKE_FRAG, BAKE_VERT } from './shaders';

export interface EarthTextures {
  /** rgb = sqrt(albedo), a = height */
  surface: Texture;
  /** r = land, g = shallow water, b = city lights, a = sea ice */
  aux: Texture;
  /** r = cloud density (tileable in u) */
  cloud: Texture;
  dispose(): void;
}

const mk = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: false })!];
};

/** soft elliptical blob in one colour channel, additive */
function blob(g: CanvasRenderingContext2D, W: number, H: number, b: Blob, ch: 'r' | 'g' | 'b', k = 1): void {
  const x = ((b.lon + 180) / 360) * W;
  const y = ((90 - b.lat) / 180) * H;
  const rx = (b.rx / 360) * W;
  const ry = (b.ry / 180) * H;
  const v = Math.round(255 * Math.min(1, b.s * k));
  const col = ch === 'r' ? `${v},0,0` : ch === 'g' ? `0,${v},0` : `0,0,${v}`;
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0, `rgba(${col},1)`);
  gr.addColorStop(0.5, `rgba(${col},0.85)`);
  gr.addColorStop(0.8, `rgba(${col},0.35)`);
  gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, 1, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function polylineBlobs(g: CanvasRenderingContext2D, W: number, H: number, pts: ReadonlyArray<readonly [number, number, number, number]>): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(d / 0.6));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const w = a[2] + (b[2] - a[2]) * t;
      blob(g, W, H, { lon: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t, rx: w * 1.2, ry: w, s: (a[3] + (b[3] - a[3]) * t) * 0.2 }, 'r');
    }
  }
  if (pts.length === 1) blob(g, W, H, { lon: pts[0][0], lat: pts[0][1], rx: pts[0][2], ry: pts[0][2], s: pts[0][3] }, 'r');
}

/**
 * Bakes the whole Earth once at boot: land polygons + hand placed biome / mountain / city data are painted into small
 * canvases, then a fullscreen noise shader turns them into a final albedo + height map, an aux map (land mask, shallow
 * water, city lights, sea ice) and a cloud map. The per-frame globe shader only samples those, so it stays cheap.
 */
export function bakeEarth(renderer: WebGLRenderer, size: number, anisotropy: number): EarthTextures {
  const W = size, H = size / 2;
  const small = Math.max(512, size / 2);
  const rings = decodeLand();

  // ---- canvas A: land mask (r), desert (g), forest (b)
  const [cA, gA] = mk(W, H);
  gA.fillStyle = '#000';
  gA.fillRect(0, 0, W, H);
  gA.fillStyle = '#f00';
  gA.beginPath();
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      const x = ((r[i] + 180) / 360) * W;
      const y = ((90 - r[i + 1]) / 180) * H;
      if (i === 0) gA.moveTo(x, y);
      else gA.lineTo(x, y);
    }
    gA.closePath();
  }
  gA.fill('evenodd');
  // coast distance proxy: land mask downsampled hard, then sampled with bilinear filtering (a cheap blur that works in every WebView)
  const [cBl, gBl] = mk(128, 64);
  gBl.imageSmoothingEnabled = true;
  gBl.imageSmoothingQuality = 'high';
  gBl.drawImage(cA, 0, 0, W, H, 0, 0, 256, 128);
  const [cCoast, gCoast] = mk(128, 64);
  gCoast.imageSmoothingEnabled = true;
  gCoast.imageSmoothingQuality = 'high';
  gCoast.drawImage(cBl, 0, 0, 256, 128, 0, 0, 128, 64);
  void gBl;
  gA.globalCompositeOperation = 'lighter';
  for (const d of DESERTS) blob(gA, W, H, d, 'g');
  for (const f of FORESTS) blob(gA, W, H, f, 'b');

  // ---- canvas B (low res): mountains (r), ice (g), steppe (b)
  const [cB, gB] = mk(small, small / 2);
  gB.fillStyle = '#000';
  gB.fillRect(0, 0, small, small / 2);
  gB.globalCompositeOperation = 'lighter';
  for (const r of RANGES) polylineBlobs(gB, small, small / 2, r);
  for (const i of ICE) blob(gB, small, small / 2, i, 'g');
  for (const s of STEPPE) blob(gB, small, small / 2, s, 'b');

  // ---- canvas C: city lights (r), population haze (b)
  const [cC, gC] = mk(W, H);
  gC.fillStyle = '#000';
  gC.fillRect(0, 0, W, H);
  gC.globalCompositeOperation = 'lighter';
  const px = W / 2048;
  for (const [lat, lon, w] of CITIES) {
    const x = ((lon + 180) / 360) * W;
    const y = ((90 - lat) / 180) * H;
    const r = (1.1 + 3.4 * w) * px;
    const gr = gC.createRadialGradient(x, y, 0, x, y, r * 2.2);
    gr.addColorStop(0, `rgba(255,0,0,${0.55 + 0.45 * w})`);
    gr.addColorStop(0.35, `rgba(255,0,0,${0.35 * (0.4 + w)})`);
    gr.addColorStop(1, 'rgba(255,0,0,0)');
    gC.fillStyle = gr;
    gC.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
  }
  for (const [lon, lat, rx, ry, s] of POP) blob(gC, W, H, { lon, lat, rx, ry, s }, 'b');

  const tex = (c: HTMLCanvasElement, mip: boolean): CanvasTexture => {
    const t = new CanvasTexture(c);
    t.colorSpace = NoColorSpace;
    t.wrapS = RepeatWrapping;
    t.generateMipmaps = mip;
    t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = anisotropy;
    return t;
  };
  const tA = tex(cA, true), tB = tex(cB, false), tC = tex(cC, true), tCoast = tex(cCoast, false);

  // ---- bake passes
  const scene = new Scene();
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geo = new PlaneGeometry(2, 2);
  const quad = new Mesh(geo);
  scene.add(quad);
  const mat = (mode: number, octaves: number): ShaderMaterial =>
    new ShaderMaterial({
      defines: { MODE: mode, OCT: octaves },
      uniforms: { tA: { value: tA }, tB: { value: tB }, tC: { value: tC }, tCoast: { value: tCoast }, uTexel: { value: new Vector2(1.15 / W, 1.15 / H) } },
      vertexShader: BAKE_VERT,
      fragmentShader: BAKE_FRAG,
      depthTest: false,
      depthWrite: false,
    });
  const makeRT = (w: number, h: number, mip: boolean): WebGLRenderTarget => {
    const rt = new WebGLRenderTarget(w, h, {
      type: UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: mip,
      minFilter: mip ? LinearMipmapLinearFilter : LinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      colorSpace: NoColorSpace,
    });
    rt.texture.anisotropy = anisotropy;
    return rt;
  };
  const rtSurf = makeRT(W, H, true);
  const rtAux = makeRT(W, H, true);
  const rtCloud = makeRT(small, small / 2, true);
  const oct = size >= 2048 ? 5 : 4;
  const prevRT = renderer.getRenderTarget();
  const prevClear = new Color();
  renderer.getClearColor(prevClear);
  const prevAlpha = renderer.getClearAlpha();
  for (const [rt, mode] of [[rtSurf, 0], [rtAux, 1], [rtCloud, 2]] as Array<[WebGLRenderTarget, number]>) {
    const m = mat(mode, oct);
    quad.material = m;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    m.dispose();
  }
  renderer.setRenderTarget(prevRT);
  renderer.setClearColor(prevClear, prevAlpha);
  geo.dispose();
  for (const t of [tA, tB, tC, tCoast]) t.dispose();
  return {
    surface: rtSurf.texture,
    aux: rtAux.texture,
    cloud: rtCloud.texture,
    dispose(): void {
      rtSurf.dispose();
      rtAux.dispose();
      rtCloud.dispose();
    },
  };
}

/** procedural moon map (maria + craters) for the Orbital Championship */
export function moonTexture(): CanvasTexture {
  const [c, g] = mk(512, 256);
  let s = 11;
  const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#8d8a86';
  g.fillRect(0, 0, 512, 256);
  // mottling
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 512, y = rnd() * 256, r = 10 + rnd() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const v = rnd() < 0.5 ? '255,255,255' : '40,38,36';
    gr.addColorStop(0, `rgba(${v},${0.05 + rnd() * 0.07})`);
    gr.addColorStop(1, `rgba(${v},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // maria
  for (let i = 0; i < 14; i++) {
    const x = 90 + rnd() * 330, y = 50 + rnd() * 150, r = 24 + rnd() * 46;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(52,54,60,0.75)');
    gr.addColorStop(0.7, 'rgba(60,60,64,0.55)');
    gr.addColorStop(1, 'rgba(60,60,64,0)');
    g.fillStyle = gr;
    g.save();
    g.translate(x, y);
    g.scale(1, 0.8);
    g.translate(-x, -y);
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  }
  // craters
  for (let i = 0; i < 520; i++) {
    const x = rnd() * 512, y = rnd() * 256, r = 1.5 + Math.pow(rnd(), 2.6) * 15;
    const gr = g.createRadialGradient(x, y, r * 0.15, x, y, r);
    gr.addColorStop(0, 'rgba(30,29,28,0.5)');
    gr.addColorStop(0.72, 'rgba(40,38,36,0.28)');
    gr.addColorStop(0.9, 'rgba(240,238,232,0.4)');
    gr.addColorStop(1, 'rgba(240,238,232,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
