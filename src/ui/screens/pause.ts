import { button, slider } from '../kit';
import { h } from '../dom';
import { iconEl } from '../icons';
import type { App } from '../app';

/** In-fight pause menu: resume / quick volume / quit. Drawn above the fight HUD; the match sim is stopped while it is open. */
export class PauseOverlay {
  readonly root: HTMLElement;

  constructor(app: App, acts: { resume: () => void; quit: () => void }) {
    const s = app.game.d.settings;
    const vol = (key: 'music' | 'sfx', ic: 'music' | 'bolt', label: string): HTMLElement =>
      h('div', { class: 'setrow' }, h('div', { class: 'sl-wrap' }, iconEl(ic), h('span', { class: 'sl' }, label)), slider(s[key], (v) => { s[key] = v; app.applySettings(); }, () => app.game.save.commit()));
    this.root = h('div', { class: 'scr pause in' },
      h('div', { class: 'pause-box' },
        h('div', { class: 'panel pause-panel st z', 'data-i': 0 },
          h('div', { class: 'pause-head' },
            h('div', { class: 'pause-title' }, h('span', { class: 'kicker b' }, 'Match'), h('b', { class: 'disp' }, 'PAUSED')),
            button('Leave fight', { ghost: true, icon: 'close', snd: 'back', cls: 'leave', onClick: acts.quit })),
          h('div', { class: 'pause-body' },
            button('RESUME', { primary: true, lg: true, icon: 'play', snd: 'confirm', onClick: acts.resume }),
            h('div', { class: 'pause-vols' }, vol('music', 'music', 'Music'), vol('sfx', 'bolt', 'Effects'))))));
    this.root.style.pointerEvents = 'auto';
    this.root.querySelectorAll<HTMLElement>('.st').forEach((e) => e.style.setProperty('--i', '0'));
  }
}
