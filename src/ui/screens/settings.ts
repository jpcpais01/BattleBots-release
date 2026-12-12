import { button, confirmDialog, segmented, slider, toast, toggle } from '../kit';
import { h, stagger } from '../dom';
import { iconEl, type IconName } from '../icons';
import { BaseScreen, type Params } from '../screen';
import type { QualityPref, ResolutionPref } from '../../meta/save';
import { sfx } from '../../combat/sfxEvents';
import { RESOLUTION_MODES } from '../../render/quality';

const tierName = (t: string): string => (t === 'med' ? 'Medium' : t === 'low' ? 'Low' : 'High');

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
    this.root.classList.add('settings');
    const commit = (): void => game.save.commit();
    const row = (ic: IconName, label: string, ctl: HTMLElement, note?: string, stack = false): HTMLElement =>
      h('div', { class: 'setrow' + (stack ? ' stack' : '') },
        h('div', { class: 'sl-wrap' }, iconEl(ic), h('div', { class: 'col', style: 'gap:2px;min-width:0' }, h('span', { class: 'sl' }, label), note ? h('small', null, note) : null)), ctl);
    const sl = (key: 'master' | 'music' | 'sfx', ic: IconName, label: string): HTMLElement =>
      row(ic, label, slider(s[key], (v) => { s[key] = v; app.applySettings(); }, () => { commit(); sfx('sfx:ui', { kind: 'pop' }); }));
    const resNote = (): string => {
      const r = app.gl.getResolutionInfo();
      const hint = RESOLUTION_MODES.find((m) => m.id === (s.resolution ?? 'auto'))?.hint ?? '';
      return `${hint} · ${r.renderWidth}×${r.renderHeight}`;
    };
    const resolution = row('monitor', 'Resolution', segmented<ResolutionPref>(RESOLUTION_MODES.map((m) => [m.id, m.id === 'auto' ? 'Auto' : m.id === 'performance' ? 'Performance' : m.id === 'balanced' ? 'Balanced' : 'Sharp'] as [ResolutionPref, string]), s.resolution ?? 'auto', (v) => {
      s.resolution = v; commit(); app.applySettings();
      const n = resolution.querySelector('small');
      if (n) n.textContent = resNote();
    }), resNote(), true);
    const qNote = (): string => s.quality === 'auto' ? `Effects and shadows · Auto chose ${tierName(app.gl.detection.tier)}` : 'Effects and shadows';
    const quality = row('gauge', 'Quality', segmented<QualityPref>([['auto', 'Auto'], ['low', 'Low'], ['med', 'Medium'], ['high', 'High']], s.quality, (v) => {
      s.quality = v; commit(); app.applySettings();
      const n = quality.querySelector('small');
      if (n) n.textContent = qNote();
    }), qNote(), true);
    const left = h('div', { class: 'panel set-col st r', 'data-i': 2 },
      h('div', { class: 'sec-h' }, iconEl('monitor'), h('b', null, 'GRAPHICS')),
      resolution, quality,
      row('gauge', 'Show FPS', toggle(s.showFps, (v) => { s.showFps = v; commit(); app.applySettings(); })));
    const right = h('div', { class: 'panel set-col st r', 'data-i': 3 },
      h('div', { class: 'sec-h' }, iconEl('volume'), h('b', null, 'AUDIO AND FEEL')),
      sl('master', 'volume', 'Master'), sl('music', 'music', 'Music'), sl('sfx', 'bolt', 'Effects'),
      row('vibrate', 'Haptics', toggle(s.haptics, (v) => { s.haptics = v; commit(); app.applySettings(); })));
    const reset = button('Reset progress', { ghost: true, icon: 'reset', snd: 'back', cls: 'st d resetbtn', onClick: async () => {
      const ok = await confirmDialog(app.host, 'Reset progress?', 'This erases your parts, credits and cup progress. It cannot be undone.', 'RESET', 'CANCEL', true);
      if (!ok) return;
      await game.reset();
      game.save.commit();
      toast('Progress reset');
      void app.go('home');
    } });
    this.root.append(this.topbar('SETTINGS', '', { credits: false, extra: [reset] }), h('div', { class: 'set-body fill pass' }, h('div', { class: 'sp pass' }), h('div', { class: 'set-cols' }, left, right)));
    stagger(this.root);
  }

  override dispose(): void {
    this.app.setBudget(1);
  }
}
