import { MANUFACTURERS } from '../bots/data/manufacturers';
import { getPart } from '../bots/data/parts';
import { deriveStats, type DerivedStats } from '../bots/data/stats';
import type { BotBuild, MakerId } from '../bots/data/types';
import { haptics } from '../core/haptics';
import { sfx } from '../combat/sfxEvents';
import type { UiSoundKind } from '../combat/sfxEvents';
import { h, hex, fmt, svg, type Child } from './dom';

// ---- buttons ----------------------------------------------------------------------------------------

export interface BtnOpts {
  primary?: boolean;
  big?: boolean;
  sm?: boolean;
  ghost?: boolean;
  icon?: boolean;
  warn?: boolean;
  stack?: boolean;
  sub?: string;
  snd?: UiSoundKind | 'none';
  cls?: string;
  accent?: number;
  onClick?: (e: MouseEvent) => void;
  title?: string;
}

/** press feedback (click sound + haptic tick) is attached once, globally, by `installPressFeedback` */
export function button(label: Child, o: BtnOpts = {}): HTMLButtonElement {
  const b = h('button', {
    class: ['btn', o.primary && 'primary', o.big && 'big', o.sm && 'sm', o.ghost && 'ghost', o.icon && 'icon', o.warn && 'warn', o.stack && 'stack', o.cls].filter(Boolean).join(' '),
    type: 'button',
    'aria-label': o.title,
    data: { snd: o.snd ?? 'click' },
  }, h('span', null, label), o.sub ? h('span', { class: 'sub' }, o.sub) : null);
  if (o.accent !== undefined) b.style.setProperty('--ac', hex(o.accent));
  if (o.onClick) b.addEventListener('click', (e) => !b.classList.contains('disabled') && o.onClick!(e));
  return b;
}

export function installPressFeedback(root: HTMLElement): void {
  root.addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.btn,.seg button,.tab,.pressable');
    if (!b || b.classList.contains('disabled') || (b as HTMLButtonElement).disabled) return;
    b.classList.add('pressed');
    const rel = (): void => {
      b.classList.remove('pressed');
      window.removeEventListener('pointerup', rel);
      window.removeEventListener('pointercancel', rel);
    };
    window.addEventListener('pointerup', rel);
    window.addEventListener('pointercancel', rel);
    const snd = b.dataset.snd ?? 'click';
    if (snd !== 'none') sfx('sfx:ui', { kind: snd as UiSoundKind });
    haptics.play('light', 0.6);
  });
}

// ---- small pieces -----------------------------------------------------------------------------------

export function stars(n: number, max = 3): HTMLElement {
  const s = h('span', { class: 'stars' });
  for (let i = 0; i < max; i++) s.appendChild(h('i', { class: i < n ? 'on' : '' }, '★'));
  return s;
}

export function makerTag(maker: MakerId): HTMLElement {
  const m = MANUFACTURERS[maker];
  const t = h('span', { class: 'tag ac' }, m.name);
  t.style.setProperty('--ac', hex(m.accent));
  return t;
}

export function creditsChip(initial: number): { el: HTMLElement; set: (n: number, bump?: boolean) => void } {
  const val = h('span', { class: 'num' }, fmt(initial));
  const el = h('div', { class: 'chip' }, h('span', { class: 'coin' }), val);
  let cur = initial;
  return {
    el,
    set(n, bump = true) {
      if (n === cur) return;
      const up = n > cur;
      cur = n;
      val.textContent = fmt(n);
      if (bump) {
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
        el.style.setProperty('--ac', up ? '#3df58a' : '#ff4a5a');
        setTimeout(() => el.style.removeProperty('--ac'), 700);
      }
    },
  };
}

