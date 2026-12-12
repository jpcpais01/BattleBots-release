import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, ClampToEdgeWrapping } from 'three';

/**
 * Decal / stencil atlas used by the bot shader (and a few arena props). Drawn with canvas 2D at boot: 4 columns x 8 rows of 256x128 cells,
 * white ink on transparent (the shader reads alpha and tints it). Cell indices are the `Decal` constants.
 */
export const Decal = {
  NONE: 0,
  KODIAK: 1,
  ZEPHYR: 2,
  TALON: 3,
  VOLTA: 4,
  AEGIS: 5,
  SCRAP: 6,
  CHEVRON: 7,
  WARN: 8,
  VOLT: 9,
  DANGER: 10,
  CAUTION: 11,
  ARROWS: 12,
  BARCODE: 13,
  N07: 14,
  N13: 15,
  N44: 16,
  N88: 17,
  N99: 18,
  SERIAL: 19,
  CLAW: 20,
  SHIELD: 21,
  PAW: 22,
  WING: 23,
  BOLT: 24,
  TARGET: 25,
  NOSTEP: 26,
  HOT: 27,
  GRID: 28,
  HYDRAULIC: 29,
  ROTATE: 30,
  STRIPES: 31,
} as const;

export const DECAL_COLS = 4;
export const DECAL_ROWS = 8;
const CW = 256;
const CH = 128;

/** Ink selector values for the aDec.w channel (see the shader). */
export const Ink = { DARK: 0, LIGHT: 1, SECOND: 2, PRIMARY: 3, GLOW: 4 } as const;

let tex: CanvasTexture | null = null;

