import { CanvasTexture, LinearFilter, SRGBColorSpace, RepeatWrapping, type Texture } from 'three';
import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { MAKER_IDS, type MakerId } from '../../bots/data/types';
import type { ArenaTheme } from './themes';

const css = (hex: number): string => '#' + hex.toString(16).padStart(6, '0');
const FONT = (px: number, w = 800): string => `italic ${w} ${px}px Oxanium, 'Arial Black', Impact, sans-serif`;

// ---- procedural sponsor / maker logos -----------------------------------------------------------------------------------------
// Every logo is drawn inside a box of height `h` centred on (x, y): a glyph plus a wordmark. Real makers (the six frame builders)
// use their accent colour, the rest are in-universe fake sponsors.

interface Brand {
  name: string;
  color: string;
  glyph: (g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string) => void;
}

const poly = (g: CanvasRenderingContext2D, pts: number[], x: number, y: number, s: number): void => {
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    const px = x + pts[i] * s, py = y + pts[i + 1] * s;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
};

const GLYPHS: Record<string, Brand['glyph']> = {
  // slab with a cut corner
  kodiak: (g, x, y, s, c) => { g.fillStyle = c; poly(g, [-0.5, -0.5, 0.25, -0.5, 0.5, -0.2, 0.5, 0.5, -0.5, 0.5], x, y, s); g.fill(); g.fillStyle = '#000'; poly(g, [-0.3, -0.1, 0.3, -0.1, 0.3, 0.1, -0.3, 0.1], x, y, s); g.fill(); },
  // swept wind lines
  zephyr: (g, x, y, s, c) => { g.strokeStyle = c; g.lineWidth = s * 0.13; g.lineCap = 'round'; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(x - s * 0.5, y + i * s * 0.28); g.bezierCurveTo(x - s * 0.1, y + i * s * 0.28, x + s * 0.2, y + i * s * 0.28 - s * 0.18, x + s * 0.5, y + i * s * 0.12 - s * 0.1); g.stroke(); } },
  // claw (three blades)
  talon: (g, x, y, s, c) => { g.fillStyle = c; for (let i = -1; i <= 1; i++) { poly(g, [i * 0.28 - 0.1, 0.5, i * 0.28 + 0.12, 0.5, i * 0.28 + 0.34 + i * 0.04, -0.5], x, y, s); g.fill(); } },
  // bolt
  volta: (g, x, y, s, c) => { g.fillStyle = c; poly(g, [0.1, -0.55, -0.35, 0.1, -0.02, 0.1, -0.12, 0.55, 0.35, -0.12, 0.03, -0.12], x, y, s); g.fill(); },
  // shield
  aegis: (g, x, y, s, c) => { g.fillStyle = c; poly(g, [-0.45, -0.45, 0.45, -0.45, 0.45, 0.05, 0, 0.55, -0.45, 0.05], x, y, s); g.fill(); g.fillStyle = '#000'; poly(g, [-0.2, -0.22, 0.2, -0.22, 0.2, 0.0, 0, 0.26, -0.2, 0.0], x, y, s); g.fill(); },
  // gear
  scrapyard: (g, x, y, s, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, s * 0.36, 0, Math.PI * 2); g.fill(); for (let i = 0; i < 8; i++) { g.save(); g.translate(x, y); g.rotate((i / 8) * Math.PI * 2); g.fillRect(-s * 0.09, -s * 0.52, s * 0.18, s * 0.2); g.restore(); } g.fillStyle = '#000'; g.beginPath(); g.arc(x, y, s * 0.15, 0, Math.PI * 2); g.fill(); },
  drop: (g, x, y, s, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(x, y - s * 0.55); g.bezierCurveTo(x + s * 0.55, y + s * 0.05, x + s * 0.4, y + s * 0.5, x, y + s * 0.5); g.bezierCurveTo(x - s * 0.4, y + s * 0.5, x - s * 0.55, y + s * 0.05, x, y - s * 0.55); g.fill(); },
  ring: (g, x, y, s, c) => { g.strokeStyle = c; g.lineWidth = s * 0.17; g.beginPath(); g.arc(x, y, s * 0.36, 0, Math.PI * 2); g.stroke(); g.fillStyle = c; g.beginPath(); g.arc(x, y, s * 0.1, 0, Math.PI * 2); g.fill(); },
  hex: (g, x, y, s, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; g.lineTo(x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.5); } g.closePath(); g.fill(); g.fillStyle = '#000'; g.fillRect(x - s * 0.2, y - s * 0.07, s * 0.4, s * 0.14); },
  chev: (g, x, y, s, c) => { g.fillStyle = c; for (let i = 0; i < 2; i++) { poly(g, [-0.5 + i * 0.4, -0.5, -0.2 + i * 0.4, -0.5, 0.1 + i * 0.4, 0, -0.2 + i * 0.4, 0.5, -0.5 + i * 0.4, 0.5, -0.2 + i * 0.4, 0], x, y, s); g.fill(); } },
  star: (g, x, y, s, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const r = i % 2 ? 0.22 : 0.55; g.lineTo(x + Math.cos(a) * s * r, y + Math.sin(a) * s * r); } g.closePath(); g.fill(); },
  anvil: (g, x, y, s, c) => { g.fillStyle = c; poly(g, [-0.55, -0.35, 0.55, -0.35, 0.35, -0.1, 0.15, 0.0, 0.2, 0.3, 0.4, 0.5, -0.4, 0.5, -0.2, 0.3, -0.15, 0.0, -0.4, -0.1], x, y, s); g.fill(); },
};

