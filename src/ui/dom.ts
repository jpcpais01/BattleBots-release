/** Minimal typed DOM helpers (no framework). */
export type Child = Node | string | number | false | null | undefined;

export interface Props {
  class?: string;
  style?: string;
  text?: string;
  html?: string;
  on?: Partial<Record<keyof HTMLElementEventMap, (e: never) => void>>;
  data?: Record<string, string | number>;
  /** CSS custom properties */
  vars?: Record<string, string | number>;
  [attr: string]: unknown;
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k === 'text') el.textContent = String(v);
      else if (k === 'html') el.innerHTML = String(v);
      else if (k === 'on') for (const [ev, fn] of Object.entries(v as object)) el.addEventListener(ev, fn as EventListener);
      else if (k === 'data') for (const [dk, dv] of Object.entries(v as object)) el.dataset[dk] = String(dv);
      else if (k === 'vars') for (const [vk, vv] of Object.entries(v as object)) el.style.setProperty(`--${vk}`, String(vv));
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, kids);
  return el;
}

export function append(el: Node, kids: Child[]): void {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    el.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
  }
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

export const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function svg(markup: string, cls = ''): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const s = t.content.firstElementChild as SVGSVGElement;
  if (cls) s.setAttribute('class', cls);
  return s;
}

/** assign --i stagger indices to every `.st` element in DOM order */
export function stagger(root: HTMLElement, base = 0, step = 1): void {
  let i = base;
  root.querySelectorAll<HTMLElement>('.st').forEach((e) => {
    if (e.dataset.i !== undefined) e.style.setProperty('--i', e.dataset.i);
    else e.style.setProperty('--i', String(i));
    i += step;
  });
}

/** drop the boot overlay at once (a fight / results must never sit under it) */
export function dropLoader(): void {
  const el = document.getElementById('loading');
  if (!el) return;
  el.classList.add('done');
  el.style.transition = 'none';
  el.remove();
}