export function statBar(label: string, value: number, max: number, text: string, ghost?: number): HTMLElement {
  const fill = h('div', { class: 'fill' });
  fill.style.transform = `scaleX(${Math.max(0.02, Math.min(1, value / max))})`;
  const kids: Child[] = [];
  if (ghost !== undefined) {
    const g = h('div', { class: 'fill ghost' });
    g.style.transform = `scaleX(${Math.max(0.02, Math.min(1, ghost / max))})`;
    kids.push(g);
  }
  kids.push(fill);
  return h('div', { class: 'sbar' }, h('span', null, label), h('div', { class: 'track' }, ...kids), h('span', { class: 'v' }, text));
}

/** animate a number up from 0 (or `from`) with a tick sound */
export function countUp(el: HTMLElement, to: number, dur = 900, from = 0, tick = true): Promise<void> {
  return new Promise((res) => {
    const t0 = performance.now();
    let lastTick = 0;
    const f = (now: number): void => {
      const u = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - u, 3);
      el.textContent = fmt(from + (to - from) * e);
      if (tick && now - lastTick > 55 && u < 1) {
        lastTick = now;
        sfx('sfx:ui', { kind: 'count' });
      }
      if (u < 1) requestAnimationFrame(f);
      else res();
    };
    requestAnimationFrame(f);
  });
}

/** coins that arc from `from` to `to` (screen space); `onArrive(i)` fires per coin as it lands, the promise resolves after the last one */
export function flyCoins(from: Element, to: Element, n = 6, dur = 640, onArrive?: (i: number) => void): Promise<void> {
  const host = document.getElementById('ui') ?? document.body;
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const sx = a.left + a.width / 2;
  const sy = a.top + a.height / 2;
  const ex = b.left + b.width / 2;
  const ey = b.top + b.height / 2;
  let landed = 0;
  return new Promise((res) => {
    if (n <= 0) return res();
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i');
      c.className = 'coin fly';
      host.appendChild(c);
      const mx = (sx + ex) / 2 + (Math.random() - 0.5) * 90;
      const my = Math.min(sy, ey) - 34 - Math.random() * 56;
      const anim = c.animate(
        [
          { transform: `translate(${sx}px,${sy}px) scale(.5)`, opacity: 0 },
          { transform: `translate(${mx}px,${my}px) scale(1.2)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${ex}px,${ey}px) scale(.75)`, opacity: 1 },
        ],
        { duration: dur, delay: i * 60, easing: 'cubic-bezier(.35,.1,.3,1)', fill: 'both' },
      );
      anim.onfinish = () => {
        c.remove();
        onArrive?.(i);
        if (++landed === n) res();
      };
    }
  });
}

// ---- inputs -----------------------------------------------------------------------------------------

export function slider(value: number, onInput: (v: number) => void, onCommit?: () => void): HTMLElement {
  const fill = h('i');
  const knob = h('div', { class: 'knob' });
  const rail = h('div', { class: 'rail' }, fill);
  const el = h('div', { class: 'slider', role: 'slider' }, rail, knob);
  const set = (v: number): void => {
    fill.style.width = `${v * 100}%`;
    knob.style.left = `${v * 100}%`;
  };
  set(value);
  const fromEvent = (e: PointerEvent): void => {
    const r = rail.getBoundingClientRect();
    const v = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    set(v);
    onInput(v);
  };
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    fromEvent(e);
    const mv = (ev: PointerEvent): void => fromEvent(ev);
    const up = (): void => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      onCommit?.();
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
  return el;
}

export function toggle(on: boolean, onChange: (v: boolean) => void): HTMLElement {
  const b = h('button', { class: 'toggle' + (on ? ' on' : ''), type: 'button', role: 'switch', data: { snd: 'tick' } }, h('i'));
  b.addEventListener('click', () => {
    on = !on;
    b.classList.toggle('on', on);
    onChange(on);
  });
  return b;
}

