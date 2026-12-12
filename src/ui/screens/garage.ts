import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { getPart, partsForSlot } from '../../bots/data/parts';
import { deriveStats, type DerivedStats } from '../../bots/data/stats';
import type { BotBuild, MakerId, PartDef, Slot } from '../../bots/data/types';
import { SLOTS } from '../../bots/data/types';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';
import type { GarageScene } from '../../scenes/garage';
import { accentOf, button, price, stars, toast } from '../kit';
import { clear, fmt, h, hex, stagger } from '../dom';
import { icon, iconEl, makerIconEl, type IconName } from '../icons';
import { partRole, specialOf } from '../partInfo';
import { BaseScreen, type Params } from '../screen';

const MAKERS: MakerId[] = ['kodiak', 'zephyr', 'talon', 'volta', 'aegis', 'scrapyard'];

export const SLOT_LABEL: Record<Slot, string> = { head: 'HEAD', chest: 'CHEST', core: 'CORE', arms: 'ARMS', fists: 'FISTS', legs: 'LEGS' };
export const SLOT_ICON: Record<Slot, IconName> = { head: 'head', chest: 'chest', core: 'core', arms: 'arms', fists: 'fists', legs: 'legs' };
export const slotSvg = (s: Slot): string => icon(SLOT_ICON[s]);

interface Delta {
  label: string;
  pct: number;
  text: string;
  /** true when the change is good for the player (weight going up is not) */
  good: boolean;
}

/** compact stat deltas of putting a part into the slot, vs the currently equipped part (largest changes first) */
export function deltasFor(cur: DerivedStats, next: DerivedStats, n = 3): Delta[] {
  const d: Delta[] = [];
  const add = (label: string, a: number, b: number, f: (x: number) => string, goodWhenUp = true): void => {
    if (Math.abs(b - a) < 1e-6) return;
    const pct = a ? (b - a) / Math.abs(a) : 1;
    d.push({ label, pct, text: `${b > a ? '+' : '−'}${f(Math.abs(b - a))}`, good: (b > a) === goodWhenUp });
  };
  add('HP', cur.totalHP, next.totalHP, (x) => fmt(x));
  add('PWR', cur.power, next.power, (x) => fmt(x));
  add('SPD', cur.speed, next.speed, (x) => x.toFixed(2));
  add('ARM', cur.armor * 100, next.armor * 100, (x) => `${x.toFixed(0)}%`);
  add('NRG', cur.energyMax, next.energyMax, (x) => fmt(x));
  add('STB', cur.stability, next.stability, (x) => fmt(x));
  add('RCH', cur.reach, next.reach, (x) => x.toFixed(2));
  add('KG', cur.mass, next.mass, (x) => `${fmt(x)}`, false);
  return d.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, n);
}

const STAT_ROWS: Array<{ label: string; get: (s: DerivedStats) => number; max: number; fmt: (v: number) => string; dfmt: (v: number) => string }> = [
  { label: 'Health', get: (s) => s.totalHP, max: 3200, fmt: (v) => fmt(v), dfmt: (v) => fmt(v) },
  { label: 'Power', get: (s) => s.power, max: 130, fmt: (v) => fmt(v), dfmt: (v) => fmt(v) },
  { label: 'Speed', get: (s) => s.speed, max: 3.6, fmt: (v) => v.toFixed(1), dfmt: (v) => v.toFixed(1) },
  { label: 'Armor', get: (s) => s.armor * 100, max: 34, fmt: (v) => `${v.toFixed(0)}%`, dfmt: (v) => `${v.toFixed(0)}%` },
];

export class GarageUiScreen extends BaseScreen {
  readonly id = 'garage' as const;
  private g!: GarageScene;
  private slot: Slot = 'head';
  private list!: HTMLElement;
  private tiles!: HTMLElement;
  private statsEl!: HTMLElement;
  private statsHead!: HTMLElement;
  private chips!: HTMLElement;
  private footer!: HTMLElement;
  private mkRail!: HTMLElement;
  /** maker filter (null = all); persists across slots so one maker's whole set can be browsed slot by slot */
  private maker: MakerId | null = null;
  private selId: string | null = null;
  private listPanel!: HTMLElement;

