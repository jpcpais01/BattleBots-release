import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import { Rng } from '../../core/rng';
import type { ArenaTheme } from './themes';

export interface FloorTextures {
  albedo: CanvasTexture;
  rough: CanvasTexture;
  emissive: CanvasTexture;
  dispose(): void;
}

// 2D canvas wants the sRGB value of the hex itself (no linear conversion)
const srgb = (c: number, a = 1): string => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

function mix(a: number, b: number, t: number): number {
  const r = Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t);
  const g = Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t);
  const bl = Math.round((a & 255) * (1 - t) + (b & 255) * t);
  return (r << 16) | (g << 8) | bl;
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d', { willReadFrequently: false })!];
}

function tex(c: HTMLCanvasElement, srgbSpace: boolean, aniso: number): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = srgbSpace ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = aniso;
  return t;
}


type Ctx = CanvasRenderingContext2D;
type Len = (m: number) => number;
const poly2 = (c: Ctx, pts: Array<[number, number]>, L: Len): void => {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(L(x), L(y)) : c.moveTo(L(x), L(y))));
  c.closePath();
};

/** centre emblems, drawn in the paint layer around (0,0): one per theme (floor identity) */
const THEME_ART: Record<string, (P: Ctx, L: Len, paint: string, white: string, trim: string) => void> = {
  // gear with a hazard-stripe ring and a bolt
  rustbelt: (P, L, paint, white, trim) => {
    for (let k = 0; k < 28; k++) {
      P.save();
      P.rotate((k / 28) * Math.PI * 2);
      P.fillStyle = k % 2 ? paint : trim;
      P.beginPath();
      P.moveTo(L(1.0), -L(0.15));
      P.lineTo(L(1.45), -L(0.1));
      P.lineTo(L(1.45), L(0.1));
      P.lineTo(L(1.0), L(0.15));
      P.closePath();
      P.fill();
      P.restore();
    }
    P.fillStyle = paint;
    P.beginPath();
    P.arc(0, 0, L(0.95), 0, Math.PI * 2);
    P.arc(0, 0, L(0.72), 0, Math.PI * 2, true);
    P.fill();
    P.fillStyle = white;
    poly2(P, [[0.28, -0.62], [-0.46, 0.08], [-0.06, 0.08], [-0.28, 0.62], [0.5, -0.14], [0.08, -0.14], [0.4, -0.62]], L);
    P.fill();
  },
  // circuit-board hub: traces to nodes, a hexagon core
  neon: (P, L, paint, white, trim) => {
    P.lineCap = 'round';
    for (let k = 0; k < 8; k++) {
      P.save();
      P.rotate((k / 8) * Math.PI * 2 + Math.PI / 8);
      P.strokeStyle = k % 2 ? paint : trim;
      P.lineWidth = L(0.05);
      P.beginPath();
      P.moveTo(L(0.5), 0);
      P.lineTo(L(0.95), 0);
      P.lineTo(L(1.15), L(0.2 * (k % 2 ? 1 : -1)));
      P.lineTo(L(1.45), L(0.2 * (k % 2 ? 1 : -1)));
      P.stroke();
      P.fillStyle = white;
      P.fillRect(L(1.42), L(0.2 * (k % 2 ? 1 : -1)) - L(0.06), L(0.12), L(0.12));
      P.restore();
    }
    P.fillStyle = paint;
    P.beginPath();
    for (let k = 0; k < 6; k++) P.lineTo(Math.cos(k * Math.PI / 3) * L(0.62), Math.sin(k * Math.PI / 3) * L(0.62));
    P.closePath();
    P.fill();
    P.fillStyle = white;
    P.beginPath();
    for (let k = 0; k < 6; k++) P.lineTo(Math.cos(k * Math.PI / 3) * L(0.36), Math.sin(k * Math.PI / 3) * L(0.36));
    P.closePath();
    P.fill();
  },
  // eight-pointed star (two squares) inside a rosette
  sandstorm: (P, L, paint, white, trim) => {
    for (let k = 0; k < 16; k++) {
      P.save();
      P.rotate((k / 16) * Math.PI * 2);
      P.fillStyle = k % 2 ? trim : paint;
      P.beginPath();
      P.arc(L(1.3), 0, L(0.15), 0, Math.PI * 2);
      P.fill();
      P.restore();
    }
    for (const rot of [0, Math.PI / 4]) {
      P.save();
      P.rotate(rot);
      P.fillStyle = rot ? paint : white;
      P.globalAlpha = 0.95;
      P.fillRect(-L(0.9), -L(0.9), L(1.8), L(1.8));
      P.restore();
    }
    P.fillStyle = trim;
    P.beginPath();
    for (let k = 0; k < 16; k++) { const r = k % 2 ? 0.28 : 0.6, a = (k / 16) * Math.PI * 2; P.lineTo(Math.cos(a) * L(r), Math.sin(a) * L(r)); }
    P.closePath();
    P.fill();
    P.fillStyle = paint;
    P.beginPath();
    P.arc(0, 0, L(0.16), 0, Math.PI * 2);
    P.fill();
  },
  // six-armed snowflake with side branches
  ice: (P, L, paint, white, trim) => {
    P.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      P.save();
      P.rotate((k / 6) * Math.PI * 2);
      P.strokeStyle = paint;
      P.lineWidth = L(0.1);
      P.beginPath();
      P.moveTo(0, 0);
      P.lineTo(L(1.4), 0);
      P.stroke();
      P.strokeStyle = white;
      P.lineWidth = L(0.05);
      for (const [d, l] of [[0.55, 0.38], [0.95, 0.3]] as const) {
        for (const sg of [-1, 1]) {
          P.beginPath();
          P.moveTo(L(d), 0);
          P.lineTo(L(d + l * 0.7), sg * L(l));
          P.stroke();
        }
      }
      P.fillStyle = trim;
      poly2(P, [[1.4, 0], [1.28, 0.1], [1.15, 0], [1.28, -0.1]], L);
      P.fill();
      P.restore();
    }
    P.fillStyle = white;
    P.beginPath();
    for (let k = 0; k < 6; k++) P.lineTo(Math.cos(k * Math.PI / 3 + Math.PI / 6) * L(0.3), Math.sin(k * Math.PI / 3 + Math.PI / 6) * L(0.3));
    P.closePath();
    P.fill();
  },
  // compass rose over wave bands
  canal: (P, L, paint, white, trim) => {
    P.strokeStyle = trim;
    P.lineWidth = L(0.05);
    for (let b = 0; b < 3; b++) {
      P.beginPath();
      for (let i = 0; i <= 40; i++) {
        const x = -1.5 + (i / 40) * 3;
        const y = 1.12 + b * 0.16 + Math.sin(i * 0.9 + b) * 0.04;
        if (Math.hypot(x, y) < 1.55) (i ? P.lineTo(L(x), L(y)) : P.moveTo(L(x), L(y)));
      }
      P.stroke();
    }
    for (let k = 0; k < 8; k++) {
      P.save();
      P.rotate((k / 8) * Math.PI * 2);
      const long = k % 2 === 0;
      P.fillStyle = long ? paint : white;
      poly2(P, [[long ? 1.2 : 0.8, 0], [0.18, 0.12], [0, 0], [0.18, -0.12]], L);
      P.fill();
      P.restore();
    }
    P.fillStyle = white;
    P.beginPath();
    P.arc(0, 0, L(0.18), 0, Math.PI * 2);
    P.fill();
  },
  // sunburst of feathers with a bulb ring
  carnival: (P, L, paint, white, trim) => {
    for (let k = 0; k < 20; k++) {
      P.save();
      P.rotate((k / 20) * Math.PI * 2);
      P.fillStyle = k % 2 ? paint : trim;
      poly2(P, [[0.45, -0.1], [1.4, -0.26], [1.4, 0.26], [0.45, 0.1]], L);
      P.fill();
      P.restore();
    }
    P.fillStyle = white;
    for (let k = 0; k < 20; k++) {
      const a = ((k + 0.5) / 20) * Math.PI * 2;
      P.beginPath();
      P.arc(Math.cos(a) * L(1.6), Math.sin(a) * L(1.6), L(0.05), 0, Math.PI * 2);
      P.fill();
    }
    P.fillStyle = paint;
    P.beginPath();
    P.arc(0, 0, L(0.4), 0, Math.PI * 2);
    P.fill();
    P.fillStyle = white;
    P.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.1 : 0.3, a = (k / 10) * Math.PI * 2 - Math.PI / 2; P.lineTo(Math.cos(a) * L(r), Math.sin(a) * L(r)); }
    P.closePath();
    P.fill();
  },
  // planet with a tilted ring and orbit arcs
  orbital: (P, L, paint, white, trim) => {
    P.strokeStyle = trim;
    P.lineWidth = L(0.035);
    P.setLineDash([L(0.25), L(0.12)]);
    for (const r of [1.25, 1.5]) { P.beginPath(); P.arc(0, 0, L(r), 0.3, Math.PI * 1.7); P.stroke(); }
    P.setLineDash([]);
    P.fillStyle = paint;
    P.beginPath();
    P.arc(0, 0, L(0.7), 0, Math.PI * 2);
    P.fill();
    P.fillStyle = white;
    P.beginPath();
    P.arc(-L(0.18), -L(0.18), L(0.36), 0, Math.PI * 2);
    P.fill();
    P.save();
    P.rotate(-0.45);
    P.strokeStyle = white;
    P.lineWidth = L(0.07);
    P.beginPath();
    P.ellipse(0, 0, L(1.15), L(0.32), 0, 0, Math.PI * 2);
    P.stroke();
    P.restore();
    P.fillStyle = trim;
    for (const [x, y, r] of [[1.2, -0.7, 0.1], [-1.05, 0.9, 0.07], [0.3, 1.3, 0.06]] as const) { P.beginPath(); P.arc(L(x), L(y), L(r), 0, Math.PI * 2); P.fill(); }
  },
};

