import { button, confirmDialog, segmented, slider, toast, toggle } from '../kit';
import { h, stagger } from '../dom';
import { BaseScreen, type Params } from '../screen';
import type { QualityPref } from '../../meta/save';
import { sfx } from '../../combat/sfxEvents';
import { music } from '../../audio/music';

export class SettingsScreen extends BaseScreen {
  readonly id = 'settings' as const;

  async setup(_p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    const s = game.d.settings;
    await app.stage.use('garage');
    app.stage.garage!.reset();
    app.stage.frame('settings', true);
    app.setBudget(2);
    app.setMusic('menu');
    const commit = (): void => game.save.commit();
    const row = (label: string, ctl: HTMLElement, note?: string, stack = false): HTMLElement =>
      h('div', { class: 'setrow' + (stack ? ' stack' : '') }, h('div', { class: 'col', style: 'gap:2px' }, h('span', { class: 'sl' }, label), note ? h('small', { class: 'dim' }, note) : null), ctl);
    const sl = (key: 'master' | 'music' | 'sfx', label: string): HTMLElement =>
      row(label, slider(s[key], (v) => { s[key] = v; app.applySettings(); }, () => { commit(); sfx('sfx:ui', { kind: 'pop' }); }));
    const quality = row('GRAPHICS', segmented<QualityPref>([['auto', 'AUTO'], ['low', 'LOW'], ['med', 'MED'], ['high', 'HIGH']], s.quality, (v) => { s.quality = v; commit(); app.applySettings(); }), `DETECTED: ${app.gl.detection.tier.toUpperCase()}`, true);
    const left = h('div', { class: 'panel glass set-col st r', 'data-i': 2 },
      h('div', { class: 'panel-h' }, h('b', null, 'GAMEPLAY & VIDEO')),
      quality,
      row('HAPTICS', toggle(s.haptics, (v) => { s.haptics = v; commit(); app.applySettings(); }), 'VIBRATION ON HITS AND TAPS'),
      row('SHOW FPS', toggle(s.showFps, (v) => { s.showFps = v; commit(); app.applySettings(); })));
    const right = h('div', { class: 'panel glass set-col st r', 'data-i': 3 },
      h('div', { class: 'panel-h' }, h('b', null, 'AUDIO')),
      sl('master', 'MASTER'), sl('music', 'MUSIC'), sl('sfx', 'EFFECTS'),
      h('div', { class: 'row', style: 'margin-top:auto;justify-content:flex-end' }, button('RESET PROGRESS', { sm: true, warn: true, snd: 'back', onClick: async () => {
        const ok = await confirmDialog(app.host, 'RESET PROGRESS?', 'This erases your parts, credits and cup progress. It cannot be undone.', 'RESET', 'CANCEL', true);
        if (!ok) return;
        await game.reset();
        game.save.commit();
        toast('PROGRESS RESET');
        void app.go('home');
      } })));
    this.root.append(this.topbar('SETTINGS', 'OPTIONS'), h('div', { class: 'set-body fill pass' }, h('div', { class: 'sp pass' }), left, right));
    stagger(this.root);
    void music;
  }

  override dispose(): void {
    this.app.setBudget(1);
  }
}