  /** fade while the part list continues below the fold */
  private updateMore(): void {
    const l = this.list;
    this.listPanel.classList.toggle('more', l.scrollHeight - l.scrollTop - l.clientHeight > 8);
    this.listPanel.classList.toggle('moreup', l.scrollTop > 8);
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
    this.root.classList.add('garage');

    this.tiles = h('div', { class: 'g-slots' });
    this.statsEl = h('div', { class: 'g-bars' });
    this.statsHead = h('span', { class: 'tx3 num', style: 'font-size:var(--t-s);letter-spacing:.04em' });
    this.chips = h('div', { class: 'g-chips' });
    this.list = h('div', { class: 'g-list' });
    this.footer = h('div', { class: 'g-foot' });
    this.mkRail = h('div', { class: 'g-mk', role: 'tablist', 'aria-label': 'Maker filter' });
    this.listPanel = h('div', { class: 'panel g-right st r', 'data-i': 2 }, this.mkRail, this.list, h('i', { class: 'g-more' }), this.footer);
    this.list.addEventListener('scroll', () => this.updateMore(), { passive: true });
    const stats = h('div', { class: 'panel flat g-stats st l', 'data-i': 7 }, h('div', { class: 'sec-h' }, h('b', null, 'BUILD'), h('span', { class: 'sp' }), this.statsHead), this.statsEl);
    this.root.append(
      this.topbar('GARAGE'),
      h('div', { class: 'g-body fill pass' }, h('div', { class: 'g-left' }, this.tiles, stats), h('div', { class: 'g-center pass' }, this.chips), this.listPanel),
    );
    this.buildTiles();
    this.selectSlot(this.slot, true);
    stagger(this.root);
    this.track(() => {
      // leave the garage showing the equipped build
      if (this.g.build !== undefined) this.g.setBuild({ ...game.build });
    });
  }

  private buildTiles(): void {
    clear(this.tiles);
    SLOTS.forEach((s, i) => {
      const part = getPart(this.app.game.build[s]);
      const m = MANUFACTURERS[part.maker];
      const b = h('button', { class: 'stile tab st l' + (s === this.slot ? ' on' : ''), type: 'button', style: `--ac:${hex(m.accent)}`, 'aria-label': SLOT_LABEL[s], data: { slot: s, snd: 'tab', i: i + 1 } },
        iconEl(SLOT_ICON[s]), h('span', { class: 'sl' }, SLOT_LABEL[s]), h('i', { class: 'mk' }));
      if (this.app.game.d.fresh.some((id) => getPart(id).slot === s)) b.appendChild(h('span', { class: 'dot' }));
      b.addEventListener('click', () => this.selectSlot(s));
      this.tiles.appendChild(b);
    });
  }

  private selectSlot(s: Slot, first = false): void {
    const game = this.app.game;
    this.slot = s;
    this.selId = game.build[s];
    // browsing one maker's set: preview that maker's part for the new slot straight away
    if (this.maker) {
      const mp = partsForSlot(s).find((x) => x.maker === this.maker);
      if (mp) this.selId = mp.id;
    }
    this.tiles.querySelectorAll<HTMLElement>('.stile').forEach((t) => t.classList.toggle('on', t.dataset.slot === s));
    if (!first) this.g.setBuild(this.selId !== game.build[s] ? this.viewBuild() : { ...game.build }, true);
    this.app.stage.focusSlot(s);
    if (!first) this.g.bot.hitPart(s, 'both', 0.3);
    this.renderMakers();
    this.renderList();
    this.renderStats(false);
    this.renderFooter();
  }

  private viewBuild(): BotBuild {
    const b = { ...this.app.game.build };
    if (this.selId) b[this.slot] = this.selId;
    return b;
  }

  /** maker filter: one chip per maker, tap again to clear (a dot marks the maker whose part is equipped in this slot) */
  private renderMakers(): void {
    const game = this.app.game;
    const eqMaker = getPart(game.build[this.slot]).maker;
    const chip = (id: MakerId | null): HTMLElement => {
      const m = id ? MANUFACTURERS[id] : null;
      const b = h('button', { class: 'mkc' + (this.maker === id ? ' on' : '') + (id && id === eqMaker ? ' eq' : ''), type: 'button', role: 'tab', 'aria-selected': this.maker === id ? 'true' : 'false', 'aria-label': m ? m.name : 'All makers', style: m ? `--ac:${hex(m.accent)}` : '', data: { maker: id ?? 'all', snd: 'tab' } },
        h('span', { class: 'md' }, m ? makerIconEl(m.id) : iconEl('grid')));
      b.addEventListener('click', () => this.setMaker(this.maker === id ? null : id));
      return b;
    };
    this.mkRail.replaceChildren(...MAKERS.map((id) => chip(id)));
  }

