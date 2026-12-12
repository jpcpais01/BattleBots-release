/**
 * Inline SVG icon set (24 x 24 grid, 2 px strokes, round joins, `currentColor`). Authored for this game: no emoji, no glyph icons.
 * `icon('name')` returns markup, `iconEl('name')` an element. Size comes from the parent's font-size (`.ic` is 1em square).
 */

/** a cog: `teeth` trapezoid teeth around a body circle (computed, so the outline is exact) */
function gearPath(teeth = 8, rIn = 6.9, rOut = 9.4, cx = 12, cy = 12): string {
  const step = (Math.PI * 2) / teeth;
  const a0 = step * 0.17;
  const a1 = step * 0.33;
  const p = (r: number, a: number): string => `${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`;
  let d = '';
  for (let i = 0; i < teeth; i++) {
    const c = i * step - Math.PI / 2;
    d += `${i ? 'L' : 'M'}${p(rIn, c - step / 2 + a0)}L${p(rIn, c - a1)}L${p(rOut, c - a0)}L${p(rOut, c + a0)}L${p(rIn, c + a1)}L${p(rIn, c + step / 2 - a0)}`;
  }
  return d + 'Z';
}

const F = 'fill="currentColor" stroke="none"';

export const ICONS = {
  back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  chevR: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  chevD: '<path d="M5.5 9.5L12 16l6.5-6.5"/>',
  chevU: '<path d="M5.5 14.5L12 8l6.5 6.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.6 4.6L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: `<path d="M8 5v14l11-7z" ${F}/>`,
  pause: `<rect x="6" y="4.5" width="4.2" height="15" rx="1.3" ${F}/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.3" ${F}/>`,
  skip: `<path d="M5 5.2v13.6l10-6.8z" ${F}/><path d="M19 5.5v13"/>`,
  ff: `<path d="M3.5 6v12l8-6z" ${F}/><path d="M12.5 6v12l8-6z" ${F}/>`,
  lock: `<rect x="5" y="10.5" width="14" height="10" rx="2.6"/><path d="M8.4 10.5V8a3.6 3.6 0 017.2 0v2.5"/><circle cx="12" cy="15.5" r="1.3" ${F}/>`,
  unlock: `<rect x="5" y="10.5" width="14" height="10" rx="2.6"/><path d="M8.4 10.5V8a3.6 3.6 0 016.9-1.4"/><circle cx="12" cy="15.5" r="1.3" ${F}/>`,
  star: `<path d="M12 2.6l2.9 6 6.5.9-4.8 4.6 1.2 6.5L12 17.4l-5.8 3.2 1.2-6.5L2.6 9.5l6.5-.9z" ${F}/>`,
  gear: `<path d="${gearPath()}"/><circle cx="12" cy="12" r="3"/>`,
  volume: `<path d="M4 9.6h3.4L12 5.6v12.8l-4.6-4H4z" ${F}/><path d="M15.6 9.2a4 4 0 010 5.6M18.3 6.6a7.6 7.6 0 010 10.8"/>`,
  music: `<path d="M9 17V6.2l10-2V15"/><circle cx="6.7" cy="17.2" r="2.5" ${F}/><circle cx="16.7" cy="15.2" r="2.5" ${F}/>`,
  vibrate: '<rect x="8" y="3.5" width="8" height="17" rx="2.2"/><path d="M4.5 8.5v7M19.5 8.5v7M1.8 10.5v3M22.2 10.5v3"/>',
  gauge: `<path d="M4.2 17.2a8.6 8.6 0 1115.6 0"/><path d="M12 14l3.8-4.2"/><circle cx="12" cy="14.2" r="1.5" ${F}/>`,
  monitor: '<rect x="3" y="4.5" width="18" height="12" rx="2.2"/><path d="M8.5 20h7M12 16.5V20"/>',
  reset: '<path d="M4.6 12.4A7.5 7.5 0 1012 4.5H8.6"/><path d="M11 1.8L8.4 4.5 11 7.2"/>',
  info: `<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.9" r="1.1" ${F}/>`,
  warn: `<path d="M12 3.6l9.4 16.4H2.6z"/><path d="M12 10v4.6"/><circle cx="12" cy="17.4" r="1" ${F}/>`,
  dice: `<rect x="4.5" y="4.5" width="15" height="15" rx="3.6"/><g ${F}><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="9" cy="15" r="1.2"/><circle cx="15" cy="15" r="1.2"/></g>`,
  bolt: `<path d="M13.2 2.6L5.4 13.4h5.8l-1 8 8.4-11.2h-5.9z" ${F}/>`,
  trophy: '<path d="M7.2 4h9.6v5.2a4.8 4.8 0 01-9.6 0z"/><path d="M7.2 6H4v1.6a3.6 3.6 0 003.6 3.6M16.8 6H20v1.6a3.6 3.6 0 01-3.6 3.6"/><path d="M12 14v3.8M8.4 20.4h7.2M9.4 17.8h5.2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><ellipse cx="12" cy="12" rx="4.2" ry="9"/>',
  nut: '<path d="M12 2.8l7.9 4.5v9.4L12 21.2l-7.9-4.5V7.3z"/><circle cx="12" cy="12" r="3.3"/>',
  bag: '<path d="M4.8 8.2h14.4l-1.1 12.3H5.9z"/><path d="M8.6 8.2V7.4a3.4 3.4 0 016.8 0v.8"/>',
  user: '<circle cx="12" cy="8.3" r="3.8"/><path d="M4.5 20.5a7.5 7.5 0 0115 0"/>',
  // body slots
  head: `<path d="M6.5 9.4A5.5 5.5 0 0112 4a5.5 5.5 0 015.5 5.4V15a3 3 0 01-3 3h-5a3 3 0 01-3-3z"/><rect x="8.2" y="10.2" width="7.6" height="3" rx="1" ${F}/><path d="M10 18v2.6h4V18M4 10.5v3.5M20 10.5v3.5"/>`,
  chest: `<path d="M4.4 6.8L8 4.4h8l3.6 2.4-1.6 7.6-3.3 4.6H9.3L6 14.4z"/><circle cx="12" cy="11.2" r="2.6" ${F}/>`,
  core: `<circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="2.9" ${F}/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3"/>`,
  arms: `<path d="M6 20.2V12a4.2 4.2 0 014.2-4.2H15"/><circle cx="6" cy="12.4" r="2.3" ${F}/><circle cx="6" cy="20" r="1.6" ${F}/><rect x="15.2" y="4.6" width="5.2" height="6.4" rx="1.6" ${F}/>`,
  fists: '<path d="M6.4 11.6V9a1.9 1.9 0 013.8 0 1.9 1.9 0 013.8 0 1.9 1.9 0 013.8 0v6.6a4.4 4.4 0 01-4.4 4.4h-2.6a4.4 4.4 0 01-4.4-4.4z"/><path d="M10.2 9.2v3.4M14 9.2v3.4"/>',
  legs: '<path d="M6.2 3.6h4.4v9.4l-1.1 3.8 1.6 3.6H4.6l1.7-3.6-.1-3.8zM17.8 3.6h-4.4v9.4l1.1 3.8-1.6 3.6h6.6l-1.7-3.6.1-3.8z"/>',
  // fighting styles
  balanced: '<path d="M12 4v16M7 20h10M5.2 7.2h13.6"/><path d="M5.2 7.2L2.8 13a3 3 0 004.8 0z"/><path d="M18.8 7.2L16.4 13a3 3 0 004.8 0z"/>',
  aggressor: '<path d="M5.5 5.5L12 12l-6.5 6.5M12.5 5.5L19 12l-6.5 6.5"/>',
  counter: '<path d="M19 7.5H10.2a4.2 4.2 0 000 8.4H18"/><path d="M14.6 12L18.4 15.9l-3.8 3.9"/>',
  outboxer: '<path d="M10 14L4.5 19.5M4.5 14.5v5h5M14 10l5.5-5.5M14.5 4.5h5v5"/>',
  brawler: '<path d="M6.4 11.6V9a1.9 1.9 0 013.8 0 1.9 1.9 0 013.8 0 1.9 1.9 0 013.8 0v6.6a4.4 4.4 0 01-4.4 4.4h-2.6a4.4 4.4 0 01-4.4-4.4z"/><path d="M3 5l2 2M12 2.2v2.2M21 5l-2 2"/>',
  limb: `<circle cx="12" cy="12" r="7"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/><circle cx="12" cy="12" r="1.5" ${F}/>`,
} as const;