const SPONSORS: Brand[] = [
  ...MAKER_IDS.map((id: MakerId) => ({ name: MANUFACTURERS[id].name, color: css(MANUFACTURERS[id].accent), glyph: GLYPHS[id] })),
  { name: 'VOLT-COLA', color: '#ff3b3b', glyph: GLYPHS.drop },
  { name: 'IRONWORKS', color: '#d9dde4', glyph: GLYPHS.anvil },
  { name: 'TURBO OIL', color: '#ffd23a', glyph: GLYPHS.ring },
  { name: 'HYDRA-X', color: '#35e0c0', glyph: GLYPHS.hex },
  { name: 'NOVA TIRE', color: '#ff8a1f', glyph: GLYPHS.chev },
  { name: 'GRIT ENERGY', color: '#b6ff3b', glyph: GLYPHS.star },
];

/** draw one logo; returns its drawn width */
export function drawBrand(g: CanvasRenderingContext2D, b: Brand, x: number, y: number, h: number): number {
  g.save();
  b.glyph(g, x + h * 0.5, y, h * 0.78, b.color);
  g.fillStyle = '#f3f5f8';
  g.font = FONT(h * 0.62, 800);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(b.name, x + h * 1.12, y + h * 0.03);
  const w = g.measureText(b.name).width + h * 1.12;
  g.restore();
  return w;
}

function brandWidth(g: CanvasRenderingContext2D, b: Brand, h: number): number {
  g.save();
  g.font = FONT(h * 0.62, 800);
  const w = g.measureText(b.name).width + h * 1.12;
  g.restore();
  return w;
}

/** the sponsor strip is a row of this many equal cells (4:1 each), one logo centred per cell */
export const STRIP_CELLS = 8;

/**
 * Seamless LED ribbon texture (4096x128): STRIP_CELLS cells of 512x128, one sponsor centred in each, so a ribbon quad that spans a whole
 * number of cells never cuts a name (the octagon corners / posts land between two cells; see ribbonRing in structure.ts).
 */
export function buildSponsorStrip(theme: ArenaTheme, aniso = 4, order = 0): CanvasTexture {
  const CW = 512, H = 128, W = CW * STRIP_CELLS;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#04060a';
  g.fillRect(0, 0, W, H);
  const all = SPONSORS.slice(order).concat(SPONSORS.slice(0, order));
  const h = 74;
  for (let i = 0; i < STRIP_CELLS; i++) {
    const b = all[i % all.length];
    const bw = brandWidth(g, b, h);
    const sc = Math.min(1, (CW - 130) / bw);
    g.save();
    g.translate(i * CW + CW / 2, H * 0.5 - 2);
    g.scale(sc, sc);
    drawBrand(g, b, -bw / 2, 0, h);
    g.restore();
    // hairline tick between cells (the corner posts hide the ones on the octagon vertices)
    g.fillStyle = css(theme.led);
    g.globalAlpha = 0.5;
    g.fillRect(i * CW - 2, H * 0.32, 4, H * 0.36);
    g.globalAlpha = 1;
  }
  g.fillStyle = css(theme.led);
  g.fillRect(0, H - 10, W, 4);
  g.fillStyle = css(theme.led2);
  g.fillRect(0, 6, W, 2);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  return t;
}

