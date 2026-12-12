import { getPart } from '../../bots/data/parts';
import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { CUPS, type Cup } from '../../meta/cups';
import type { GlobeScene, CupVis } from '../../scenes/globe';
import { button, stars } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { iconEl } from '../icons';
import { BaseScreen, type Params } from '../screen';
import { haptics } from '../../core/haptics';
import { pips } from './cup';

export class MapScreen extends BaseScreen {
  readonly id = 'map' as const;
  private globe!: GlobeScene;
  private pins = new Map<string, HTMLElement>();
  private cards = new Map<string, HTMLElement>();
  private sel: Cup = CUPS[0];
  private detail!: HTMLElement;
  private cardList!: HTMLElement;
  private states: Record<string, CupVis> = {};

  async setup(p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    this.globe = (await app.stage.use('globe')) as GlobeScene;
    app.setBudget(1);
    app.setMusic('menu');
    this.root.classList.add('map');
    this.globe.viewShiftTarget = -0.045;
    this.globe.viewShift = -0.045;
    const states = this.states;
    for (const c of CUPS) {
      const pr = game.cup(c.id);
      states[c.id] = pr.completed ? 'done' : pr.unlocked ? 'open' : 'locked';
    }
    this.globe.setStates(states);
    this.sel = (p.cupId && CUPS.find((c) => c.id === p.cupId)) || app.recommendedCup();
    this.accent = this.sel.accent;
    this.detail = h('div', { class: 'panel map-detail st r', 'data-i': 2 });

    // pins on the globe
    const layer = h('div', { class: 'pins pass' });
    for (const c of CUPS) {
      const st = states[c.id];
      const b = h('button', { class: `pin ${st}`, type: 'button', style: `--ac:${hex(c.accent)}`, 'aria-label': c.city, data: { snd: 'tab', id: c.id } },
        h('span', { class: 'pn' }, st === 'locked' ? iconEl('lock') : st === 'done' ? iconEl('check') : h('b', { class: 'num' }, String(c.index + 1))),
        h('span', { class: 'pl' }, c.city.toUpperCase()));
      b.addEventListener('click', () => this.select(c, true));
      layer.appendChild(b);
      this.pins.set(c.id, b);
    }

    // cup cards (left)
    this.cardList = h('div', { class: 'cup-list' });
    CUPS.forEach((c, i) => {
      const pr = game.cup(c.id);
      const st = states[c.id];
      const card = h('button', { class: `cupcard ${st} st l pressable`, type: 'button', style: `--ac:${hex(c.accent)}`, data: { snd: 'tab', id: c.id, i: i + 1 } },
        h('span', { class: 'cn' }, st === 'locked' ? iconEl('lock') : st === 'done' ? iconEl('check') : h('b', { class: 'num' }, String(c.index + 1))),
        h('span', { class: 'ct' }, h('b', { class: 'ellip' }, c.name), h('small', { class: 'ellip' }, `${c.city}`)),
        st === 'done' ? stars(pr.stars) : st === 'open' && pr.fight > 0 ? h('span', { class: 'tag brand' }, `${pr.fight}/${c.fights.length}`) : null);
      card.addEventListener('click', () => this.select(c, true));
      this.cardList.appendChild(card);
      this.cards.set(c.id, card);
    });
    const done = CUPS.filter((c) => game.cup(c.id).completed).length;
    const totalStars = CUPS.reduce((a, c) => a + game.cup(c.id).stars, 0);
    const prog = h('div', { class: 'chip st d', 'data-i': 3 }, iconEl('trophy'), h('span', { class: 'num' }, `${done}/${CUPS.length}`), iconEl('star'), h('span', { class: 'num' }, String(totalStars)));
    prog.style.color = 'var(--brand)';
    (prog.querySelectorAll('.num') as NodeListOf<HTMLElement>).forEach((n) => (n.style.color = 'var(--tx)'));
    this.root.append(
      this.topbar('WORLD TOUR', 'Select a cup', { extra: [prog] }),
      layer,
      h('div', { class: 'map-body fill pass' }, this.cardList, h('div', { class: 'sp pass' }), this.detail),
      h('div', { class: 'map-hint st f', 'data-i': 9 }, 'Drag to spin the globe'),
    );
    this.renderDetail();
    stagger(this.root);
    this.globe.focusCup(this.sel.id);
    this.updatePins();
    requestAnimationFrame(() => this.cards.get(this.sel.id)?.scrollIntoView({ block: 'nearest' }));
  }

