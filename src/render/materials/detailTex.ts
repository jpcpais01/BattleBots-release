import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { Rng } from '../../core/rng';

/**
 * Boot-generated, tileable detail textures sampled box-mapped by the bot shader.
 *   detail  (512^2): R mottling/grain, G scratches, B panel seams (+soft groove), A panel tone
 *   detail2 (256^2): R crack network, G vertical grime streaks, B hex perforation, A fine grain
 * Generation is deterministic (seeded) and takes a few tens of ms.
 */
export interface DetailTextures {
  detail: DataTexture;
  detail2: DataTexture;
}

class Lattice {
  private v: Float32Array;
  constructor(public n: number, rng: Rng) {
    this.v = new Float32Array(n * n);
    for (let i = 0; i < this.v.length; i++) this.v[i] = rng.next();
  }
  /** tileable value noise; u,v in [0,1) */
  at(u: number, w: number): number {
    const n = this.n;
    const x = u * n, y = w * n;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const ix0 = ((x0 % n) + n) % n, iy0 = ((y0 % n) + n) % n;
    const ix1 = (ix0 + 1) % n, iy1 = (iy0 + 1) % n;
    const a = this.v[iy0 * n + ix0], b = this.v[iy0 * n + ix1];
    const c = this.v[iy1 * n + ix0], d = this.v[iy1 * n + ix1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
}

function fbmFactory(base: number, octaves: number, rng: Rng, stretchY = 1): (u: number, v: number) => number {
  const lat: Lattice[] = [];
  for (let o = 0; o < octaves; o++) lat.push(new Lattice(base * 2 ** o, rng));
  return (u, v) => {
    let sum = 0, amp = 0.5, norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += lat[o].at(u, v * stretchY) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

function drawLine(buf: Float32Array, size: number, x0: number, y0: number, x1: number, y1: number, val: number, width: number, falloff = 0): void {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(len));
  const r = Math.ceil(width + falloff);
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const px = x0 + dx * t, py = y0 + dy * t;
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        const d = Math.hypot(ox + (Math.floor(px) - px) + 0.5, oy + (Math.floor(py) - py) + 0.5);
        let a = 0;
        if (d <= width) a = val;
        else if (falloff > 0 && d < width + falloff) a = val * (1 - (d - width) / falloff) * 0.5;
        if (a <= 0) continue;
        const ix = (((Math.floor(px) + ox) % size) + size) % size;
        const iy = (((Math.floor(py) + oy) % size) + size) % size;
        const idx = iy * size + ix;
        if (a > buf[idx]) buf[idx] = a;
      }
    }
  }
}

