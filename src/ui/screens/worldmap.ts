import { getPart } from '../../bots/data/parts';
import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { CUPS, type Cup } from '../../meta/cups';
import type { GlobeScene, CupVis } from '../../scenes/globe';
import { button, stars } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { coinEl, iconEl } from '../icons';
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
    this.globe.domMarkers = true;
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
    this.root.append(
      this.topbar('WORLD TOUR'),
      layer,
      h('div', { class: 'map-body fill pass' }, this.cardList, h('div', { class: 'sp pass' }), this.detail),
      h('div', { class: 'map-hint st f', 'data-i': 9 }, 'Drag to spin the globe'),
    );
    this.renderDetail();
    stagger(this.root);
    this.globe.focusCup(this.sel.id);
    this.updatePins();
    const more = (): void => {
      this.cardList.classList.toggle('more', this.cardList.scrollHeight - this.cardList.scrollTop - this.cardList.clientHeight > 6);
    };
    this.cardList.addEventListener('scroll', more, { passive: true });
    requestAnimationFrame(() => {
      this.cards.get(this.sel.id)?.scrollIntoView({ block: 'nearest' });
      more();
    });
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
      h('div', { class: 'kicker b' }, `${c.city}, ${c.country}`),
      h('div', { class: 'md-name disp' }, c.name),
      h('div', { class: 'md-blurb' }, c.blurb),
      h('div', { class: 'md-stats' },
        h('span', null, h('b', { class: 'num' }, pr.completed ? c.fights.length : pr.fight), `/${c.fights.length} fights`),
        pips(maxD),
        h('span', { class: 'row', style: 'gap:4px' }, h('b', { class: 'num' }, `${fmt(c.base)}+`), coinEl())),
      h('div', { class: 'md-prize', style: `--ac:${hex(pm.accent)}` }, 'Prize', h('b', { class: 'ellip' }, prize.name)),
      act,
    );
  }

  /** bottom edge of the header row; a pin never draws over the header chips (it would sit on top of them) */
  private band = 0;
  private chips: HTMLElement[] = [];

  override tick(): void {
    const rect = this.root.getBoundingClientRect();
    if (!this.band) {
      const top = this.root.querySelector<HTMLElement>('.top');
      if (top && top.offsetHeight) {
        this.band = top.offsetTop + top.offsetHeight + 6;
        this.chips = Array.from(top.children).filter((e): e is HTMLElement => e instanceof HTMLElement && !e.classList.contains('sp'));
      }
    }
    // pins beside the chips (not under them) stay visible even inside the header row, so a cup near the globe's top limb keeps its badge
    const boxes = this.chips.map((e) => e.getBoundingClientRect());
    for (const c of CUPS) {
      const el = this.pins.get(c.id)!;
      const p = this.globe.project(c.id);
      const px = p.x - rect.left, py = p.y - rect.top;
      let clear = py > this.band;
      if (!clear && py > 16) clear = !boxes.some((b) => px > b.left - rect.left - 14 && px < b.right - rect.left + 14 && py < b.bottom - rect.top + 14);
      const ok = p.visible && clear;
      el.style.transform = `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) translate(-50%,-50%)`;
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
    this.globe.domMarkers = false;
  }
}
