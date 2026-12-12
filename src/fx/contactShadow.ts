import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from 'three';

/**
 * Soft contact shadows / ambient occlusion blobs under the fighters' feet and hips: one dynamic mesh of N flat quads laid on the floor
 * (one draw call). Each blob fades and widens as its source leaves the floor, so a kick reads as weight leaving the ground.
 */
const N = 10;

export class ContactShadows {
  readonly mesh: Mesh;
  private pos = new Float32Array(N * 4 * 3);
  private geo = new BufferGeometry();
  private count = 0;

  constructor(floorY = 0.016) {
    const uv = new Float32Array(N * 4 * 2);
    const alpha = new Float32Array(N * 4);
    const idx: number[] = [];
    for (let i = 0; i < N; i++) {
      const b = i * 4;
      uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    const pa = new BufferAttribute(this.pos, 3);
    pa.setUsage(35048);
    const aa = new BufferAttribute(alpha, 1);
    aa.setUsage(35048);
    this.geo.setAttribute('position', pa);
    this.geo.setAttribute('uv', new BufferAttribute(uv, 2));
    this.geo.setAttribute('aAlpha', aa);
    this.geo.setIndex(idx);
    this.geo.setDrawRange(0, 0);
    this.floorY = floorY;
    this.mesh = new Mesh(
      this.geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        vertexShader: 'attribute float aAlpha; varying vec2 vUv; varying float vA; void main(){ vUv = uv; vA = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vUv; varying float vA; void main(){ float r = length(vUv * 2.0 - 1.0); float a = smoothstep(1.0, 0.0, r); a *= a; gl_FragColor = vec4(0.0, 0.0, 0.0, a * vA); }',
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'contactShadows';
  }

  private floorY: number;

  begin(): void {
    this.count = 0;
  }

  /** a blob at (x, z): radius r on the floor, source height h above it (fades), base opacity a, elongation along yaw */
  add(x: number, z: number, r: number, h: number, a: number, yaw = 0, stretch = 1): void {
    if (this.count >= N) return;
    const k = Math.max(0, 1 - h / 0.7);
    const rr = r * (1 + h * 0.8);
    const i = this.count++;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const sx = rr * stretch, sz = rr;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let v = 0; v < 4; v++) {
      const lx = corners[v][0] * sx, lz = corners[v][1] * sz;
      const o = (i * 4 + v) * 3;
      this.pos[o] = x + lx * c - lz * s;
      this.pos[o + 1] = this.floorY;
      this.pos[o + 2] = z + lx * s + lz * c;
      (this.geo.attributes.aAlpha.array as Float32Array)[i * 4 + v] = a * k;
    }
  }

  end(): void {
    this.geo.setDrawRange(0, this.count * 6);
    (this.geo.attributes.position as BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aAlpha as BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
  }
}
