import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { getPart, partsForSlot } from '../../bots/data/parts';
import { deriveStats, type DerivedStats } from '../../bots/data/stats';
import type { BotBuild, PartDef, Slot } from '../../bots/data/types';
import { SLOTS } from '../../bots/data/types';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';
import type { GarageScene } from '../../scenes/garage';
import { accentOf, button, makerTag, radar, radarValues, stars, toast } from '../kit';
import { clear, fmt, h, hex, stagger } from '../dom';
import { BaseScreen, type Params } from '../screen';

export const SLOT_LABEL: Record<Slot, string> = { head: 'HEAD', chest: 'CHEST', core: 'CORE', arms: 'ARMS', fists: 'FISTS', legs: 'LEGS' };
export const SLOT_ICON: Record<Slot, string> = {
  head: '<path d="M6 9a6 6 0 0112 0v7a2 2 0 01-2 2H8a2 2 0 01-2-2zM8 11h8v3H8z" fill="currentColor"/>',
  chest: '<path d="M4 5h16l-2 10-6 4-6-4z" fill="currentColor"/><path d="M9 9h6" stroke="#0b0e14" stroke-width="1.6"/>',
  core: '<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
  arms: '<path d="M4 7h6v4h4V7h6v4a3 3 0 01-3 3h-3v5H10v-5H7a3 3 0 01-3-3z" fill="currentColor"/>',
  fists: '<path d="M6 10a2 2 0 014 0 2 2 0 014 0 2 2 0 014 0v6a4 4 0 01-4 4h-4a4 4 0 01-4-4z" fill="currentColor"/>',
  legs: '<path d="M7 3h4v10l1 8H7zM13 3h4v18h-5l1-8z" fill="currentColor"/>',
};
const slotSvg = (s: Slot): string => `<svg viewBox="0 0 24 24" width="1.3em" height="1.3em">${SLOT_ICON[s]}</svg>`;

interface Delta {
  label: string;
  pct: number;
  text: string;
}

/** compact stat deltas of putting `id` into the slot, vs the currently equipped part */
export function deltasFor(cur: DerivedStats, next: DerivedStats): Delta[] {
  const d: Delta[] = [];
  const add = (label: string, a: number, b: number, f: (x: number) => string): void => {
    if (Math.abs(b - a) < 1e-6) return;
    const pct = a ? (b - a) / Math.abs(a) : 1;
    d.push({ label, pct, text: `${b > a ? '+' : '−'}${f(Math.abs(b - a))}` });
  };
  add('HP', cur.totalHP, next.totalHP, (x) => fmt(x));
  add('PWR', cur.power, next.power, (x) => fmt(x));
  add('SPD', cur.speed, next.speed, (x) => x.toFixed(2));
  add('ARM', cur.armor * 100, next.armor * 100, (x) => `${x.toFixed(0)}%`);
  add('NRG', cur.energyMax, next.energyMax, (x) => fmt(x));
  add('STB', cur.stability, next.stability, (x) => fmt(x));
  add('RCH', cur.reach, next.reach, (x) => x.toFixed(2));
  add('WGT', cur.mass, next.mass, (x) => `${fmt(x)}`);
  return d.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 3);
}

export class GarageUiScreen extends BaseScreen {
  readonly id = 'garage' as const;
  private g!: GarageScene;
  private slot: Slot = 'head';
  private list!: HTMLElement;
  private rail!: HTMLElement;
  private rd = radar(132);
  private info!: HTMLElement;
  private warn!: HTMLElement;
  private selId: string | null = null;
  private listPanel!: HTMLElement;

  /** fade + "MORE" chip while the part list continues below the fold */
  private updateMore(): void {
    const l = this.list;
    this.listPanel.classList.toggle('more', l.scrollHeight - l.scrollTop - l.clientHeight > 8);
  }

  async setup(p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    this.g = (await app.stage.use('garage')) as GarageScene;
    this.g.reset();
    this.g.setBuild({ ...game.build });
    this.g.setAccent(accentOf(game.build));
    app.stage.frame('garage', true);
    app.setBudget(1);
    app.setMusic('menu');
    this.slot = (p.slot as Slot) ?? 'head';
    this.accent = accentOf(game.build);

    this.rail = h('div', { class: 'g-rail' });
    this.list = h('div', { class: 'g-list' });
    this.info = h('div', { class: 'g-info' });
    this.warn = h('div', { class: 'g-warn' });
    const stat = h('div', { class: 'panel glass g-stat st l' + (matchMedia('(max-height:460px) and (min-aspect-ratio:2/1)').matches ? '' : ' open'), 'data-i': 3 }, h('div', { class: 'panel-h' }, h('b', null, 'BUILD')), h('div', { class: 'g-statrow' }, this.rd.el, this.info), this.warn);
    const listPanel = h('div', { class: 'panel glass g-listpanel st r', 'data-i': 2 }, h('div', { class: 'panel-h g-slothead' }), this.list, h('div', { class: 'g-more' }, '▾ MORE'));
    this.listPanel = listPanel;
    stat.addEventListener('click', () => {
      stat.classList.toggle('open');
      sfx('sfx:ui', { kind: 'tick' });
    });
    this.list.addEventListener('scroll', () => this.updateMore(), { passive: true });
    this.root.append(
      this.topbar('GARAGE', 'BUILD YOUR BOT'),
      h('div', { class: 'g-main fill pass' }, this.rail, h('div', { class: 'g-center pass' }, stat), listPanel),
    );
    this.buildRail();
    this.selectSlot(this.slot, true);
    stagger(this.root);
    this.track(() => {
      // leave the garage showing the equipped build
      if (this.g.build !== undefined) this.g.setBuild({ ...game.build });
    });
  }