// ---- screens: static atlas + the live match card ----------------------------------------------------------------------------

/** 1024x1024 static atlas: top half BATTLEBOTS logo card, bottom half sponsor reel. Panels are 2:1, drawn with the screens' look. */
export function buildScreenAtlas2(theme: ArenaTheme, aniso = 4): CanvasTexture {
  const W = 1024, H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#05070b';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // panel 0 (canvas top): logo
  const grad = g.createLinearGradient(0, 120, 0, 340);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(1, css(theme.screenB));
  g.fillStyle = grad;
  g.font = FONT(150);
  g.fillText('BATTLEBOTS', W / 2, 220);
  g.fillStyle = css(theme.screenA);
  g.fillRect(W * 0.1, 318, W * 0.8, 10);
  g.font = FONT(36, 700);
  g.fillStyle = '#cfd8e4';
  g.fillText('ROBOT PRIZE FIGHTING   //   LIVE', W / 2, 372);
  g.fillStyle = css(theme.screenB);
  for (let k = 0; k < 5; k++) {
    for (const s of [-1, 1]) {
      g.globalAlpha = 0.2 + k * 0.16;
      const x = s < 0 ? 40 + k * 32 : W - 40 - k * 32;
      poly(g, s < 0 ? [0, -40, 22, 0, 0, 40, 12, 40, 34, 0, 12, -40] : [0, -40, -22, 0, 0, 40, -12, 40, -34, 0, -12, -40], x, 256, 1);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  // panel 1 (canvas bottom): sponsor reel, 2 rows of logos
  const rows = [[0, 1, 2], [3, 4, 5]];
  rows.forEach((row, r) => {
    const y = 512 + 190 + r * 170;
    const h = 92;
    const widths = row.map((i) => brandWidth(g, SPONSORS[i], h));
    const total = widths.reduce((a, b) => a + b, 0);
    const gap = (W - total) / (row.length + 1);
    let x = gap;
    row.forEach((i, k) => {
      drawBrand(g, SPONSORS[i], x, y, h);
      x += widths[k] + gap;
    });
  });
  g.font = FONT(26, 700);
  g.fillStyle = css(theme.screenA);
  g.fillText('OFFICIAL FRAME PARTNERS', W / 2, 512 + 70);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  return t;
}

export interface ScreenInfo {
  nameA: string;
  nameB: string;
  makerA: string;
  makerB: string;
  /** 0..1 */
  hpA: number;
  hpB: number;
  round: number;
  rounds: number;
  /** 'FIGHT' | 'K.O.' | 'ROUND END' ... free banner (optional) */
  banner?: string;
  colA: number;
  colB: number;
}

/**
 * The live match card (1024x512 canvas): fighter names + frame makers, two health bars, round pips and an optional banner.
 * Redrawn only when something visible changed and at most 4 times a second, so it costs one small texture upload now and then.
 */
export class MatchCard {
  readonly texture: CanvasTexture;
  private c = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private key = '';
  private since = 1;
  private pending: ScreenInfo | null = null;
  private shown: { a: number; b: number } = { a: 1, b: 1 };

  constructor(private theme: ArenaTheme, aniso = 4) {
    this.c.width = 1024;
    this.c.height = 512;
    this.g = this.c.getContext('2d')!;
    this.texture = new CanvasTexture(this.c);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.anisotropy = aniso;
    this.draw(null);
  }

  set(info: ScreenInfo): void {
    this.pending = info;
  }

  update(dt: number): void {
    this.since += dt;
    if (!this.pending || this.since < 0.25) return;
    const i = this.pending;
    // ease the bars so a big hit reads as a drain, not a jump
    this.shown.a += (i.hpA - this.shown.a) * 0.5;
    this.shown.b += (i.hpB - this.shown.b) * 0.5;
    const key = [i.nameA, i.nameB, i.round, i.banner ?? '', Math.round(this.shown.a * 80), Math.round(this.shown.b * 80)].join('|');
    if (key === this.key) return;
    this.key = key;
    this.since = 0;
    this.draw(i);
  }

  private draw(i: ScreenInfo | null): void {
    const g = this.g;
    const W = 1024, H = 512;
    const th = this.theme;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#05070b';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle';
    if (!i) {
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = FONT(120);
      g.fillText('BATTLEBOTS', W / 2, H / 2);
      this.texture.needsUpdate = true;
      return;
    }
    const colA = css(i.colA), colB = css(i.colB);
    // diagonal colour panels behind each fighter
    g.fillStyle = colA;
    g.globalAlpha = 0.2;
    poly(g, [0, 0, 500, 0, 440, 340, 0, 340], 0, 0, 1);
    g.fill();
    g.fillStyle = colB;
    poly(g, [1024, 0, 524, 0, 584, 340, 1024, 340], 0, 0, 1);
    g.fill();
    g.globalAlpha = 1;
    // names
    const fit = (t: string, max: number, px: number): number => {
      g.font = FONT(px);
      while (g.measureText(t).width > max && px > 30) { px -= 4; g.font = FONT(px); }
      return px;
    };
    g.textAlign = 'left';
    g.fillStyle = '#ffffff';
    fit(i.nameA.toUpperCase(), 372, 84);
    g.fillText(i.nameA.toUpperCase(), 36, 130);
    g.textAlign = 'right';
    fit(i.nameB.toUpperCase(), 372, 84);
    g.fillText(i.nameB.toUpperCase(), W - 36, 130);
    g.font = FONT(34, 700);
    g.textAlign = 'left';
    g.fillStyle = colA;
    g.fillText(i.makerA.toUpperCase() + ' FRAME', 38, 206);
    g.textAlign = 'right';
    g.fillStyle = colB;
    g.fillText(i.makerB.toUpperCase() + ' FRAME', W - 38, 206);
    // centre: VS + round
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    g.font = FONT(80);
    g.fillText('VS', W / 2, 130);
    g.font = FONT(34, 700);
    g.fillStyle = css(th.screenA);
    g.fillText(i.banner ?? `ROUND ${i.round} / ${i.rounds}`, W / 2, 206);
    // health bars
    const bar = (x: number, w: number, v: number, col: string, rtl: boolean): void => {
      g.fillStyle = '#10151d';
      g.fillRect(x, 290, w, 54);
      const fw = Math.max(0, Math.min(1, v)) * (w - 8);
      const grad = g.createLinearGradient(x, 0, x + w, 0);
      grad.addColorStop(0, col);
      grad.addColorStop(1, '#ffffff');
      g.fillStyle = v < 0.25 ? '#ff3b30' : col;
      g.fillRect(rtl ? x + w - 4 - fw : x + 4, 294, fw, 46);
      g.fillStyle = 'rgba(255,255,255,0.28)';
      g.fillRect(rtl ? x + w - 4 - fw : x + 4, 294, fw, 12);
      g.fillStyle = 'rgba(0,0,0,0.5)';
      for (let k = 1; k < 10; k++) g.fillRect(x + (w * k) / 10 - 1, 294, 3, 46);
    };
    bar(36, 440, this.shown.a, colA, false);
    bar(W - 36 - 440, 440, this.shown.b, colB, true);
    // round pips
    for (let r = 0; r < i.rounds; r++) {
      g.fillStyle = r < i.round ? css(th.screenA) : '#27303c';
      g.beginPath();
      g.arc(W / 2 - ((i.rounds - 1) * 30) / 2 + r * 30, 318, 9, 0, Math.PI * 2);
      g.fill();
    }
    // lower strip: sponsors line
    g.fillStyle = css(th.led);
    g.fillRect(0, 392, W, 6);
    g.fillStyle = '#9fb0c4';
    g.font = FONT(34, 700);
    g.textAlign = 'center';
    g.fillText('LIVE FROM THE ARENA   //   ROBOT PRIZE FIGHTING', W / 2, 452);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

export type { Texture };
