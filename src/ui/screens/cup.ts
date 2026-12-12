import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { getPart } from '../../bots/data/parts';
import { SLOTS } from '../../bots/data/types';
import { CUP_BY_ID, CUPS, type Opponent } from '../../meta/cups';
import type { GarageScene } from '../../scenes/garage';
import { button, dominantMaker, price, stars } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { iconEl } from '../icons';
import { SLOT_ICON } from './garage';
import { BaseScreen, type Params } from '../screen';
import { sfx } from '../../combat/sfxEvents';
import { ensurePortraits, portraitEl } from '../portraits';

export const initials = (n: string): string => n.split(/\s+/).map((w) => w[0]).slice(0, 2).join('');

export function pips(d: number): HTMLElement {
  return h('span', { class: 'pips' }, ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= d ? `on${i >= 4 ? ' hot' : ''}` : '' })));
}

export class CupScreen extends BaseScreen {
  readonly id = 'cup' as const;
  private g!: GarageScene;
  private selected = 0;
  private panel!: HTMLElement;
  private rows: HTMLElement[] = [];

  async setup(p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    const cup = CUP_BY_ID[p.cupId as string] ?? CUPS[0];
    this.accent = cup.accent;
    app.session = { cupId: cup.id, fight: game.cup(cup.id).fight };
    this.g = (await app.stage.use('garage')) as GarageScene;
    this.g.reset();
    app.stage.frame('cup', true);
    app.setBudget(1);
    app.setMusic('menu');
    this.root.classList.add('cup');
    const prog = game.cup(cup.id);
    const current = prog.completed && prog.fight === 0 ? 0 : prog.fight;
    this.selected = current;
    this.root.style.setProperty('--ac', hex(cup.accent));
    ensurePortraits(this.g, cup.fights.map((o) => o.build));
    const list = h('div', { class: 'bracket' });
    cup.fights.forEach((o, i) => {
      const state = prog.completed || i < prog.fight ? 'done' : i === prog.fight ? 'next' : 'locked';
      const mk = MANUFACTURERS[dominantMaker(o.build)];
      const status = state === 'done' ? h('span', { class: 'tag good' }, iconEl('check'), 'Cleared')
        : state === 'next' ? h('span', { class: 'tag brand' }, o.boss ? 'Boss' : 'Next')
          : o.boss ? h('span', { class: 'tag dim' }, 'Boss') : h('span', { class: 'tag icon' }, iconEl('lock'));
      const row = h('button', { class: `brow st l pressable ${state}`, type: 'button', style: `--ac:${hex(mk.accent)}`, data: { snd: 'tab', i: 2 + i } },
        h('span', { class: 'bn num' }, String(i + 1)),
        portraitEl(o.build, o.name),
        h('span', { class: 'col', style: 'gap:2px;min-width:0;flex:1' }, h('b', { class: 'bname ellip' }, o.name), h('small', { class: 'ellip' }, o.title)),
        status);
      row.addEventListener('click', () => this.pick(i));
      this.rows.push(row);
      list.appendChild(row);
    });
    this.panel = h('div', { class: 'panel cup-detail st r', 'data-i': 3 });
    const lead = h('div', { class: 'cup-lead st l', 'data-i': 1 }, h('b', { class: 'num' }, `${prog.fight}/${cup.fights.length}`), h('span', null, 'fights won'), prog.completed ? stars(prog.stars) : null);
    this.root.append(
      this.topbar(cup.name, `${cup.city} · cup ${cup.index + 1}`, {}),
      h('div', { class: 'cup-body fill pass' }, h('div', { class: 'col cup-left' }, lead, list), h('div', { class: 'sp pass' }), this.panel),
    );
    stagger(this.root);
    this.pick(Math.min(this.selected, cup.fights.length - 1), true);
  }

  private pick(i: number, first = false): void {
    const app = this.app;
    const game = app.game;
    const cup = CUP_BY_ID[app.session.cupId];
    const prog = game.cup(cup.id);
    const o: Opponent = cup.fights[i];
    this.selected = i;
    this.rows.forEach((r, k) => r.classList.toggle('sel', k === i));
    const mk = MANUFACTURERS[dominantMaker(o.build)];
    this.g.setBuild({ ...o.build });
    this.g.setAccent(mk.accent);
    app.stage.frame('cup', first);
    if (!first) sfx('sfx:ui', { kind: 'tick' });
    const state = prog.completed || i < prog.fight ? 'done' : i === prog.fight ? 'next' : 'locked';
    const reward = Math.round(cup.base * (1 + 0.12 * i));
    const chips = SLOTS.map((s) => {
      const part = getPart(o.build[s]);
      const m = MANUFACTURERS[part.maker];
      return h('span', { class: 'pchip', style: `--ac:${hex(m.accent)}`, title: part.name }, iconEl(SLOT_ICON[s]));
    });
    const fightable = state === 'next' || (prog.completed && state === 'done');
    const act = fightable
      ? button(state === 'done' ? 'REMATCH' : 'FIGHT', { primary: true, lg: true, icon: 'play', cls: 'wide', snd: 'confirm', onClick: () => void this.app.go('vs', { cupId: cup.id, fight: i }) })
      : button('Locked', { lg: true, icon: 'lock', cls: 'wide disabled', snd: 'none', sub: 'Win the previous fight' });
    this.panel.style.setProperty('--ac', hex(mk.accent));
    this.panel.replaceChildren(
      h('div', { class: 'cd-top' }, h('div', { class: 'cd-name disp ellip' }, o.name), h('span', { class: 'tag ac' }, mk.name)),
      h('div', { class: 'row' }, h('span', { class: 'kicker b ellip' }, o.title), h('span', { class: 'sp' }), pips(o.difficulty)),
      h('div', { class: 'cd-quirk' }, `“${o.quirk}”`),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, ...o.style.map((s) => h('span', { class: 'tag' }, s))),
      h('div', { class: 'row cd-chips' }, ...chips),
      h('div', { class: 'row cd-foot' },
        h('div', { class: 'col', style: 'gap:2px' }, h('span', { class: 'kicker' }, 'Reward'), h('span', { class: 'cd-rew' }, price(reward), h('b', { class: 'num' }, '+'))),
        h('div', { class: 'sp' }),
        o.boss ? h('span', { class: 'tag bad' }, 'Boss · part drop') : h('span', { class: 'tag' }, 'Part drop 35%')),
      act,
    );
    void fmt;
  }
}
