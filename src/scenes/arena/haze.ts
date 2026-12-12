import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Uniform, Vector3 } from 'three';
import type { ArenaUniforms } from './shaders';
import { washOf, type ArenaTheme } from './themes';

/**
 * Atmosphere: ONE draw call, additive, no depth writes.
 *  - two thin horizontal haze sheets above the ring (y 4.6 and 7.0): drifting smoke noise that is lit only where a spotlight beam
 *    crosses the sheet (beam positions, sway and radii are evaluated per fragment exactly like the cone vertex shader), so the beams
 *    read as light in real air instead of as flat glowing cones;
 *  - a low ground-fog band round the ring apron (y -0.5 .. 0.9), tinted by the LED colour, drifting slowly.
 * Everything fades with distance to the camera and towards grazing angles, so a card never fills the frame.
 */
export interface Haze {
  mesh: Mesh;
  /** how many beams to evaluate (quality / governor) */
  setBeams(n: number): void;
  dispose(): void;
}

export interface BeamSpot {
  pos: Vector3;
  target: Vector3;
  tint: Color;
}

const MAX_BEAMS = 12;

export function createHaze(theme: ArenaTheme, u: ArenaUniforms, spots: BeamSpot[], fogBand: boolean): Haze {
  const n = Math.min(MAX_BEAMS, spots.length);
  const apex: Vector3[] = [], tgt: Vector3[] = [], tint: Vector3[] = [], ph: number[] = [];
  for (let i = 0; i < MAX_BEAMS; i++) {
    const s = spots[Math.min(i, spots.length - 1)];
    apex.push(s.pos.clone());
    tgt.push(s.target.clone());
    tint.push(new Vector3(s.tint.r, s.tint.g, s.tint.b));
    ph.push(i * 1.9);
  }
  const pos: number[] = [], kind: number[] = [], idx: number[] = [];
  const disk = (y: number, r: number, seg: number, k: number): void => {
    const b = pos.length / 3;
    pos.push(0, y, 0);
    kind.push(k);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      kind.push(k);
    }
    for (let j = 0; j < seg; j++) idx.push(b, b + 1 + j, b + 1 + ((j + 1) % seg));
  };
  disk(4.6, 10.5, 16, 0);
  disk(7.0, 9.0, 16, 1);
  if (fogBand) {
    // open band round the apron, outer wall only
    const R0 = 6.35 / 0.9238795, R1 = 7.4 / 0.9238795;
    const seg = 16;
    const b = pos.length / 3;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2 + Math.PI / 8;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(c * R0, -0.5, s * R0, c * R1, -0.5, s * R1, c * R1, 1.1, s * R1, c * R0, 1.1, s * R0);
      kind.push(2, 2, 2, 2);
    }
    for (let j = 0; j < seg; j++) {
      const q = b + j * 4;
      // outer wall of the band: vertices q+1 (low, outer) q+2 (high, outer) and the next column
      idx.push(q + 1, q + 5, q + 2, q + 2, q + 5, q + 6);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aKind', new Float32BufferAttribute(kind, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();

  const nU = new Uniform(n);
  const mat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    fog: false,
    uniforms: {
      uTime: u.uTime,
      uN: nU,
      uApex: new Uniform(apex),
      uTgt: new Uniform(tgt),
      uTint: new Uniform(tint),
      uPh: new Uniform(ph),
      uFogCol: new Uniform(new Color(washOf(theme)).lerp(new Color(0xffffff), 0.2)),
      uSpread: new Uniform(1.7),
    },
    vertexShader: /* glsl */ `
      attribute float aKind; varying vec3 vW; varying float vK;
      void main(){ vK = aKind; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      #define MAXB ${MAX_BEAMS}
      uniform float uTime; uniform int uN; uniform vec3 uApex[MAXB]; uniform vec3 uTgt[MAXB]; uniform vec3 uTint[MAXB]; uniform float uPh[MAXB];
      uniform vec3 uFogCol; uniform float uSpread;
      varying vec3 vW; varying float vK;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm(vec2 p){ return vn(p) * 0.55 + vn(p * 2.03 + 7.1) * 0.3 + vn(p * 4.1 + 3.3) * 0.15; }
      vec3 sway(float t, float ph){ return vec3(sin(t * 0.55 + ph) * 1.5 + sin(t * 1.3 + ph * 2.0) * 0.35, 0.0, cos(t * 0.47 + ph * 1.7) * 1.2); }
      void main(){
        float t = uTime;
        float dCam = distance(cameraPosition, vW);
        vec3 V = (cameraPosition - vW) / dCam;
        if (vK < 1.5) {
          // haze sheet: smoke noise, lit inside the beam cross-sections
          vec2 q = vW.xz * (vK < 0.5 ? 0.16 : 0.12) + vec2(t * 0.012 * (1.0 + vK), -t * 0.008);
          float sm = fbm(q + fbm(q * 0.7 + t * 0.01) * 0.8);
          sm = smoothstep(0.28, 0.85, sm);
          vec3 lit = vec3(0.0);
          for (int i = 0; i < MAXB; i++) {
            if (i >= uN) break;
            vec3 f = normalize(uTgt[i] + sway(t, uPh[i]) - uApex[i]);
            float tt = (vW.y - uApex[i].y) / f.y;
            if (tt < 0.0) continue;
            vec2 c = uApex[i].xz + f.xz * tt;
            float len = length(uTgt[i] - uApex[i]);
            float rad = max(uSpread * tt / len, 0.05);
            float d = length(vW.xz - c) / rad;
            lit += uTint[i] * exp(-d * d * 1.7) * (1.0 - 0.45 * tt / len);
          }
          // a faint ambient level so the sheet has a body outside the beams, lighter towards the ring
          float amb = 0.03 * exp(-dot(vW.xz, vW.xz) * 0.02);
          vec3 col = (lit * 0.55 + amb) * sm;
          float rr = length(vW.xz);
          float edge = smoothstep(vK < 0.5 ? 10.4 : 8.9, 5.0, rr);
          // thin when seen nearly edge-on (no bright rim line), gone close to the camera
          float view = smoothstep(0.02, 0.35, abs(V.y));
          float a = edge * view * smoothstep(1.5, 5.0, dCam);
          gl_FragColor = vec4(col * a * 1.3, 1.0);
        } else {
          // ground fog band: drifting banks hugging the floor, tinted by the LED colour, strongest at the bottom
          float ang = atan(vW.z, vW.x);
          vec2 q = vec2(ang * 4.0 + t * 0.03, vW.y * 1.3 - t * 0.02);
          float sm = smoothstep(0.38, 0.9, fbm(q * 1.3 + fbm(q * 0.6) * 0.8));
          float hgt = smoothstep(1.1, -0.2, vW.y) * smoothstep(-0.55, -0.15, vW.y);
          float lightN = 0.5 + 0.5 * sin(ang * 8.0 - t * 0.55);
          vec3 col = mix(vec3(0.05, 0.055, 0.065), uFogCol * 0.35, 0.25 + 0.5 * lightN);
          float view = smoothstep(0.0, 0.5, 1.0 - abs(V.y));
          float a = sm * hgt * view * smoothstep(1.2, 4.5, dCam);
          gl_FragColor = vec4(col * a * 0.4, 1.0);
        }
      }`,
  });
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return {
    mesh,
    setBeams(k: number): void {
      nU.value = Math.min(n, Math.max(0, k));
    },
    dispose(): void {
      g.dispose();
      mat.dispose();
    },
  };
}