export type IconName = keyof typeof ICONS;

export const icon = (name: IconName, cls = ''): string =>
  `<svg class="ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

export function iconEl(name: IconName, cls = ''): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = icon(name, cls);
  return t.content.firstElementChild as SVGSVGElement;
}

/** the credits coin (flat two-tone, fixed colours so it reads on any surface) */
export const COIN = '<svg class="ic coin" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10.4" fill="#e08a0c"/><circle cx="12" cy="11.2" r="10.4" fill="#ffc43a"/><circle cx="12" cy="11.4" r="7.2" fill="none" stroke="#c97a08" stroke-width="1.7"/><path d="M12.9 6.6L8.6 12.4h3.1l-.7 4.6 4.4-6h-3.2z" fill="#fff0c0"/></svg>';
export const coinEl = (): SVGSVGElement => {
  const t = document.createElement('template');
  t.innerHTML = COIN;
  return t.content.firstElementChild as SVGSVGElement;
};

/** brand emblem: an arena-octagon helmet with a glowing visor */
export const LOGO_MARK =
  '<svg class="logo-mark" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3l24 8.6v22.8L32 61 8 34.4V11.6z" fill="#161b26"/><path d="M32 3l24 8.6v22.8L32 61 8 34.4V11.6z" fill="none" stroke="#ffb020" stroke-width="3" stroke-linejoin="round"/><path d="M15 25.5h34l-3.6 9H18.6z" fill="#ffb020"/><path d="M21 42l11 8.6L43 42" fill="none" stroke="#ffffff" stroke-opacity=".9" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 17l13-4.6L45 17" fill="none" stroke="#ffffff" stroke-opacity=".9" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** slot icons keyed by slot id (garage, shop, cup screens) */
export const SLOT_ICON_NAME = { head: 'head', chest: 'chest', core: 'core', arms: 'arms', fists: 'fists', legs: 'legs' } as const;