export function getDecalTexture(): CanvasTexture {
  if (tex) return tex;
  const cv = document.createElement('canvas');
  cv.width = CW * DECAL_COLS;
  cv.height = CH * DECAL_ROWS;
  const c = cv.getContext('2d')!;
  c.clearRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#fff';
  c.strokeStyle = '#fff';
  const cell = (id: number, fn: (x: number, y: number) => void): void => {
    const col = id % DECAL_COLS, row = Math.floor(id / DECAL_COLS);
    c.save();
    c.beginPath();
    c.rect(col * CW, row * CH, CW, CH);
    c.clip();
    c.translate(col * CW, row * CH);
    c.fillStyle = '#fff';
    c.strokeStyle = '#fff';
    c.lineJoin = 'miter';
    fn(CW, CH);
    c.restore();
  };
  const text = (s: string, font: string, x: number, y: number, size: number, spacing = 0, maxW = CW - 20): void => {
    c.font = `${font.replace('$', String(size))}`;
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.letterSpacing = `${spacing}px`;
    // trailing letter-spacing is part of the measured width but not of the ink: discount it so the ink centres and fits its cell
    const m = c.measureText(s);
    const inkW = m.width - spacing;
    if (inkW > maxW) {
      // long words shrink uniformly (height follows width, no extreme squash) down to 70%, then squash the rest horizontally
      const k = maxW / inkW;
      const ku = Math.max(k, 0.7);
      c.save();
      c.translate(x + spacing * 0.5 * k, y);
      c.scale(k, ku);
      c.fillText(s, 0, 0);
      c.restore();
    } else c.fillText(s, x, y);
    c.letterSpacing = '0px';
  };
  const BC = 'italic 900 $px "Barlow Condensed", Impact, sans-serif';
  const OX = '800 $px Oxanium, "Arial Black", sans-serif';
  const poly = (pts: number[][], fill = true): void => {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.closePath();
    if (fill) c.fill();
    else c.stroke();
  };

  // maker wordmarks
  cell(Decal.KODIAK, (w, h) => text('KODIAK', BC, w / 2, h / 2 + 2, 112, 4));
  cell(Decal.ZEPHYR, (w, h) => text('ZEPHYR', OX, w / 2, h / 2, 78, 10));
  cell(Decal.TALON, (w, h) => text('TALON', BC, w / 2, h / 2 + 2, 118, 6));
  cell(Decal.VOLTA, (w, h) => text('VOLTA', OX, w / 2, h / 2, 82, 12));
  cell(Decal.AEGIS, (w, h) => text('AEGIS', OX, w / 2, h / 2, 82, 10));
  cell(Decal.SCRAP, (w, h) => text('SCRAPYARD', BC, w / 2, h / 2 + 2, 84, 2, CW - 56));
  // chevrons
  cell(Decal.CHEVRON, (w, h) => {
    for (let i = 0; i < 4; i++) {
      const x = 30 + i * 52;
      poly([[x, 14], [x + 34, 14], [x + 70, h / 2], [x + 34, h - 14], [x, h - 14], [x + 36, h / 2]]);
    }
  });
  // warning triangle with !
  cell(Decal.WARN, (w, h) => {
    const cx = w / 2;
    c.lineWidth = 12;
    c.lineJoin = 'round';
    poly([[cx, 8], [cx + 62, h - 10], [cx - 62, h - 10]], false);
    c.fillRect(cx - 6, 42, 12, 40);
    c.beginPath();
    c.arc(cx, 96, 7.5, 0, 7);
    c.fill();
  });
  // high voltage
  cell(Decal.VOLT, (w, h) => {
    const cx = w / 2;
    c.lineWidth = 12;
    c.lineJoin = 'round';
    poly([[cx, 8], [cx + 62, h - 10], [cx - 62, h - 10]], false);
    poly([[cx + 10, 30], [cx - 14, 74], [cx + 2, 74], [cx - 10, 106], [cx + 22, 60], [cx + 5, 60], [cx + 16, 30]]);
  });
  cell(Decal.DANGER, (w, h) => text('DANGER', OX, w / 2, h / 2, 76, 6));
  cell(Decal.CAUTION, (w, h) => text('CAUTION', OX, w / 2, h / 2, 66, 5));
  // stacked up arrows
  cell(Decal.ARROWS, (w, h) => {
    for (let i = 0; i < 3; i++) {
      const cx = 60 + i * 68;
      poly([[cx, 10], [cx + 34, 52], [cx + 12, 52], [cx + 12, h - 12], [cx - 12, h - 12], [cx - 12, 52], [cx - 34, 52]]);
    }
  });
  // barcode
  cell(Decal.BARCODE, (w, h) => {
    let x = 28;
    let k = 7;
    while (x < w - 28) {
      k = (k * 1103515245 + 12345) & 0x7fffffff;
      const bw = 3 + (k % 4) * 2;
      c.fillRect(x, 18, bw, h - 36);
      x += bw + 3 + ((k >> 4) % 3) * 2;
    }
  });
  // numbers
  for (const [id, s] of [[Decal.N07, '07'], [Decal.N13, '13'], [Decal.N44, '44'], [Decal.N88, '88'], [Decal.N99, '99']] as const) cell(id, (w, h) => text(s, BC, w / 2, h / 2 + 4, 132, 2));
  cell(Decal.SERIAL, (w, h) => {
    text('SN 0047-KX', OX, w / 2, 46, 38, 3);
    c.fillRect(24, 76, w - 48, 4);
    text('MFG 2041 / LOT 7', OX, w / 2, 100, 22, 2);
  });
  // claw (talon): three slashes
  cell(Decal.CLAW, (w, h) => {
    for (let i = 0; i < 3; i++) {
      const x = 96 + i * 30;
      poly([[x + 28, 6], [x + 6, h - 6], [x - 14, h - 6], [x + 6, 6]].map((p) => [p[0] + 0, p[1]]));
    }
  });
  // shield (aegis)
  cell(Decal.SHIELD, (w, h) => {
    const cx = w / 2;
    c.lineWidth = 9;
    c.lineJoin = 'round';
    poly([[cx - 44, 10], [cx + 44, 10], [cx + 44, 62], [cx, h - 8], [cx - 44, 62]], false);
    poly([[cx - 22, 30], [cx + 22, 30], [cx + 22, 58], [cx, 84], [cx - 22, 58]]);
  });
  // paw (kodiak)
  cell(Decal.PAW, (w, h) => {
    const cx = w / 2;
    c.beginPath();
    c.ellipse(cx, 84, 36, 28, 0, 0, 7);
    c.fill();
    for (const [dx, dy, r] of [[-52, 46, 12], [-20, 26, 14], [20, 26, 14], [52, 46, 12]]) {
      c.beginPath();
      c.ellipse(cx + dx, dy, r, r * 1.2, 0, 0, 7);
      c.fill();
    }
  });
  // wing (zephyr)
  cell(Decal.WING, (w, h) => {
    for (let i = 0; i < 4; i++) poly([[40 + i * 6, 14 + i * 22], [216 - i * 12, 8 + i * 20], [200 - i * 14, 22 + i * 22], [44 + i * 6, 32 + i * 22]]);
  });
  // lightning in circle (volta)
  cell(Decal.BOLT, (w, h) => {
    const cx = w / 2;
    c.lineWidth = 9;
    c.beginPath();
    c.arc(cx, h / 2, 54, 0, 7);
    c.stroke();
    poly([[cx + 12, 22], [cx - 22, 70], [cx - 2, 70], [cx - 14, 106], [cx + 26, 54], [cx + 4, 54], [cx + 20, 22]]);
  });
  // target
  cell(Decal.TARGET, (w, h) => {
    const cx = w / 2, cy = h / 2;
    c.lineWidth = 7;
    c.beginPath(); c.arc(cx, cy, 50, 0, 7); c.stroke();
    c.beginPath(); c.arc(cx, cy, 24, 0, 7); c.stroke();
    c.fillRect(cx - 62, cy - 3, 38, 6); c.fillRect(cx + 24, cy - 3, 38, 6);
    c.fillRect(cx - 3, cy - 60, 6, 30); c.fillRect(cx - 3, cy + 30, 6, 30);
  });
  cell(Decal.NOSTEP, (w, h) => { text('NO STEP', OX, w / 2, h / 2, 62, 4); });
  cell(Decal.HOT, (w, h) => { text('HOT', BC, w / 2, h / 2 + 2, 120, 8); });
  // grid of dots
  cell(Decal.GRID, (w, h) => {
    for (let y = 0; y < 5; y++) for (let x = 0; x < 12; x++) { c.beginPath(); c.arc(30 + x * 18.5, 22 + y * 21, 5.5, 0, 7); c.fill(); }
  });
  cell(Decal.HYDRAULIC, (w, h) => { text('HYDRAULIC', OX, w / 2, h / 2, 46, 3); });
  // rotation arrows
  cell(Decal.ROTATE, (w, h) => {
    const cx = w / 2, cy = h / 2;
    c.lineWidth = 14;
    for (const a0 of [0.3, Math.PI + 0.3]) {
      c.beginPath(); c.arc(cx, cy, 40, a0, a0 + 2.2); c.stroke();
      const a1 = a0 + 2.2;
      poly([[cx + Math.cos(a1) * 40 + Math.cos(a1 + 1.57) * 20, cy + Math.sin(a1) * 40 + Math.sin(a1 + 1.57) * 20], [cx + Math.cos(a1) * 54, cy + Math.sin(a1) * 54], [cx + Math.cos(a1) * 26, cy + Math.sin(a1) * 26]]);
    }
  });
  // diagonal stripes block
  cell(Decal.STRIPES, (w, h) => {
    c.save();
    c.beginPath(); c.rect(8, 8, w - 16, h - 16); c.clip();
    for (let i = -6; i < 12; i++) poly([[i * 26, h], [i * 26 + 14, h], [i * 26 + 14 + h, 0], [i * 26 + h, 0]]);
    c.restore();
  });

  tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.premultiplyAlpha = false;
  return tex;
}