export function segmented<T extends string>(options: Array<[T, string]>, value: T, onChange: (v: T) => void): HTMLElement {
  const el = h('div', { class: 'seg' });
  for (const [v, label] of options) {
    const b = h('button', { type: 'button', class: v === value ? 'on' : '', data: { snd: 'tab' } }, label);
    b.addEventListener('click', () => {
      el.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      onChange(v);
    });
    el.appendChild(b);
  }
  return el;
}

// ---- radar chart ------------------------------------------------------------------------------------

export const RADAR_AXES = ['POWER', 'SPEED', 'ARMOR', 'ENERGY', 'STABLE', 'REACH'] as const;

/** 0..1 per radar axis from derived stats */
export function radarValues(s: DerivedStats): number[] {
  const c = (v: number): number => Math.max(0.04, Math.min(1, v));
  return [c(s.power / 130), c(s.speed / 3.6), c(s.armor / 0.34), c(s.energyMax / 140), c(s.stability / 125), c(s.reach / 1.35)];
}

export interface Radar {
  el: SVGSVGElement;
  set(values: number[], ghost?: number[] | null, animate?: boolean): void;
}

export function radar(size = 120): Radar {
  const R = 40;
  const cx = 50, cy = 50;
  const pt = (i: number, r: number): string => {
    const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
    return `${(cx + Math.cos(a) * R * r).toFixed(2)},${(cy + Math.sin(a) * R * r).toFixed(2)}`;
  };
  let grid = '';
  for (const k of [0.33, 0.66, 1]) grid += `<polygon points="${[0, 1, 2, 3, 4, 5].map((i) => pt(i, k)).join(' ')}" fill="none" stroke="rgba(255,255,255,${k === 1 ? 0.24 : 0.1})" stroke-width="0.6"/>`;
  for (let i = 0; i < 6; i++) grid += `<line x1="50" y1="50" x2="${pt(i, 1).split(',')[0]}" y2="${pt(i, 1).split(',')[1]}" stroke="rgba(255,255,255,.12)" stroke-width="0.5"/>`;
  let labels = '';
  for (let i = 0; i < 6; i++) {
    const [x, y] = pt(i, 1.2).split(',').map(Number);
    const anchor = x < 44 ? 'end' : x > 56 ? 'start' : 'middle';
    const dx = anchor === 'end' ? 1 : anchor === 'start' ? -1 : 0;
    const dy = i === 0 ? -1.5 : i === 3 ? 4.5 : 1.8;
    labels += `<text x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" text-anchor="${anchor}" font-size="8.4" font-weight="700" letter-spacing=".3" fill="#a9b6cc" font-family="Oxanium,sans-serif">${RADAR_AXES[i]}</text>`;
  }
  const el = svg(`<svg viewBox="-23 -6 146 112" width="${size}" height="${size * 0.767}" style="overflow:visible">${grid}
    <polygon class="rg" points="" fill="rgba(255,255,255,.1)" stroke="rgba(255,255,255,.6)" stroke-width="0.8" stroke-dasharray="2 1.5"/>
    <polygon class="rv" points="" fill="var(--ac)" fill-opacity=".3" stroke="var(--ac)" stroke-width="1.4" stroke-linejoin="round" style="filter:drop-shadow(0 0 3px var(--ac))"/>${labels}</svg>`);
  const pv = el.querySelector('.rv') as SVGPolygonElement;
  const pg = el.querySelector('.rg') as SVGPolygonElement;
  let cur = [0.05, 0.05, 0.05, 0.05, 0.05, 0.05];
  let curG = cur.slice();
  let raf = 0;
  const draw = (): void => {
    pv.setAttribute('points', cur.map((v, i) => pt(i, v)).join(' '));
    pg.setAttribute('points', curG.map((v, i) => pt(i, v)).join(' '));
  };
  draw();
  return {
    el,
    set(values, ghost, animate = true) {
      const tg = ghost ?? values;
      pg.style.display = ghost ? '' : 'none';
      cancelAnimationFrame(raf);
      if (!animate) {
        cur = values.slice();
        curG = tg.slice();
        draw();
        return;
      }
      const a0 = cur.slice();
      const g0 = curG.slice();
      const t0 = performance.now();
      const f = (now: number): void => {
        const u = Math.min(1, (now - t0) / 380);
        const e = 1 - Math.pow(1 - u, 3);
        cur = a0.map((v, i) => v + (values[i] - v) * e);
        curG = g0.map((v, i) => v + (tg[i] - v) * e);
        draw();
        if (u < 1) raf = requestAnimationFrame(f);
      };
      raf = requestAnimationFrame(f);
    },
  };
}