export function generateDetailTextures(seed = 1337): DetailTextures {
  const rng = new Rng(seed);

  // ---------------- detail (512) ----------------
  const S = 512;
  const px = new Uint8Array(S * S * 4);
  const grainA = fbmFactory(6, 4, rng);
  const grainB = fbmFactory(24, 2, rng);

  // scratches
  const scratch = new Float32Array(S * S);
  const mainAngle = rng.range(0, Math.PI);
  for (let k = 0; k < 340; k++) {
    const a = rng.chance(0.65) ? mainAngle + rng.gauss() * 0.22 : rng.range(0, Math.PI);
    const len = rng.range(14, rng.chance(0.15) ? 220 : 70);
    const x = rng.range(0, S), y = rng.range(0, S);
    const curve = rng.gauss() * 0.04;
    const segs = 4;
    let cx = x, cy = y, ca = a;
    const val = rng.range(0.4, 1);
    for (let s = 0; s < segs; s++) {
      const nx = cx + Math.cos(ca) * (len / segs);
      const ny = cy + Math.sin(ca) * (len / segs);
      drawLine(scratch, S, cx, cy, nx, ny, val * (0.55 + 0.45 * (1 - s / segs)), 0.6, 0.8);
      cx = nx; cy = ny; ca += curve;
    }
  }

  // panel seams via BSP subdivision
  const seam = new Float32Array(S * S);
  const tone = new Float32Array(S * S);
  const cells: Array<[number, number, number, number]> = [];
  const split = (x: number, y: number, w: number, h: number, depth: number): void => {
    const minSz = 70;
    if ((w < minSz * 2 && h < minSz * 2) || depth > 5) {
      cells.push([x, y, w, h]);
      return;
    }
    const vertical = w > h ? true : h > w ? false : rng.chance(0.5);
    if (vertical && w >= minSz * 2) {
      const c = Math.round(x + w * rng.range(0.34, 0.66));
      split(x, y, c - x, h, depth + 1);
      split(c, y, x + w - c, h, depth + 1);
    } else if (!vertical && h >= minSz * 2) {
      const c = Math.round(y + h * rng.range(0.34, 0.66));
      split(x, y, w, c - y, depth + 1);
      split(x, c, w, y + h - c, depth + 1);
    } else cells.push([x, y, w, h]);
  };
  // 4 quadrants keep the pattern tileable (seams on the tile border)
  split(0, 0, S / 2, S / 2, 1);
  split(S / 2, 0, S / 2, S / 2, 1);
  split(0, S / 2, S / 2, S / 2, 1);
  split(S / 2, S / 2, S / 2, S / 2, 1);
  for (const [x, y, w, h] of cells) {
    const t = rng.range(0.32, 0.68);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) tone[((y + j) % S) * S + ((x + i) % S)] = t;
    drawLine(seam, S, x, y, x + w, y, 1, 0.9, 3.5);
    drawLine(seam, S, x, y, x, y + h, 1, 0.9, 3.5);
    // screws at corners
    for (const [sx, sy] of [[x + 7, y + 7], [x + w - 7, y + 7], [x + 7, y + h - 7], [x + w - 7, y + h - 7]]) {
      if (w > 40 && h > 40) drawLine(seam, S, sx, sy, sx + 0.01, sy + 0.01, 0.8, 2.1, 0);
    }
  }
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < S; i++) {
      const u = i / S, v = j / S, idx = j * S + i;
      const g = grainA(u, v) * 0.65 + grainB(u, v) * 0.35;
      px[idx * 4] = Math.min(255, Math.max(0, g * 255));
      px[idx * 4 + 1] = Math.min(255, scratch[idx] * 255);
      px[idx * 4 + 2] = Math.min(255, seam[idx] * 255);
      px[idx * 4 + 3] = Math.min(255, tone[idx] * 255);
    }
  }
  const detail = new DataTexture(px, S, S, RGBAFormat, UnsignedByteType);
  configure(detail);

  // ---------------- detail2 (256) ----------------
  const T = 256;
  const py = new Uint8Array(T * T * 4);
  // crack network: jittered voronoi (tileable), crack = small F2-F1
  const GN = 10;
  const pts: Array<[number, number]> = [];
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) pts.push([(i + rng.range(0.1, 0.9)) / GN, (j + rng.range(0.1, 0.9)) / GN]);
  const streak = fbmFactory(40, 3, rng, 0.07);
  const fine = fbmFactory(64, 2, rng);
  const warpA = fbmFactory(5, 3, rng);
  for (let j = 0; j < T; j++) {
    for (let i = 0; i < T; i++) {
      const u = i / T, v = j / T;
      // domain-warp for jagged cracks
      const wu = (u + (warpA(u, v) - 0.5) * 0.06 + 1) % 1;
      const wv = (v + (warpA(v + 0.37, u + 0.11) - 0.5) * 0.06 + 1) % 1;
      const gi = Math.floor(wu * GN), gj = Math.floor(wv * GN);
      let f1 = 9, f2 = 9;
      for (let oj = -1; oj <= 1; oj++) {
        for (let oi = -1; oi <= 1; oi++) {
          const ci = (gi + oi + GN) % GN, cj = (gj + oj + GN) % GN;
          const p = pts[cj * GN + ci];
          let dx = p[0] - wu + (gi + oi - ci) / GN * -1 * 0;
          let dy = p[1] - wv;
          // wrap
          const wrapx = gi + oi < 0 ? -1 : gi + oi >= GN ? 1 : 0;
          const wrapy = gj + oj < 0 ? -1 : gj + oj >= GN ? 1 : 0;
          dx += wrapx;
          dy += wrapy;
          const d = Math.hypot(dx, dy);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
        }
      }
      const edge = (f2 - f1) * GN;
      const crack = 1 - Math.min(1, Math.max(0, (edge - 0.02) / 0.075));
      const idx = j * T + i;
      py[idx * 4] = Math.min(255, crack * crack * 255);
      py[idx * 4 + 1] = Math.min(255, Math.max(0, (streak(u, v) - 0.25) * 2.2) * 255);
      // hex perforation
      const hs = 14;
      const hx = u * hs * 1.1547, hy = v * hs;
      const row = Math.floor(hy);
      const off = row % 2 === 0 ? 0 : 0.5;
      const cxh = (Math.floor(hx + off) + 0.5 - off) / 1.0;
      const cyh = row + 0.5;
      const dd = Math.hypot((hx - cxh) * 0.9, hy - cyh);
      py[idx * 4 + 2] = dd < 0.32 ? 255 : dd < 0.4 ? 120 : 0;
      py[idx * 4 + 3] = Math.min(255, fine(u, v) * 255);
    }
  }
  const detail2 = new DataTexture(py, T, T, RGBAFormat, UnsignedByteType);
  configure(detail2);
  return { detail, detail2 };
}

function configure(t: DataTexture): void {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
}
