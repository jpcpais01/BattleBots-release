import { music } from '../../audio/music';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';
import { accentOf } from '../kit';
import { h, stagger } from '../dom';
import { BaseScreen, type Params } from '../screen';
import { audio } from '../../audio/engine';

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
    this.accent = 0xffb21a;
    const r = this.root;
    r.classList.add('title');
    r.style.cursor = 'pointer';
    r.append(
      h('div', { class: 'logo st z' }, h('div', { class: 'logo-a' }, 'BATTLE'), h('div', { class: 'logo-b' }, 'BOTS')),
      h('div', { class: 'tag-line st', style: 'text-align:center' }, 'ROBOT PRIZE FIGHTING'),
      h('div', { class: 'sp pass' }),
      h('div', { class: 'tap st', 'data-i': 6 }, h('span', null, 'TAP TO START')),
      h('div', { class: 'ver st', 'data-i': 7 }, 'v0.1 · EARLY ACCESS'),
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