/** the LED-lit parts of each emblem (added to the emissive map) */
const THEME_GLOW: Record<string, (E: Ctx, L: Len, accent: string, trim: string) => void> = {
  rustbelt: (E, L, a) => { E.strokeStyle = a; E.lineWidth = L(0.04); E.beginPath(); E.arc(0, 0, L(0.72), 0, Math.PI * 2); E.stroke(); },
  neon: (E, L, a, t) => {
    E.lineWidth = L(0.035);
    for (let k = 0; k < 8; k++) {
      E.save();
      E.rotate((k / 8) * Math.PI * 2 + Math.PI / 8);
      E.strokeStyle = k % 2 ? a : t;
      E.beginPath();
      E.moveTo(L(0.5), 0);
      E.lineTo(L(0.95), 0);
      E.lineTo(L(1.15), L(0.2 * (k % 2 ? 1 : -1)));
      E.lineTo(L(1.45), L(0.2 * (k % 2 ? 1 : -1)));
      E.stroke();
      E.restore();
    }
    E.strokeStyle = t;
    E.beginPath();
    for (let k = 0; k < 6; k++) E.lineTo(Math.cos(k * Math.PI / 3) * L(0.62), Math.sin(k * Math.PI / 3) * L(0.62));
    E.closePath();
    E.stroke();
  },
  sandstorm: (E, L, a, t) => { E.strokeStyle = t; E.lineWidth = L(0.03); for (const rot of [0, Math.PI / 4]) { E.save(); E.rotate(rot); E.strokeRect(-L(0.9), -L(0.9), L(1.8), L(1.8)); E.restore(); } void a; },
  ice: (E, L, a, t) => { E.strokeStyle = t; E.lineWidth = L(0.035); for (let k = 0; k < 6; k++) { E.save(); E.rotate((k / 6) * Math.PI * 2); E.beginPath(); E.moveTo(L(0.2), 0); E.lineTo(L(1.4), 0); E.stroke(); E.restore(); } void a; },
  canal: (E, L, a, t) => { E.strokeStyle = t; E.lineWidth = L(0.035); for (let b = 0; b < 3; b++) { E.beginPath(); E.arc(0, L(1.5), L(0.38 + b * 0.16), Math.PI * 1.15, Math.PI * 1.85); E.stroke(); } void a; },
  carnival: (E, L, a, t) => {
    for (let k = 0; k < 20; k++) { const an = ((k + 0.5) / 20) * Math.PI * 2; E.fillStyle = k % 2 ? a : t; E.beginPath(); E.arc(Math.cos(an) * L(1.6), Math.sin(an) * L(1.6), L(0.06), 0, Math.PI * 2); E.fill(); }
  },
  orbital: (E, L, a, t) => { E.strokeStyle = t; E.lineWidth = L(0.03); E.setLineDash([L(0.25), L(0.12)]); for (const r of [1.25, 1.5]) { E.beginPath(); E.arc(0, 0, L(r), 0.3, Math.PI * 1.7); E.stroke(); } E.setLineDash([]); void a; },
};

