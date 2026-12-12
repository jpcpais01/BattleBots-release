import { music } from '../../audio/music';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';
import { accentOf } from '../kit';
import { h, stagger } from '../dom';
import { iconEl, LOGO_MARK } from '../icons';
import { BaseScreen, type Params } from '../screen';
import { audio } from '../../audio/engine';

/** brand lockup: emblem + two-tone italic wordmark + tagline (also used by the boot screen markup in index.html) */
export function logoLockup(): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = LOGO_MARK;
  return h('div', { class: 'lockup' },
    h('div', { class: 'lk-row' }, t.content.firstElementChild as SVGSVGElement, h('div', { class: 'wm' }, h('span', { class: 'w1' }, 'BATTLE'), h('span', { class: 'w2' }, 'BOTS'))),
    h('div', { class: 'tagline' }, h('i'), 'ROBOT PRIZE FIGHTING', h('i')));
}

export class TitleScreen extends BaseScreen {
  readonly id = 'title' as const;
  private started = false;

  async setup(_p: Params): Promise<void> {
    const app = this.app;
    const g = (await app.stage.use('garage')) as import('../../scenes/garage').GarageScene;
    g.reset();
    g.setBuild({ ...app.game.build });
    g.setAccent(accentOf(app.game.build));
    app.stage.frame('title', true);
    app.setBudget(1);
    app.setMusic('menu');
    this.accent = 0xffb020;
    const r = this.root;
    r.classList.add('title');
    r.style.cursor = 'pointer';
    const lock = logoLockup();
    lock.classList.add('st', 'z');
    r.append(
      h('i', { class: 'lbx t' }),
      h('i', { class: 'lbx b' }),
      lock,
      h('div', { class: 'sp pass' }),
      h('div', { class: 'tap st f', 'data-i': 7 }, iconEl('chevR'), h('span', null, 'TAP TO START'), iconEl('chevR')),
      h('div', { class: 'ver st f', 'data-i': 8 }, h('span', null, 'EARLY ACCESS'), h('b', { class: 'num' }, 'V0.1')),
    );
    stagger(r);
    const start = (): void => {
      if (this.started) return;
      this.started = true;
      audio.unlock();
      app.applySettings();
      music.play('menu');
      sfx('sfx:ui', { kind: 'start' });
      haptics.play('medium');
      void app.go('home');
    };
    r.addEventListener('click', start);
    const key = (e: KeyboardEvent): void => {
      if (e.code === 'Enter' || e.code === 'Space') start();
    };
    window.addEventListener('keydown', key);
    this.track(() => window.removeEventListener('keydown', key));
  }
}