  private setMaker(id: MakerId | null): void {
    if (this.maker === id) return;
    const game = this.app.game;
    this.maker = id;
    this.selId = game.build[this.slot];
    if (id) {
      const mp = partsForSlot(this.slot).find((x) => x.maker === id);
      if (mp) {
        this.selId = mp.id;
        game.markSeen(mp.id);
      }
    }
    this.g.swapPart(this.viewBuild(), this.slot);
    this.app.stage.focusSlot(this.slot);
    haptics.play('light');
    this.mkRail.querySelectorAll<HTMLElement>('.mkc').forEach((c) => {
      const on = (c.dataset.maker ?? 'all') === (id ?? 'all');
      c.classList.toggle('on', on);
      c.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    this.renderList();
    this.renderStats(true);
    this.renderFooter();
  }

  private renderList(): void {
    const game = this.app.game;
    clear(this.list);
    const equipped = game.build[this.slot];
    const cur = deriveStats(game.build);
    const parts = partsForSlot(this.slot)
      .filter((p) => !this.maker || p.maker === this.maker)
      .sort((a, b) => (a.id === equipped ? -1 : b.id === equipped ? 1 : 0) || Number(game.owns(b.id)) - Number(game.owns(a.id)) || a.tier - b.tier || a.price - b.price);
    parts.forEach((p, i) => {
      const owned = game.owns(p.id);
      const isEq = p.id === equipped;
      const sel = p.id === this.selId;
      const m = MANUFACTURERS[p.maker];
      const sp = specialOf(p);
      const next = deriveStats(game.withPart(p.id));
      const deltas = isEq ? [] : deltasFor(cur, next, sel ? 3 : 1);
      const req = p.requires && getPart(game.build[p.requires.slot]).maker !== p.requires.maker;
      const state = isEq
        ? h('span', { class: 'tag brand', 'aria-label': 'Equipped' }, iconEl('check'))
        : owned ? null : price(p.price);
      const dl = deltas.map((d) => h('span', { class: `delta ${d.good ? 'up' : 'dn'}` }, `${d.text} ${d.label}`));
      const card = h('div', { class: `pcard pressable st r${sel ? ' sel' : ''}${isEq ? ' eq' : ''}${owned ? '' : ' unowned'}${sp ? ' has-sp' : ''}`, style: `--ac:${hex(m.accent)}`, data: { id: p.id, i: 4 + i, snd: 'tick' } },
        h('div', { class: 'pc-row' },
          h('span', { class: 'pc-ic' }, iconEl(SLOT_ICON[p.slot])),
          h('div', { class: 'pc-main' },
            h('div', { class: 'pc-name ellip' }, p.name, game.isFresh(p.id) ? h('span', { class: 'tag good', style: 'margin-left:.6em;height:calc(var(--u)*4.4)' }, 'NEW') : null),
            h('div', { class: 'pc-sub' }, h('span', { class: 'mkn' }, m.name), stars(p.tier)),
            sp ? h('div', { class: 'pc-sp' }, iconEl(sp.icon), h('b', null, sp.name), h('span', { class: 'ellip' }, sp.short)) : null),
          h('div', { class: 'pc-end' }, state, sel ? null : (dl[0] ?? null))),
        sel ? h('div', { class: 'pc-more' },
          sp
            ? h('div', { class: 'pc-spec' }, h('span', { class: 'si' }, iconEl(sp.icon)), h('div', null, h('div', { class: 'k' }, p.slot === 'fists' ? 'FIST SPECIAL' : 'LEG SPECIAL'), h('b', null, sp.name), h('p', null, sp.desc)))
            : h('div', { class: 'pc-blurb' }, p.blurb),
          h('div', { class: 'pc-role' }, partRole(p)),
          dl.length ? h('div', { class: 'pc-deltas' }, ...dl) : null,
          req ? h('span', { class: 'tag warn' }, iconEl('warn'), `Needs ${p.requires!.maker.toUpperCase()} ${p.requires!.slot.toUpperCase()}`) : null) : null);
      card.addEventListener('click', () => this.pick(p));
      this.list.appendChild(card);
    });
    if (this.maker) {
      const all = button('Show all makers', { ghost: true, icon: 'grid', cls: 'wide mk-all', onClick: () => this.setMaker(null) });
      all.classList.add('st', 'r');
      this.list.appendChild(all);
    }
    const selEl = this.list.querySelector('.sel');
    selEl?.scrollIntoView({ block: 'nearest' });
    this.updateMore();
    requestAnimationFrame(() => this.updateMore());
  }

  private renderFooter(): void {
    const game = this.app.game;
    const id = this.selId ?? game.build[this.slot];
    const p = getPart(id);
    const owned = game.owns(id);
    const isEq = id === game.build[this.slot];
    clear(this.footer);
    if (isEq) this.footer.appendChild(button('Equipped', { icon: 'check', cls: 'wide eqd', snd: 'none' }));
    else if (owned) this.footer.appendChild(button('EQUIP', { primary: true, cls: 'wide', snd: 'equip', onClick: () => this.equip(p) }));
    else {
      const can = game.canAfford(p.price);
      const b = button(h('span', { class: 'price' }, can ? 'BUY' : 'NEED', ' ', price(can ? p.price : p.price - game.credits)), { primary: can, cls: 'wide' + (can ? '' : ' cant'), snd: can ? 'buy' : 'error', onClick: () => this.buy(p) });
      this.footer.appendChild(b);
    }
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
    this.renderFooter();
  }

  private equip(p: PartDef, quiet = false): void {
    const game = this.app.game;
    if (!game.equip(p.id)) return;
    this.g.swapPart({ ...game.build }, this.slot);
    haptics.play('success');
    this.g.setAccent(accentOf(game.build));
    this.buildTiles();
    const t = this.tiles.querySelector<HTMLElement>(`.stile[data-slot="${this.slot}"]`);
    t?.classList.add('flash');
    this.renderList();
    this.list.querySelector('.pcard.eq .tag')?.classList.add('popin');
    this.renderStats(false);
    this.renderFooter();
    if (!quiet) toast(`${p.name} equipped`);
  }

  private buy(p: PartDef): void {
    const game = this.app.game;
    if (!game.canAfford(p.price)) {
      toast('Not enough credits', 'bad');
      haptics.play('warning');
      return;
    }
    game.buy(p.id);
    haptics.play('success');
    toast(`${p.name} bought and equipped`);
    this.equip(p, true);
  }

  private renderStats(animate: boolean): void {
    const game = this.app.game;
    const eq = deriveStats(game.build);
    const s = deriveStats(this.viewBuild());
    const differs = this.selId !== game.build[this.slot];
    this.statsHead.textContent = `${s.height.toFixed(2)} m · ${fmt(s.mass)} kg`;
    this.statsEl.replaceChildren(...STAT_ROWS.map((r) => {
      const v = r.get(s);
      const o = r.get(eq);
      const diff = v - o;
      const frac = (x: number): number => Math.max(0.02, Math.min(1, x / r.max));
      const changed = differs && Math.abs(diff) >= (r.max > 100 ? 0.5 : 0.04);
      const track = h('div', { class: 'bar' });
      if (changed) {
        const a = h('i', { class: diff > 0 ? 'gain' : 'loss' });
        a.style.transform = `scaleX(${frac(Math.max(v, o))})`;
        const b = h('i');
        b.style.transform = `scaleX(${frac(Math.min(v, o))})`;
        b.style.zIndex = '3';
        track.append(a, b);
      } else {
        const f = h('i');
        f.style.transform = `scaleX(${frac(v)})`;
        track.appendChild(f);
      }
      return h('div', { class: 'gs' },
        h('div', { class: 'gs-t' }, h('span', null, r.label), h('b', { class: 'num' }, r.fmt(v)), changed ? h('em', { class: `d ${diff > 0 ? 'up' : 'dn'}` }, `${diff > 0 ? '▲' : '▼'}${r.dfmt(Math.abs(diff))}`) : null),
        track);
    }));
    void animate;
    const sets = s.setBonuses;
    this.chips.replaceChildren();
    if (s.overloaded) this.chips.appendChild(h('div', { class: 'gchip warn' }, iconEl('warn'), h('span', null, h('b', null, 'Overloaded'), ` legs carry ${s.loadCapacity} kg, build is ${fmt(s.massAboveLegs)} kg (−25% speed)`)));
    for (const w of s.warnings) if (!w.startsWith('Overloaded')) this.chips.appendChild(h('div', { class: 'gchip warn' }, iconEl('warn'), h('span', null, w.replace(/requires a /, 'needs '))));
    if (sets.length) {
      const m = MANUFACTURERS[sets[0].maker];
      this.chips.appendChild(h('div', { class: 'gchip', style: `--ac:${hex(m.accent)}` }, iconEl('bolt'), h('span', null, h('b', null, `${m.name} set ${sets[0].count}/6`), ` ${m.setBonus.desc}`)));
    }
  }
}
