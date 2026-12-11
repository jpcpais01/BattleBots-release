import { button, slider } from '../kit';
import { h } from '../dom';
import type { App } from '../app';

/** In-fight pause menu: resume / quick volume / quit. Drawn above the fight HUD; the match sim is stopped while it is open. */
export class PauseOverlay {
  readonly root: HTMLElement;

  constructor(app: App, acts: { resume: () => void; quit: () => void }) {
    const s = app.game.d.settings;
    const vol = (key: 'music' | 'sfx', label: string): HTMLElement =>
      h('div', { class: 'setrow' }, h('span', { class: 'sl' }, label), slider(s[key], (v) => { s[key] = v; app.applySettings(); }, () => app.game.save.commit()));
    this.root = h('div', { class: 'scr pause in' },
      h('div', { class: 'pause-box' },
        h('div', { class: 'panel glass pause-panel st z', 'data-i': 0 },
          h('div', { class: 'pause-title' }, h('small', null, 'MATCH'), h('b', null, 'PAUSED')),
          button('RESUME', { primary: true, big: true, snd: 'confirm', cls: 'wide', onClick: acts.resume }),
          vol('music', 'MUSIC'), vol('sfx', 'EFFECTS'),
          button('LEAVE FIGHT', { warn: true, sm: true, snd: 'back', cls: 'wide', onClick: acts.quit }))));
    this.root.style.background = 'rgba(3,4,8,.6)';
    this.root.style.alignItems = 'center';
    this.root.style.justifyContent = 'center';
    this.root.style.pointerEvents = 'auto';
    this.root.querySelectorAll<HTMLElement>('.st').forEach((e) => e.style.setProperty('--i', '0'));
  }
}