/**
 * Procedural arena floor: dark concrete / steel plate with seams, scuffs, a worn painted octagon + centre logo.
 * Canvas maps square [-R, R]^2 (world x -> px x, world z -> px y). Three canvases: albedo, roughness (G), emissive.
 */
export function buildFloorTextures(theme: ArenaTheme, size: number, extent: number, aniso = 4, seed = 11): FloorTextures {
  const rng = new Rng(seed);
  const S = size;
  const W = (x: number): number => (x / extent) * 0.5 * S + S * 0.5; // world metres -> px
  const L = (m: number): number => (m / extent) * 0.5 * S; // length metres -> px

  const [cA, A] = canvas(S);
  const [cR, R] = canvas(S);
  const [cE, E] = canvas(S);
  const [cP, P] = canvas(S); // paint layer (shared by albedo & roughness)

  // ---- base concrete ----
  A.fillStyle = srgb(mix(theme.floorA, theme.floorB, 0.4));
  A.fillRect(0, 0, S, S);
  R.fillStyle = 'rgb(188,188,188)';
  R.fillRect(0, 0, S, S);
  E.fillStyle = '#000';
  E.fillRect(0, 0, S, S);

  // large mottling
  for (let k = 0; k < 140; k++) {
    const x = rng.range(0, S), y = rng.range(0, S), r = rng.range(S * 0.04, S * 0.2);
    const g = A.createRadialGradient(x, y, 0, x, y, r);
    const c = mix(theme.floorA, theme.floorB, rng.next());
    g.addColorStop(0, srgb(c, 0.22));
    g.addColorStop(1, srgb(c, 0));
    A.fillStyle = g;
    A.fillRect(x - r, y - r, r * 2, r * 2);
    const rg = R.createRadialGradient(x, y, 0, x, y, r);
    const v = Math.round(rng.range(150, 225));
    rg.addColorStop(0, `rgba(${v},${v},${v},0.3)`);
    rg.addColorStop(1, `rgba(${v},${v},${v},0)`);
    R.fillStyle = rg;
    R.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // fine grain
  const grains = Math.round((S * S) / 45);
  for (let k = 0; k < grains; k++) {
    const x = rng.next() * S, y = rng.next() * S;
    const v = rng.next();
    A.fillStyle = v < 0.5 ? `rgba(0,0,0,${0.03 + v * 0.1})` : `rgba(255,255,255,${0.012 + (v - 0.5) * 0.05})`;
    const s = 1 + (rng.next() < 0.1 ? 1 : 0);
    A.fillRect(x, y, s, s);
  }

  // ---- tile seams every 1.5 m with bolts at the crossings ----
  const tile = 1.5;
  const seam = Math.max(1.5, L(0.025));
  for (let m = -extent; m <= extent; m += tile) {
    const p = W(m + 0.0);
    A.fillStyle = 'rgba(0,0,0,0.55)';
    A.fillRect(p - seam / 2, 0, seam, S);
    A.fillRect(0, p - seam / 2, S, seam);
    A.fillStyle = 'rgba(255,255,255,0.06)';
    A.fillRect(p + seam / 2, 0, seam * 0.6, S);
    A.fillRect(0, p + seam / 2, S, seam * 0.6);
    R.fillStyle = 'rgba(235,235,235,0.9)';
    R.fillRect(p - seam, 0, seam * 2, S);
    R.fillRect(0, p - seam, S, seam * 2);
  }
  for (let mx = -extent; mx <= extent; mx += tile) {
    for (let my = -extent; my <= extent; my += tile) {
      for (const [ox, oy] of [[0.06, 0.06], [-0.06, 0.06], [0.06, -0.06], [-0.06, -0.06]] as const) {
        const x = W(mx + ox), y = W(my + oy);
        A.fillStyle = 'rgba(0,0,0,0.5)';
        A.beginPath();
        A.arc(x, y, L(0.018), 0, Math.PI * 2);
        A.fill();
        A.fillStyle = 'rgba(180,185,195,0.16)';
        A.beginPath();
        A.arc(x - L(0.004), y - L(0.004), L(0.011), 0, Math.PI * 2);
        A.fill();
        R.fillStyle = 'rgba(70,70,70,0.9)';
        R.beginPath();
        R.arc(x, y, L(0.016), 0, Math.PI * 2);
        R.fill();
      }
    }
  }

  // ---- polished foot-traffic zone along the fighting axis (low roughness) ----
  const pol = R.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, L(4.2));
  pol.addColorStop(0, 'rgba(120,120,120,0.65)');
  pol.addColorStop(0.55, 'rgba(140,140,140,0.35)');
  pol.addColorStop(1, 'rgba(95,95,95,0)');
  R.fillStyle = pol;
  R.fillRect(0, 0, S, S);

  // ---- painted layer ----
  const accent = theme.accent;
  const line = (ctx: CanvasRenderingContext2D, pts: Array<[number, number]>, w: number, style: string, close = true): void => {
    ctx.beginPath();
    pts.forEach(([x, z], i) => (i ? ctx.lineTo(W(x), W(z)) : ctx.moveTo(W(x), W(z))));
    if (close) ctx.closePath();
    ctx.lineWidth = L(w);
    ctx.strokeStyle = style;
    ctx.lineJoin = 'miter';
    ctx.stroke();
  };
  const oct = (a: number): Array<[number, number]> => {
    const rv = a / Math.cos(Math.PI / 8);
    return Array.from({ length: 8 }, (_, k) => {
      const t = (k + 0.5) * (Math.PI / 4);
      return [Math.cos(t) * rv, Math.sin(t) * rv] as [number, number];
    });
  };
  P.clearRect(0, 0, S, S);
  const paint = srgb(accent, 1);
  // boundary: thick outer band + thin inner line
  line(P, oct(4.6), 0.2, paint);
  line(P, oct(4.28), 0.05, srgb(0xf2f2f2, 0.85));
  // corner chevrons
  for (let k = 0; k < 8; k++) {
    const t = (k + 0.5) * (Math.PI / 4);
    const rv = 4.6 / Math.cos(Math.PI / 8);
    const cx = Math.cos(t) * (rv - 0.55), cz = Math.sin(t) * (rv - 0.55);
    P.save();
    P.translate(W(cx), W(cz));
    P.rotate(t + Math.PI);
    P.fillStyle = srgb(0xf2f2f2, 0.8);
    P.beginPath();
    P.moveTo(0, 0);
    P.lineTo(L(0.34), L(0.2));
    P.lineTo(L(0.34), L(0.1));
    P.lineTo(L(0.12), 0);
    P.lineTo(L(0.34), -L(0.1));
    P.lineTo(L(0.34), -L(0.2));
    P.closePath();
    P.fill();
    P.restore();
  }
  // starting marks
  for (const sx of [-1, 1]) {
    P.save();
    P.translate(W(sx * 1.7), W(0));
    P.fillStyle = srgb(0xf2f2f2, 0.5);
    P.fillRect(-L(0.02), -L(0.6), L(0.04), L(1.2));
    P.restore();
  }
  // centre logo
  const cx = S / 2, cz = S / 2;
  P.save();
  P.translate(cx, cz);
  P.strokeStyle = srgb(accent, 0.55);
  P.fillStyle = paint;
  P.lineWidth = L(0.16);
  P.beginPath();
  P.arc(0, 0, L(1.85), 0, Math.PI * 2);
  P.stroke();
  P.lineWidth = L(0.04);
  P.strokeStyle = srgb(0xf2f2f2, 0.35);
  P.beginPath();
  P.arc(0, 0, L(1.6), 0, Math.PI * 2);
  P.stroke();
  P.fillStyle = srgb(0xf2f2f2, 0.35);
  for (let k = 0; k < 24; k++) {
    P.save();
    P.rotate((k / 24) * Math.PI * 2);
    P.fillRect(L(1.48), -L(0.015), L(0.1), L(0.03));
    P.restore();
  }
  P.fillStyle = srgb(accent, 0.55);
  const white = srgb(0xf2f2f2, 0.35);
  const art = THEME_ART[theme.id];
  if (art) art(P, L, srgb(accent, 0.55), white, srgb(theme.trim, 0.6));
  else {
    P.beginPath();
    P.arc(0, 0, L(0.36), 0, Math.PI * 2);
    P.fillStyle = white;
    P.fill();
  }
  P.restore();

  // canvas lettering along the long sides, readable from outside the ring like a real boxing canvas (the far side reads right for the
  // main camera, the near side for the opposite one); worn away by the scuffs below
  for (const sz of [-1, 1]) {
    P.save();
    P.translate(W(0), W(sz * 3.72));
    P.rotate(sz > 0 ? Math.PI : 0);
    P.textAlign = 'center';
    P.textBaseline = 'middle';
    P.font = `italic 800 ${L(0.5)}px Oxanium, 'Arial Black', Impact, sans-serif`;
    P.fillStyle = srgb(0xf2f2f2, 0.62);
    P.fillText('BATTLEBOTS', 0, 0);
    P.font = `italic 700 ${L(0.17)}px Oxanium, 'Arial Black', Impact, sans-serif`;
    P.fillStyle = paint;
    P.fillText('ROBOT  PRIZE  FIGHTING   //   WORLD  CHAMPIONSHIP', 0, L(0.43));
    P.restore();
  }

  // wear: knock paint out with scuffs (destination-out), denser near the middle and the fight line
  P.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < S * 2.2; k++) {
    const x = rng.next() * S, y = rng.next() * S;
    const len = rng.range(2, L(0.28));
    const a = rng.next() * Math.PI;
    P.strokeStyle = `rgba(0,0,0,${rng.range(0.15, 0.75)})`;
    P.lineWidth = rng.range(0.6, 2.4);
    P.beginPath();
    P.moveTo(x, y);
    P.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    P.stroke();
  }
  for (let k = 0; k < S * 3; k++) {
    P.fillStyle = `rgba(0,0,0,${rng.range(0.1, 0.5)})`;
    P.fillRect(rng.next() * S, rng.next() * S, rng.range(1, 3), rng.range(1, 3));
  }
  P.globalCompositeOperation = 'source-over';

  // composite paint -> albedo / roughness
  A.globalAlpha = 0.94;
  A.drawImage(cP, 0, 0);
  A.globalAlpha = 1;
  R.globalAlpha = 0.9;
  R.globalCompositeOperation = 'source-over';
  // paint is a bit rougher & more uniform than the polished steel
  R.fillStyle = 'rgb(165,165,165)';
  const tmpC = document.createElement('canvas');
  tmpC.width = tmpC.height = S;
  const T = tmpC.getContext('2d')!;
  T.drawImage(cP, 0, 0);
  T.globalCompositeOperation = 'source-in';
  T.fillStyle = 'rgb(175,175,175)';
  T.fillRect(0, 0, S, S);
  R.drawImage(tmpC, 0, 0);
  R.globalAlpha = 1;

  // ---- scuffs, rubber marks, scrapes on the base ----
  // tyre / boot skids: wide soft dark arcs (rubber), a little rougher than the steel so they do not glint
  for (let k = 0; k < Math.round(S * 0.07); k++) {
    const x = rng.range(S * 0.12, S * 0.88), y = rng.range(S * 0.12, S * 0.88);
    const r = L(rng.range(0.5, 2.6));
    const a0 = rng.next() * Math.PI * 2;
    const sweep = rng.range(0.25, 0.9);
    const lw = L(rng.range(0.03, 0.09));
    for (const [st, al, w] of [[A, rng.range(0.08, 0.2), lw], [A, rng.range(0.04, 0.1), lw * 2.2]] as const) {
      st.strokeStyle = `rgba(0,0,0,${al})`;
      st.lineWidth = w;
      st.lineCap = 'round';
      st.beginPath();
      st.arc(x, y, r, a0, a0 + sweep);
      st.stroke();
    }
    R.strokeStyle = 'rgba(235,235,235,0.35)';
    R.lineWidth = lw * 1.6;
    R.lineCap = 'round';
    R.beginPath();
    R.arc(x, y, r, a0, a0 + sweep);
    R.stroke();
  }
  // fine scratches: short, hair-thin, low contrast, in small bundles (never full-length bright cracks)
  for (let k = 0; k < Math.round(S * 0.22); k++) {
    const cx0 = rng.next() * S, cy0 = rng.next() * S;
    const a = rng.next() * Math.PI;
    const n = 2 + Math.floor(rng.next() * 3);
    for (let j = 0; j < n; j++) {
      const ox = rng.range(-3, 3), oy = rng.range(-3, 3);
      const len = rng.range(3, L(0.22));
      const aa = a + rng.range(-0.12, 0.12);
      const light = rng.next() < 0.4;
      A.strokeStyle = light ? `rgba(190,196,206,${rng.range(0.03, 0.08)})` : `rgba(0,0,0,${rng.range(0.1, 0.26)})`;
      A.lineWidth = rng.range(0.5, 1.1);
      A.beginPath();
      A.moveTo(cx0 + ox, cy0 + oy);
      A.lineTo(cx0 + ox + Math.cos(aa) * len, cy0 + oy + Math.sin(aa) * len);
      A.stroke();
      R.strokeStyle = 'rgba(215,215,215,0.28)';
      R.lineWidth = A.lineWidth;
      R.beginPath();
      R.moveTo(cx0 + ox, cy0 + oy);
      R.lineTo(cx0 + ox + Math.cos(aa) * len, cy0 + oy + Math.sin(aa) * len);
      R.stroke();
    }
  }
  // wear sheen: soft polished patches where boots have been (roughness down) around the centre, in broken streaks
  for (let k = 0; k < 26; k++) {
    const ang = rng.next() * Math.PI * 2, rr = L(Math.sqrt(rng.next()) * 3.6);
    const x = cx + Math.cos(ang) * rr, y = cz + Math.sin(ang) * rr, rad = L(rng.range(0.5, 1.2));
    const g = R.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, 'rgba(70,70,70,0.34)');
    g.addColorStop(1, 'rgba(70,70,70,0)');
    R.fillStyle = g;
    R.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // oil / tyre streak stains
  for (let k = 0; k < 9; k++) {
    const x = rng.range(S * 0.15, S * 0.85), y = rng.range(S * 0.15, S * 0.85);
    const g = A.createRadialGradient(x, y, 0, x, y, L(rng.range(0.4, 0.9)));
    g.addColorStop(0, 'rgba(0,0,0,0.3)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    A.fillStyle = g;
    A.fillRect(0, 0, S, S);
    const g2 = R.createRadialGradient(x, y, 0, x, y, L(0.5));
    g2.addColorStop(0, 'rgba(60,60,60,0.5)');
    g2.addColorStop(1, 'rgba(60,60,60,0)');
    R.fillStyle = g2;
    R.fillRect(x - L(0.9), y - L(0.9), L(1.8), L(1.8));
  }

  // ---- emissive: LED-lit inlays (logo ring + boundary) ----
  E.lineCap = 'butt';
  E.strokeStyle = srgb(accent, 1);
  E.lineWidth = L(0.05);
  E.beginPath();
  E.arc(cx, cz, L(1.93), 0, Math.PI * 2);
  E.stroke();
  E.setLineDash([L(0.3), L(0.16)]);
  E.strokeStyle = srgb(mix(accent, 0xffffff, 0.35), 1);
  E.lineWidth = L(0.035);
  E.beginPath();
  E.arc(cx, cz, L(2.18), 0, Math.PI * 2);
  E.stroke();
  E.setLineDash([]);
  E.lineWidth = L(0.03);
  E.strokeStyle = srgb(accent, 1);
  E.beginPath();
  oct(4.74).forEach(([x, z], i) => (i ? E.lineTo(W(x), W(z)) : E.moveTo(W(x), W(z))));
  E.closePath();
  E.stroke();
  // theme art inlays (LED lit parts of the centre emblem)
  E.save();
  E.translate(cx, cz);
  THEME_GLOW[theme.id]?.(E, L, srgb(accent, 1), srgb(theme.trim, 1));
  E.restore();
  // small glow pads at the starting marks
  for (const sx of [-1, 1]) {
    E.fillStyle = srgb(accent, 0.8);
    E.fillRect(W(sx * 1.7) - L(0.03), W(-0.62), L(0.06), L(0.1));
    E.fillRect(W(sx * 1.7) - L(0.03), W(0.52), L(0.06), L(0.1));
  }

  const tA = tex(cA, true, aniso);
  const tR = tex(cR, false, aniso);
  const tE = tex(cE, true, aniso);
  return {
    albedo: tA,
    rough: tR,
    emissive: tE,
    dispose() {
      tA.dispose();
      tR.dispose();
      tE.dispose();
    },
  };
}

