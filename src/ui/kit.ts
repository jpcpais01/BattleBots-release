import { MANUFACTURERS } from '../bots/data/manufacturers';
import { getPart } from '../bots/data/parts';
import { deriveStats, type DerivedStats } from '../bots/data/stats';
import type { BotBuild, MakerId } from '../bots/data/types';
import { haptics } from '../core/haptics';
import { sfx } from '../combat/sfxEvents';
import type { UiSoundKind } from '../combat/sfxEvents';
import { h, hex, fmt, type Child } from './dom';
import { COIN, coinEl, icon, iconEl, type IconName } from './icons';

// ---- buttons ----------------------------------------------------------------------------------------

export interface BtnOpts {
  primary?: boolean;
  /** large call-to-action */
  lg?: boolean;
  ghost?: boolean;
  /** square icon-only button (pass the icon as `icon`, the label becomes the aria-label) */
  iconOnly?: boolean;
  warn?: boolean;
  good?: boolean;
  /** leading icon */
  icon?: IconName;
  /** small second line under the label */
  sub?: string;
  snd?: UiSoundKind | 'none';
  cls?: string;
  accent?: number;
  onClick?: (e: MouseEvent) => void;
  title?: string;
}

/** press feedback (click sound + haptic tick) is attached once, globally, by `installPressFeedback` */
export function button(label: Child, o: BtnOpts = {}): HTMLButtonElement {
  const kids: Child[] = [];
  if (o.icon) kids.push(iconEl(o.icon));
  if (!o.iconOnly) kids.push(h('span', { class: 'lbl' }, label, o.sub ? h('span', { class: 'sub' }, o.sub) : null));
  const b = h('button', {
    class: ['btn', o.primary && 'primary', o.lg && 'lg', o.ghost && 'ghost', o.iconOnly && 'icon', o.warn && 'warn', o.good && 'good', o.cls].filter(Boolean).join(' '),
    type: 'button',
    'aria-label': o.title ?? (o.iconOnly && typeof label === 'string' ? label : undefined),
    data: { snd: o.snd ?? 'click' },
  }, ...kids);
  if (o.accent !== undefined) b.style.setProperty('--ac', hex(o.accent));
  if (o.onClick) b.addEventListener('click', (e) => !b.classList.contains('disabled') && o.onClick!(e));
  return b;
}

/** round icon button (header: settings, etc.) */
export function iconButton(name: IconName, title: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = h('button', { class: `iconbtn ${cls}`.trim(), type: 'button', 'aria-label': title, data: { snd: 'click' } }, iconEl(name));
  b.addEventListener('click', onClick);
  return b;
}

export function installPressFeedback(root: HTMLElement): void {
  root.addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('.btn,.seg button,.tab,.pressable,.iconbtn');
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
  for (let i = 0; i < max; i++) s.appendChild(iconEl('star', i < n ? 'on' : ''));
  return s;
}

export function makerTag(maker: MakerId): HTMLElement {
  const m = MANUFACTURERS[maker];
  const t = h('span', { class: 'tag ac' }, m.name);
  t.style.setProperty('--ac', hex(m.accent));
  return t;
}

export const coinIcon = (): SVGSVGElement => coinEl();

/** coin + formatted amount (for inline prices) */
export function price(n: number): HTMLElement {
  return h('span', { class: 'price', html: `${COIN}<span>${fmt(n)}</span>` });
}

export function creditsChip(initial: number): { el: HTMLElement; set: (n: number, bump?: boolean) => void } {
  const val = h('span', { class: 'num' }, fmt(initial));
  const el = h('div', { class: 'chip credits' }, coinEl(), val);
  let cur = initial;
  return {
    el,
    set(n, bump = true) {
      if (n === cur) return;
      const up = n > cur;
      cur = n;
      val.textContent = fmt(n);
      if (bump) {
        el.classList.remove('bump', 'up', 'dn');
        void el.offsetWidth;
        el.classList.add('bump', up ? 'up' : 'dn');
        setTimeout(() => el.classList.remove('up', 'dn'), 800);
      }
    },
  };
}

/** labelled stat row: bar (value / max), optional green / red preview segment, number and delta */
export function statRow(label: string, value: number, max: number, text: string, o: { delta?: string; dir?: 'up' | 'dn'; ghost?: number } = {}): HTMLElement {
  const frac = (v: number): number => Math.max(0.02, Math.min(1, v / max));
  const track = h('div', { class: 'bar' });
  if (o.ghost !== undefined && o.dir) {
    // preview: the bar shows the larger of old / new; the difference is tinted green (gain) or red (loss)
    const hi = Math.max(value, o.ghost);
    const lo = Math.min(value, o.ghost);
    const a = h('i', { class: o.dir === 'up' ? 'gain' : 'loss' });
    a.style.transform = `scaleX(${frac(hi)})`;
    const b = h('i');
    b.style.transform = `scaleX(${frac(lo)})`;
    b.style.zIndex = '3';
    track.append(a, b);
  } else {
    const f = h('i');
    f.style.transform = `scaleX(${frac(value)})`;
    track.appendChild(f);
  }
  return h('div', { class: 'sbar' }, h('span', null, label), track, h('span', { class: 'v num' }, text, o.delta ? h('span', { class: `d ${o.dir ?? ''}` }, o.delta) : null));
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
      const c = coinEl();
      c.classList.add('fly');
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

// ---- toast / confirm --------------------------------------------------------------------------------

let toastHost: HTMLElement | null = null;
export function setToastHost(el: HTMLElement): void {
  toastHost = el;
}
export function toast(text: string, kind: 'ok' | 'bad' = 'ok'): void {
  if (!toastHost) return;
  // one toast at a time: a new one replaces the old (stacked toasts used to cover the header and the part list)
  toastHost.replaceChildren();
  const t = h('div', { class: 'toast' + (kind === 'bad' ? ' bad' : '') }, iconEl(kind === 'bad' ? 'warn' : 'check'), h('span', null, text));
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
        h('div', { class: 'acts' }, button(no, { ghost: true, snd: 'back', onClick: () => close(false) }), button(yes, { primary: !danger, warn: danger, snd: 'confirm', onClick: () => close(true) }))));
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
    const input = h('input', { type: 'text', maxlength: String(max), value, class: 'name-input', spellcheck: 'false', autocomplete: 'off' }) as HTMLInputElement;
    const ok = (): void => close(input.value.trim().slice(0, max).toUpperCase() || null);
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') ok();
      else if (e.key === 'Escape') close(null);
    });
    const m = h('div', { class: 'modal' },
      h('div', { class: 'panel' }, h('h2', null, title), input,
        h('div', { class: 'acts', style: 'margin-top:calc(var(--u)*5)' }, button('CANCEL', { ghost: true, snd: 'back', onClick: () => close(null) }), button('SAVE', { primary: true, snd: 'confirm', onClick: ok }))));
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
export { icon, iconEl };
