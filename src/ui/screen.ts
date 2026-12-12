import type { App } from './app';
import { button, creditsChip } from './kit';
import { h } from './dom';

export type ScreenId = 'boot' | 'title' | 'home' | 'garage' | 'shop' | 'map' | 'cup' | 'vs' | 'results' | 'settings' | 'pause';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Params = Record<string, any>;

/** A menu screen: a DOM root layered over the 3D stage. `setup` builds it (and configures the stage); the app animates it in. */
export abstract class BaseScreen {
  abstract readonly id: ScreenId;
  readonly root: HTMLElement;
  accent = 0xffb020;
  accent2?: number;
  private cleanups: Array<() => void> = [];

  constructor(protected app: App) {
    this.root = h('div', { class: 'scr' });
  }

  abstract setup(params: Params): void | Promise<void>;
  onShow?(): void;
  tick?(dt: number): void;
  /** extra teardown */
  dispose?(): void;

  protected track(fn: () => void): void {
    this.cleanups.push(fn);
  }

  destroy(): void {
    for (const c of this.cleanups) c();
    this.cleanups = [];
    this.dispose?.();
    this.root.remove();
  }

  /** standard header: back button, kicker + title, spacer, extra controls, credits chip */
  protected topbar(title: string, kicker: string, o: { back?: boolean; credits?: boolean; extra?: Array<HTMLElement | null> } = {}): HTMLElement {
    const kids: Array<HTMLElement | null> = [];
    if (o.back !== false) kids.push(button('Back', { iconOnly: true, icon: 'back', snd: 'back', cls: 'back st l', onClick: () => this.app.back() }));
    kids.push(h('div', { class: 'ttl st d' }, h('span', { class: 'kicker' }, kicker), h('h1', null, title)));
    kids.push(h('div', { class: 'sp' }));
    if (o.extra) kids.push(...o.extra);
    if (o.credits !== false) {
      const c = creditsChip(this.app.game.credits);
      c.el.classList.add('st', 'r');
      this.track(this.app.game.save.onChange((d) => c.set(d.credits)));
      kids.push(c.el);
    }
    return h('div', { class: 'top' }, ...kids);
  }
}