/** Screen atlas: BATTLEBOTS logo (top) + FIGHT tag (bottom). Drawn with the loaded UI font when available. */
export function buildScreenAtlas(theme: ArenaTheme, aniso = 4): CanvasTexture {
  const W = 1024, H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#05070b';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const font = (px: number): string => `italic 800 ${px}px Oxanium, 'Arial Black', Impact, sans-serif`;
  // top half: logo
  const grad = g.createLinearGradient(0, 40, 0, 230);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, srgb(theme.screenB));
  g.fillStyle = grad;
  g.font = font(132);
  g.fillText('BATTLEBOTS', W / 2, 140);
  g.fillStyle = srgb(theme.screenA);
  g.fillRect(W * 0.12, 232, W * 0.76, 8);
  g.font = `700 34px Oxanium, Arial, sans-serif`;
  g.fillStyle = '#cfd8e4';
  g.fillText('ROBOT PRIZE FIGHTING   //   LIVE', W / 2, 205);
  // bottom half: FIGHT chevrons
  g.fillStyle = srgb(theme.screenA);
  g.font = font(170);
  g.fillText('FIGHT!', W / 2, 390);
  g.fillStyle = srgb(theme.screenB);
  for (let k = 0; k < 6; k++) {
    const x = 70 + k * 36;
    g.beginPath();
    g.moveTo(x, 330);
    g.lineTo(x + 30, 380);
    g.lineTo(x, 430);
    g.lineTo(x + 14, 430);
    g.lineTo(x + 44, 380);
    g.lineTo(x + 14, 330);
    g.closePath();
    g.globalAlpha = 0.25 + k * 0.14;
    g.fill();
    g.globalAlpha = 1;
    g.save();
    g.translate(W - x, 0);
    g.scale(-1, 1);
    g.globalAlpha = 0.25 + k * 0.14;
    g.beginPath();
    g.moveTo(0, 330);
    g.lineTo(30, 380);
    g.lineTo(0, 430);
    g.lineTo(14, 430);
    g.lineTo(44, 380);
    g.lineTo(14, 330);
    g.closePath();
    g.fill();
    g.restore();
    g.globalAlpha = 1;
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  return t;
}