  private buildRail(): void {
    clear(this.rail);
    SLOTS.forEach((s, i) => {
      const part = getPart(this.app.game.build[s]);
      const m = MANUFACTURERS[part.maker];
      const b = h('button', { class: 'tab st l' + (s === this.slot ? ' on' : ''), type: 'button', style: `--ac:${hex(m.accent)}`, data: { slot: s, snd: 'tab', i: i + 1 } },
        h('span', { class: 'ic', html: slotSvg(s) }), h('span', { class: 'tw' }, h('span', { class: 'tl' }, SLOT_LABEL[s]), h('span', { class: 'cnt' }, part.name.split(' ')[0])));
      if (this.app.game.d.fresh.some((id) => getPart(id).slot === s)) b.appendChild(h('span', { class: 'dot' }));
      b.addEventListener('click', () => this.selectSlot(s));
      this.rail.appendChild(b);
    });
  }

  private selectSlot(s: Slot, first = false): void {
    const game = this.app.game;
    this.slot = s;
    this.selId = game.build[s];
    this.rail.querySelectorAll<HTMLElement>('.tab').forEach((t) => t.classList.toggle('on', t.dataset.slot === s));
    if (!first) this.g.setBuild({ ...game.build }, true);
    this.app.stage.focusSlot(s);
    if (!first) this.g.bot.hitPart(s, 'both', 0.3);
    const head = this.root.querySelector('.g-slothead') as HTMLElement;
    head.replaceChildren(h('b', null, SLOT_LABEL[s]), `${partsForSlot(s).length} PARTS`);
    this.renderList();
    this.renderStats(false);
  }

  private viewBuild(): BotBuild {
    const b = { ...this.app.game.build };
    if (this.selId) b[this.slot] = this.selId;
    return b;
  }

  private renderList(): void {
    const game = this.app.game;
    clear(this.list);
    const equipped = game.build[this.slot];
    const cur = deriveStats(game.build);
    const parts = partsForSlot(this.slot).slice().sort((a, b) => (a.id === equipped ? -1 : b.id === equipped ? 1 : 0) || Number(game.owns(b.id)) - Number(game.owns(a.id)) || a.tier - b.tier || a.price - b.price);
    parts.forEach((p, i) => {
      const owned = game.owns(p.id);
      const isEq = p.id === equipped;
      const sel = p.id === this.selId;
      const m = MANUFACTURERS[p.maker];
      const next = deriveStats(game.withPart(p.id));
      const deltas = isEq ? [] : deltasFor(cur, next);
      const req = p.requires && getPart(game.build[p.requires.slot]).maker !== p.requires.maker;
      const card = h('div', { class: `pcard pressable st r${sel ? ' sel' : ''}${isEq ? ' eq' : ''}${owned ? '' : ' unowned'}`, style: `--ac:${hex(m.accent)}`, data: { id: p.id, i: 4 + i, snd: 'tick' } },
        h('div', { class: 'pc-top' },
          h('div', { class: 'pc-name' }, p.name, game.isFresh(p.id) ? h('span', { class: 'tag good', style: 'margin-left:.6em' }, 'NEW') : null),
          h('div', { class: 'pc-state' }, isEq ? h('span', { class: 'tag ac' }, 'EQUIPPED') : owned ? h('span', { class: 'tag' }, 'OWNED') : h('span', { class: 'price' }, h('i', { class: 'coin' }), fmt(p.price)))),
        h('div', { class: 'pc-mid' }, makerTag(p.maker), stars(p.tier), req ? h('span', { class: 'tag warn' }, `NEEDS ${p.requires!.maker.toUpperCase()} ${p.requires!.slot.toUpperCase()}`) : null),
        h('div', { class: 'pc-deltas' }, ...(deltas.length ? deltas.map((d) => h('span', { class: `delta ${d.pct > 0 === (d.label !== 'WGT') ? 'up' : 'dn'}` }, `${d.label} ${d.text}`)) : [h('span', { class: 'delta eq' }, isEq ? 'CURRENT PART' : 'NO CHANGE')])),
        sel ? this.detail(p, owned, isEq) : null);
      card.addEventListener('click', () => this.pick(p));
      this.list.appendChild(card);
    });
    const selEl = this.list.querySelector('.sel');
    selEl?.scrollIntoView({ block: 'nearest' });
    this.updateMore();
    requestAnimationFrame(() => this.updateMore());
  }