// ---- toast / confirm --------------------------------------------------------------------------------

let toastHost: HTMLElement | null = null;
export function setToastHost(el: HTMLElement): void {
  toastHost = el;
}
export function toast(text: string, kind: 'ok' | 'bad' = 'ok'): void {
  if (!toastHost) return;
  // one toast at a time: a new one replaces the old (stacked toasts used to cover the header and the part list)
  toastHost.replaceChildren();
  const t = h('div', { class: 'toast' + (kind === 'bad' ? ' bad' : '') }, text);
  toastHost.appendChild(t);
  setTimeout(() => t.remove(), 2700);
}

export function confirmDialog(host: HTMLElement, title: string, msg: string, yes = 'CONFIRM', no = 'CANCEL', danger = false): Promise<boolean> {
  return new Promise((res) => {
    const close = (v: boolean): void => {
      m.remove();
      res(v);
    };
    const m = h('div', { class: 'modal' },
      h('div', { class: 'panel' }, h('h2', null, title), h('p', null, msg),
        h('div', { class: 'acts' }, button(no, { sm: true, snd: 'back', onClick: () => close(false) }), button(yes, { sm: true, primary: !danger, warn: danger, snd: 'confirm', onClick: () => close(true) }))));
    host.appendChild(m);
  });
}

/** small text prompt (pilot name): resolves to the trimmed text, or null when cancelled */
export function promptDialog(host: HTMLElement, title: string, value: string, max = 12): Promise<string | null> {
  return new Promise((res) => {
    const close = (v: string | null): void => {
      m.remove();
      res(v);
    };
    const input = h('input', { type: 'text', maxlength: String(max), value, class: 'name-input', spellcheck: 'false', autocomplete: 'off', style: 'width:100%;font:inherit;font-size:1.4em;font-weight:800;letter-spacing:.08em;text-transform:uppercase;text-align:center;padding:.4em;border-radius:.4em;border:2px solid var(--ac,#ff7a1a);background:#0b0f18;color:#fff' }) as HTMLInputElement;
    const ok = (): void => close(input.value.trim().slice(0, max).toUpperCase() || null);
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') ok();
      else if (e.key === 'Escape') close(null);
    });
    const m = h('div', { class: 'modal' },
      h('div', { class: 'panel' }, h('h2', null, title), input,
        h('div', { class: 'acts' }, button('CANCEL', { sm: true, snd: 'back', onClick: () => close(null) }), button('SAVE', { sm: true, primary: true, snd: 'confirm', onClick: ok }))));
    host.appendChild(m);
    setTimeout(() => {
      input.focus();
      input.select();
    }, 50);
  });
}

// ---- stat helpers shared by screens -----------------------------------------------------------------

export function dominantMaker(build: BotBuild): MakerId {
  const c = new Map<MakerId, number>();
  for (const id of Object.values(build)) {
    const m = getPart(id).maker;
    c.set(m, (c.get(m) ?? 0) + (m === 'scrapyard' ? 0.5 : 1));
  }
  let best: MakerId = 'scrapyard';
  let n = -1;
  for (const [m, k] of c) if (k > n) (best = m), (n = k);
  return best;
}

export const accentOf = (build: BotBuild): number => MANUFACTURERS[dominantMaker(build)].accent;
export const statsOf = (build: BotBuild): DerivedStats => deriveStats(build);
