import {
  BackSide,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  type WebGLRenderer,
  PMREMGenerator,
  CylinderGeometry,
  Vector3,
  BoxGeometry,
} from 'three';

/** A rectangular emitter in the procedural environment (softbox, panel, strip). Intensities are HDR. */
export interface EnvLight {
  pos: [number, number, number];
  size: [number, number];
  color: number;
  intensity: number;
  /** defaults to the origin */
  target?: [number, number, number];
}

export interface EnvConfig {
  /** vertical gradient: [zenith, horizon, nadir] (linear HDR multipliers applied) */
  gradient: [number, number, number];
  gradientScale: [number, number, number];
  lights: EnvLight[];
  /** ring of thin LED strips around the horizon (arena) */
  ledRing?: { radius: number; y: number; color: number; intensity: number; segments: number };
  /** overhead truss lamps: n discs on a circle */
  lamps?: { n: number; radius: number; y: number; color: number; intensity: number; size: number };
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 cTop; uniform vec3 cHor; uniform vec3 cBot;
void main(){
  float h = vDir.y;
  vec3 c = h > 0.0 ? mix(cHor, cTop, pow(h, 0.6)) : mix(cHor, cBot, pow(-h, 0.5));
  gl_FragColor = vec4(c, 1.0);
}`;

/**
 * Builds a procedural arena/studio environment scene and bakes it to a PMREM cube once.
 * The returned texture is owned by the caller (renderer-lifetime).
 */
export function buildEnvironment(renderer: WebGLRenderer, cfg: EnvConfig, size = 256): Texture {
  const env = new Scene();
  const sky = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      cTop: { value: new Color(cfg.gradient[0]).multiplyScalar(cfg.gradientScale[0]) },
      cHor: { value: new Color(cfg.gradient[1]).multiplyScalar(cfg.gradientScale[1]) },
      cBot: { value: new Color(cfg.gradient[2]).multiplyScalar(cfg.gradientScale[2]) },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
  });
  const skyGeo = new SphereGeometry(40, 32, 16);
  env.add(new Mesh(skyGeo, sky));

  const disposables: Array<{ dispose(): void }> = [sky, skyGeo];
  const plane = new PlaneGeometry(1, 1);
  disposables.push(plane);
  const tmp = new Vector3();
  for (const l of cfg.lights) {
    const m = new MeshBasicMaterial({ color: new Color(l.color).multiplyScalar(l.intensity), side: DoubleSide, toneMapped: false });
    disposables.push(m);
    const mesh = new Mesh(plane, m);
    mesh.scale.set(l.size[0], l.size[1], 1);
    mesh.position.set(...l.pos);
    const t = l.target ?? [0, 0, 0];
    mesh.lookAt(tmp.set(t[0], t[1], t[2]));
    env.add(mesh);
  }

  if (cfg.ledRing) {
    const r = cfg.ledRing;
    const g = new BoxGeometry(1, 1, 1);
    const m = new MeshBasicMaterial({ color: new Color(r.color).multiplyScalar(r.intensity), toneMapped: false });
    disposables.push(g, m);
    for (let i = 0; i < r.segments; i++) {
      const a = (i / r.segments) * Math.PI * 2;
      const mesh = new Mesh(g, m);
      const seg = ((Math.PI * 2 * r.radius) / r.segments) * 0.72;
      mesh.scale.set(seg, 0.22, 0.2);
      mesh.position.set(Math.cos(a) * r.radius, r.y, Math.sin(a) * r.radius);
      mesh.rotation.y = -a + Math.PI / 2;
      env.add(mesh);
    }
  }

  if (cfg.lamps) {
    const l = cfg.lamps;
    const g = new CylinderGeometry(l.size, l.size, 0.2, 12);
    const m = new MeshBasicMaterial({ color: new Color(l.color).multiplyScalar(l.intensity), toneMapped: false });
    disposables.push(g, m);
    for (let i = 0; i < l.n; i++) {
      const a = (i / l.n) * Math.PI * 2 + Math.PI / l.n;
      const mesh = new Mesh(g, m);
      mesh.position.set(Math.cos(a) * l.radius, l.y, Math.sin(a) * l.radius);
      env.add(mesh);
    }
  }

  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.015, 0.1, 100, { size });
  pmrem.dispose();
  for (const d of disposables) d.dispose();
  // disposing the baked texture must also free its render target (framebuffer + cube UV targets), or every scene leaks one
  const tex = rt.texture;
  const texDispose = tex.dispose.bind(tex);
  tex.dispose = (): void => {
    texDispose();
    rt.dispose();
  };
  return tex;
}

/**
 * Dark venue seen from the ring: a black hall with a bright, neutral-white overhead rig (truss lamps + one big soft box above the ring)
 * that the bots reflect, two coloured rim panels behind the fighters and a dim LED ring. Nothing warm: themes only tint the rim panels.
 */
export function arenaEnvConfig(accentA = 0x2a9dff, accentB = 0xff4a8a): EnvConfig {
  return {
    gradient: [0x070a12, 0x0d121c, 0x030406],
    gradientScale: [0.35, 0.5, 0.3],
    lights: [
      { pos: [-2, 10, 4], size: [8, 6], color: 0xf2f6ff, intensity: 7 }, // key soft box over the ring
      { pos: [7, 6, -7], size: [8, 4], color: accentA, intensity: 5 }, // rim A
      { pos: [-8, 5, -6], size: [7, 3], color: accentB, intensity: 3.6 }, // rim B
      { pos: [0, 12, 0], size: [12, 12], color: 0xdce8ff, intensity: 1.0 }, // top fill
      { pos: [0, 4, -14], size: [18, 5], color: 0x40506a, intensity: 0.7 }, // far screen glow
    ],
    ledRing: { radius: 13, y: 0.9, color: accentA, intensity: 2.4, segments: 16 },
    lamps: { n: 8, radius: 6.5, y: 10.5, color: 0xf4f7ff, intensity: 16, size: 0.55 },
  };
}

/** Dark studio for the garage turntable: big soft key, hard cool rim, warm kicker. */
export function studioEnvConfig(rim = 0x4fd2ff): EnvConfig {
  return {
    gradient: [0x070a12, 0x10151f, 0x030407],
    gradientScale: [0.4, 0.6, 0.3],
    lights: [
      { pos: [-4, 5, 5], size: [6, 5], color: 0xfff1e0, intensity: 7 }, // key softbox
      { pos: [5, 3.5, -5], size: [1.6, 7], color: rim, intensity: 12 }, // rim strip
      { pos: [-6, 3, -4], size: [1.2, 6], color: 0xff8a4a, intensity: 6 }, // warm kicker
      { pos: [0, 8, 0], size: [5, 5], color: 0xdce8ff, intensity: 2.5 },
      { pos: [5, 1.5, 5], size: [4, 3], color: 0x8ab4ff, intensity: 1.8 },
      // photo-studio strip boxes: tall vertical strips either side and a long overhead strip give the clear-coat paint crisp window highlights
      { pos: [4.6, 2.6, 4.2], size: [0.8, 6], color: 0xffffff, intensity: 11 },
      { pos: [-6.2, 2.2, 0.8], size: [0.8, 6], color: 0xe4eeff, intensity: 8 },
      { pos: [0, 6.5, -2.5], size: [9, 0.7], color: 0xfff6ea, intensity: 9 },
    ],
  };
}