  private detail(p: PartDef, owned: boolean, isEq: boolean): HTMLElement {
    const game = this.app.game;
    const can = game.canAfford(p.price);
    const act = isEq
      ? null
      : owned
        ? button('EQUIP', { primary: true, sm: true, snd: 'equip', cls: 'wide', onClick: () => this.equip(p) })
        : button(`BUY · ${fmt(p.price)}`, { primary: can, sm: true, snd: can ? 'buy' : 'error', cls: 'wide' + (can ? '' : ' cant'), onClick: () => this.buy(p) });
    return h('div', { class: 'pc-detail' }, h('div', { class: 'pc-blurb' }, p.blurb), h('div', { class: 'pc-special' }, this.specialLine(p)), act);
  }

  private specialLine(p: PartDef): string {
    const s = p.stats as Record<string, number | string>;
    if (p.slot === 'fists') return `SPECIAL · ${s.special}`;
    if (p.slot === 'legs') return `LOAD ${s.loadCapacity} KG · DODGE ${(Number(s.dodge) * 100).toFixed(0)}% · KICK ${s.kickPower}`;
    if (p.slot === 'core') return `STABILITY ${s.stability} · REGEN ${s.energyRegen} · TURN ${s.turnSpeed}`;
    if (p.slot === 'head') return `ACCURACY ${s.accuracy} · REACTION ${s.reaction} MS`;
    if (p.slot === 'arms') return `PUNCH SPEED ${s.punchSpeed} · REACH ${s.reach}`;
    return `ENERGY CAP ${s.energyCap} · HP ${p.hp} · ARMOR ${(p.armor * 100).toFixed(0)}%`;
  }

  private pick(p: PartDef): void {
    if (this.selId === p.id) return;
    const game = this.app.game;
    this.selId = p.id;
    game.markSeen(p.id);
    this.g.swapPart(this.viewBuild(), this.slot);
    this.app.stage.focusSlot(this.slot);
    sfx('sfx:ui', { kind: 'tick' });
    haptics.play('light');
    this.renderList();
    this.renderStats(true);
  }

  private equip(p: PartDef, quiet = false): void {
    const game = this.app.game;
    if (!game.equip(p.id)) return;
    this.g.swapPart({ ...game.build }, this.slot);
    haptics.play('success');
    this.g.setAccent(accentOf(game.build));
    this.buildRail();
    this.renderList();
    this.renderStats(false);
    if (!quiet) toast(`${p.name} EQUIPPED`);
  }

  private buy(p: PartDef): void {
    const game = this.app.game;
    if (!game.canAfford(p.price)) {
      toast('NOT ENOUGH CREDITS', 'bad');
      haptics.play('warning');
      return;
    }
    game.buy(p.id);
    haptics.play('success');
    toast(`${p.name} PURCHASED + EQUIPPED`);
    this.equip(p, true);
  }

  private renderStats(animate: boolean): void {
    const game = this.app.game;
    const eq = deriveStats(game.build);
    const vb = this.viewBuild();
    const s = deriveStats(vb);
    const differs = this.selId !== game.build[this.slot];
    this.rd.set(radarValues(s), differs ? radarValues(eq) : null, animate);
    const sets = s.setBonuses;
    this.info.replaceChildren(
      h('div', { class: 'ir' }, h('span', { class: 'lbl' }, 'HEIGHT'), h('b', { class: 'num' }, `${s.height.toFixed(2)} m`)),
      h('div', { class: 'ir' }, h('span', { class: 'lbl' }, 'WEIGHT'), h('b', { class: 'num' }, `${fmt(s.mass)} kg`)),
      h('div', { class: 'ir' }, h('span', { class: 'lbl' }, 'TOTAL HP'), h('b', { class: 'num' }, fmt(s.totalHP))),
      h('div', { class: 'ir' }, h('span', { class: 'lbl' }, 'SET'), sets.length
        ? h('b', { style: `color:${hex(MANUFACTURERS[sets[0].maker].accent)}` }, `${MANUFACTURERS[sets[0].maker].name} ${sets[0].count}/6`)
        : h('b', { class: 'dim' }, 'NONE')));
    this.warn.replaceChildren();
    if (s.overloaded) this.warn.appendChild(h('div', { class: 'warnchip' }, h('b', null, '⚠ OVERLOADED'), ` LEGS CARRY ${s.loadCapacity} KG, BUILD IS ${fmt(s.massAboveLegs)} KG · −25% SPEED`));
    for (const w of s.warnings) if (!w.startsWith('Overloaded')) this.warn.appendChild(h('div', { class: 'warnchip' }, h('b', null, '⚠'), ` ${w.toUpperCase()}`));
    if (sets.length) this.warn.appendChild(h('div', { class: 'setchip', style: `--ac:${hex(MANUFACTURERS[sets[0].maker].accent)}` }, h('b', null, `${MANUFACTURERS[sets[0].maker].setBonus.label.toUpperCase()}`), ` ${sets[0].full ? '' : '½ '}${MANUFACTURERS[sets[0].maker].setBonus.desc.toUpperCase()}`));
    else this.warn.appendChild(h('div', { class: 'setchip off' }, 'MATCH 3+ PARTS FROM ONE MAKER FOR A SET BONUS'));
  }
}
