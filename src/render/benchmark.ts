import {
  type WebGLRenderer,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  WebGLRenderTarget,
} from 'three';

/**
 * A quick synthetic GPU benchmark (tier detection, DESIGN section 11): renders a few fill-rate / ALU heavy
 * full-screen passes into a small target and times them with a synchronous 1-pixel readback.
 * Returns milliseconds per 1024x576 pass (lower is faster); 0 when it could not run.
 * Time boxed: a probe pass at 1/16 size aborts early on software renderers and very slow GPUs.
 */
export function runGpuBenchmark(renderer: WebGLRenderer): number {
  const W = 1024, H = 576;
  const held: { rt: WebGLRenderTarget | null } = { rt: null };
  const geo = new PlaneGeometry(2, 2);
  const mat = new ShaderMaterial({
    uniforms: { uSeed: { value: 0.37 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; uniform float uSeed;
      void main(){
        vec2 p = vUv * 3.0 + uSeed;
        float a = 0.0, b = 0.5;
        for (int i = 0; i < 96; i++) {
          float f = float(i) * 0.137;
          a += sin(p.x * (1.0 + f) + b) * cos(p.y * (1.3 + f) - a * 0.3);
          b = fract(b * 1.31 + a * 0.07);
          p = p.yx * 0.99 + vec2(a, b) * 0.01;
        }
        gl_FragColor = vec4(fract(a), b, fract(a * b), 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const scene = new Scene();
  scene.add(new Mesh(geo, mat));
  const px = new Uint8Array(4);
  const prevRT = renderer.getRenderTarget();
  try {
    const time = (w: number, h: number, n: number): number => {
      held.rt?.dispose();
      const rt = new WebGLRenderTarget(w, h, { type: UnsignedByteType, depthBuffer: false, stencilBuffer: false });
      held.rt = rt;
      renderer.setRenderTarget(rt);
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        mat.uniforms.uSeed.value = 0.37 + i * 0.011;
        const t0 = performance.now();
        renderer.render(scene, cam);
        renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
        best = Math.min(best, performance.now() - t0);
      }
      return best;
    };
    // warm-up (compiles the program) and a small probe to bail out on very slow devices
    time(64, 36, 1);
    const probe = time(256, 144, 2);
    if (probe > 60) return Math.min(999, probe * 16);
    const ms = time(W, H, 3);
    return Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  } finally {
    renderer.setRenderTarget(prevRT);
    held.rt?.dispose();
    geo.dispose();
    mat.dispose();
  }
}