  private select(c: Cup, scroll = false): void {
    if (this.sel.id === c.id) {
      this.globe.focusCup(c.id);
      return;
    }
    this.sel = c;
    this.accent = c.accent;
    this.globe.focusCup(c.id);
    this.renderDetail();
    haptics.play('light');
    if (scroll) this.cards.get(c.id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  private renderDetail(): void {
    const game = this.app.game;
    const c = this.sel;
    const pr = game.cup(c.id);
    const prize = getPart(c.prize);
    const pm = MANUFACTURERS[prize.maker];
    const maxD = Math.max(...c.fights.map((f) => f.difficulty));
    const prev = CUPS[c.index - 1];
    const locked = !pr.unlocked;
    const act = locked
      ? button('Locked', { lg: true, icon: 'lock', cls: 'wide disabled', snd: 'none', sub: `Win ${prev?.name ?? ''} first` })
      : button(pr.completed ? 'REPLAY CUP' : pr.fight > 0 ? 'CONTINUE CUP' : 'ENTER CUP', { primary: true, lg: true, cls: 'wide', snd: 'confirm', onClick: () => void this.app.go('cup', { cupId: c.id }) });
    this.root.style.setProperty('--ac', hex(c.accent));
    this.detail.style.setProperty('--ac', hex(c.accent));
    this.cards.forEach((el, id) => el.classList.toggle('sel', id === c.id));
    this.detail.replaceChildren(
      h('div', { class: 'kicker b' }, `Cup ${String(c.index + 1).padStart(2, '0')} · ${c.city}, ${c.country}`),
      h('div', { class: 'md-name disp' }, c.name),
      h('div', { class: 'md-blurb' }, c.blurb),
      h('div', { class: 'md-stats' },
        h('div', null, h('span', { class: 'kicker' }, 'Fights'), h('b', { class: 'num' }, pr.completed ? `${c.fights.length}/${c.fights.length}` : `${pr.fight}/${c.fights.length}`)),
        h('div', null, h('span', { class: 'kicker' }, 'Threat'), pips(maxD)),
        h('div', null, h('span', { class: 'kicker' }, 'Payout'), h('b', { class: 'num' }, `${fmt(c.base)}+`)),
        h('div', null, h('span', { class: 'kicker' }, 'Rating'), stars(pr.stars))),
      h('div', { class: 'md-prize', style: `--ac:${hex(pm.accent)}` }, h('span', { class: 'kicker' }, 'Champion prize'), h('b', { class: 'ellip' }, prize.name), h('span', { class: 'tag ac' }, pm.name)),
      act,
    );
  }

  /** bottom edge of the header row; pins never draw into it (they would sit on top of the chips) */
  private band = 0;

  override tick(): void {
    const rect = this.root.getBoundingClientRect();
    if (!this.band) {
      const top = this.root.querySelector<HTMLElement>('.top');
      if (top && top.offsetHeight) this.band = top.offsetTop + top.offsetHeight + 6;
    }
    for (const c of CUPS) {
      const el = this.pins.get(c.id)!;
      const p = this.globe.project(c.id);
      const ok = p.visible && p.y - rect.top > this.band;
      el.style.transform = `translate(${(p.x - rect.left).toFixed(1)}px,${(p.y - rect.top).toFixed(1)}px) translate(-50%,-50%)`;
      el.style.opacity = ok ? '1' : '0';
      el.style.pointerEvents = ok ? 'auto' : 'none';
      el.classList.toggle('sel', c.id === this.sel.id);
    }
  }

  private updatePins(): void {
    this.tick();
  }

  override dispose(): void {
    this.globe.viewShiftTarget = 0;
  }
}
