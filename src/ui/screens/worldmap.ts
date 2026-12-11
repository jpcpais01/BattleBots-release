import { getPart } from '../../bots/data/parts';
import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { CUPS, type Cup } from '../../meta/cups';
import type { GlobeScene, CupVis } from '../../scenes/globe';
import { button, stars, toast } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { BaseScreen, type Params } from '../screen';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';

export class MapScreen extends BaseScreen {
  readonly id = 'map' as const;
  private globe!: GlobeScene;
  private pins = new Map<string, HTMLElement>();
  private sel: Cup = CUPS[0];
  private detail!: HTMLElement;

  async setup(p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    this.globe = (await app.stage.use('globe')) as GlobeScene;
    app.setBudget(1);
    app.setMusic('menu');
    this.globe.viewShiftTarget = -0.19;
    this.globe.viewShift = -0.19;
    const states: Record<string, CupVis> = {};
    for (const c of CUPS) {
      const pr = game.cup(c.id);
      states[c.id] = pr.completed ? 'done' : pr.unlocked ? 'open' : 'locked';
    }
    this.globe.setStates(states);
    this.sel = (p.cupId && CUPS.find((c) => c.id === p.cupId)) || app.recommendedCup();
    this.accent = this.sel.accent;
    this.detail = h('div', { class: 'panel glass map-detail st r', 'data-i': 2 });
    const layer = h('div', { class: 'pins pass' });
    for (const c of CUPS) {
      const st = states[c.id];
      const b = h('button', { class: `pin ${st}${c.id === 'orbital' ? ' rt' : c.id === 'glacier' ? ' lf' : ''}`, type: 'button', style: `--ac:${hex(c.accent)}`, data: { snd: 'tab', id: c.id } },
        h('span', { class: 'pn' }, st === 'locked' ? '\u{1F512}︎' : st === 'done' ? '✓' : String(c.index + 1)),
        h('span', { class: 'pl' }, c.city.toUpperCase()));
      b.addEventListener('click', () => this.select(c));
      layer.appendChild(b);
      this.pins.set(c.id, b);
    }
    const done = CUPS.filter((c) => game.cup(c.id).completed).length;
    const totalStars = CUPS.reduce((a, c) => a + game.cup(c.id).stars, 0);
    const prog = h('div', { class: 'chip st l', 'data-i': 3 }, h('span', { class: 'dim' }, 'CUPS'), h('span', { class: 'num' }, `${done}/${CUPS.length}`), h('span', { class: 'stars' }, h('i', { class: 'on' }, '★')), h('span', { class: 'num' }, String(totalStars)));
    this.root.append(
      this.topbar('WORLD TOUR', 'SELECT A CUP', { extra: [prog] }),
      layer,
      h('div', { class: 'map-body fill pass' }, h('div', { class: 'sp pass' }), this.detail),
      h('div', { class: 'map-hint st', 'data-i': 5 }, 'DRAG TO SPIN THE GLOBE'),
    );
    this.renderDetail();
    stagger(this.root);
    this.globe.focusCup(this.sel.id);
    this.updatePins();
  }

  private select(c: Cup): void {
    if (this.sel.id === c.id) {
      this.globe.focusCup(c.id);
      return;
    }
    this.sel = c;
    this.accent = c.accent;
    this.globe.focusCup(c.id);
    this.renderDetail();
    haptics.play('light');
  }

  private renderDetail(): void {
    const game = this.app.game;
    const c = this.sel;
    const pr = game.cup(c.id);
    const prize = getPart(c.prize);
    const pm = MANUFACTURERS[prize.maker];
    const rewardLo = c.base, rewardHi = Math.round(c.base * (1 + 0.12 * (c.fights.length - 1)) * 1.6);
    const maxD = Math.max(...c.fights.map((f) => f.difficulty));
    const pips = h('span', { class: 'pips' }, ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= maxD ? 'on' : '' })));
    const prev = CUPS[c.index - 1];
    const locked = !pr.unlocked;
    const act = locked
      ? button(`LOCKED`, { big: true, cls: 'wide disabled', snd: 'none', sub: `BEAT ${prev?.name ?? ''}` })
      : button(pr.completed ? 'REPLAY CUP' : pr.fight > 0 ? 'CONTINUE CUP' : 'ENTER CUP', { primary: true, big: true, cls: 'wide', snd: 'confirm', onClick: () => void this.app.go('cup', { cupId: c.id }) });
    this.root.style.setProperty('--ac', hex(c.accent));
    this.detail.style.setProperty('--ac', hex(c.accent));
    this.detail.replaceChildren(
      h('div', { class: 'md-kick' }, `CUP ${String(c.index + 1).padStart(2, '0')} · ${c.city.toUpperCase()}, ${c.country.toUpperCase()}`),
      h('div', { class: 'md-name' }, c.name),
      h('div', { class: 'md-blurb' }, c.blurb),
      h('div', { class: 'md-stats' },
        h('div', null, h('span', { class: 'lbl' }, 'FIGHTS'), h('b', { class: 'num' }, pr.completed ? `${c.fights.length}/${c.fights.length}` : `${pr.fight}/${c.fights.length}`)),
        h('div', null, h('span', { class: 'lbl' }, 'THREAT'), pips),
        h('div', null, h('span', { class: 'lbl' }, 'PAYOUT'), h('b', { class: 'num' }, `${fmt(rewardLo)}+`)),
        h('div', null, h('span', { class: 'lbl' }, 'RATING'), stars(pr.stars))),
      h('div', { class: 'md-prize', style: `--ac:${hex(pm.accent)}` }, h('span', { class: 'lbl' }, 'CHAMPION PRIZE'), h('b', null, prize.name), h('span', { class: 'tag ac' }, pm.name)),
      act,
    );
    void rewardHi;
    void toast;
    void sfx;
  }

  override tick(): void {
    const w = this.root.clientWidth, hgt = this.root.clientHeight;
    const rect = this.root.getBoundingClientRect();
    for (const c of CUPS) {
      const el = this.pins.get(c.id)!;
      const p = this.globe.project(c.id);
      el.style.transform = `translate(${(p.x - rect.left).toFixed(1)}px,${(p.y - rect.top).toFixed(1)}px) translate(-50%,-50%)`;
      el.style.opacity = p.visible ? '1' : '0';
      el.style.pointerEvents = p.visible ? 'auto' : 'none';
      el.classList.toggle('sel', c.id === this.sel.id);
    }
    void w;
    void hgt;
  }

  private updatePins(): void {
    this.tick();
  }

  override dispose(): void {
    this.globe.viewShiftTarget = 0;
  }
}
