import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { getPart } from '../../bots/data/parts';
import { deriveStats, type DerivedStats } from '../../bots/data/stats';
import type { BotBuild, MakerId } from '../../bots/data/types';
import { CUP_BY_ID, CUPS, type Cup } from '../../meta/cups';
import type { GarageScene } from '../../scenes/garage';
import { button, dominantMaker } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { iconEl } from '../icons';
import { specialOf } from '../partInfo';
import { BaseScreen, type Params } from '../screen';
import { pips } from './cup';
import { haptics } from '../../core/haptics';
import { ensurePortraits } from '../portraits';

interface Row {
  label: string;
  get: (s: DerivedStats) => number;
  fmt: (v: number) => string;
}

const ROWS: Row[] = [
  { label: 'Health', get: (s) => s.totalHP, fmt: (v) => fmt(v) },
  { label: 'Power', get: (s) => s.power, fmt: (v) => fmt(v) },
  { label: 'Speed', get: (s) => s.speed, fmt: (v) => v.toFixed(1) },
  { label: 'Armor', get: (s) => s.armor * 100, fmt: (v) => `${v.toFixed(0)}%` },
];

/**
 * Pre-fight "tale of the tape": both bots on the turntable stage, a tape card on each side (name, maker, size, four key stats
 * compared against the other bot, and the specials their fists and legs carry), then FIGHT. No decisions here: the fight is a
 * spectator match, the player only chooses to start it (and, in the arena, can shout coach orders).
 */
export class VsScreen extends BaseScreen {
  readonly id = 'vs' as const;
  private bars: Array<{ el: HTMLElement; to: number }> = [];
  private nums: Array<{ el: HTMLElement; to: number; fmt: (v: number) => string }> = [];

  async setup(p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    // a Quick Battle ('new' = fresh random opponent, 'again' = rematch) runs in a synthetic one-fight cup
    const quick = !!p.quick;
    const cup = quick ? app.prepareQuick(p.quick === 'again') : CUP_BY_ID[p.cupId as string] ?? CUPS[0];
    const idx = Math.min(Number(p.fight ?? 0), cup.fights.length - 1);
    const opp = cup.fights[idx];
    app.session = { cupId: cup.id, fight: idx };
    this.accent = cup.accent;
    const g = (await app.stage.use('garage')) as GarageScene;
    g.reset();
    ensurePortraits(g, [game.build, opp.build]);
    g.setBuild({ ...game.build });
    g.setVersus({ ...opp.build }, [game.d.playerName, opp.name]);
    app.stage.frameVersus();
    app.setBudget(1);
    app.setMusic('menu');
    this.root.classList.add('vs');

    const me = deriveStats(game.build);
    const them = deriveStats(opp.build);

    this.root.append(
      // diagonal split light (blue corner vs amber-red corner) with a bright seam behind the giant VS
      h('div', { class: 'vs-split', 'aria-hidden': 'true' },
        h('div', { class: 'vs-sp' }, h('i', { class: 'vs-lt' }), h('i', { class: 'vs-rt' }), h('i', { class: 'vs-seam' }))),
      h('div', { class: 'top pass vs-head' },
        button('Back', { iconOnly: true, icon: 'back', snd: 'back', cls: 'back st l', onClick: () => app.back() }),
        h('div', { class: 'sp' }),
        h('div', { class: 'vs-cup st d', 'data-i': 0 },
          h('span', { class: 'kicker b' }, quick ? 'Exhibition' : `Fight ${idx + 1} of ${cup.fights.length}`),
          h('b', null, cup.name)),
        h('div', { class: 'sp' }),
        h('div', { class: 'vs-back-pad' })),
      h('div', { class: 'vs-mid pass' }, h('div', { class: 'vs-big st z', 'data-i': 3 }, h('i'), h('b', { 'data-t': 'VS' }, 'VS'), h('i'))),
      h('div', { class: 'vs-body fill pass' },
        this.tape('l', game.d.playerName, 'YOUR BOT', game.build, me, them, null),
        h('div', { class: 'sp pass' }),
        this.tape('r', opp.name, opp.title || 'CHALLENGER', opp.build, them, me, opp.difficulty)),
      h('div', { class: 'vs-go pass' },
        button('FIGHT', { primary: true, lg: true, icon: 'play', snd: 'start', cls: 'st z', onClick: () => this.fight(cup, idx) })),
    );
    stagger(this.root);
  }

  /** one side's tape card */
  private tape(side: 'l' | 'r', name: string, tag: string, build: BotBuild, s: DerivedStats, other: DerivedStats, threat: 1 | 2 | 3 | 4 | 5 | null): HTMLElement {
    const maker: MakerId = dominantMaker(build);
    const m = MANUFACTURERS[maker];
    const base = side === 'l' ? 4 : 5;
    const rows = ROWS.map((r, i) => {
      const v = r.get(s);
      const o = r.get(other);
      const mx = Math.max(v, o, 1e-6);
      const lead = v > o + 1e-6;
      const fill = h('i');
      const val = h('b', { class: 'num' }, r.fmt(0));
      this.bars.push({ el: fill, to: Math.max(0.04, v / mx) });
      this.nums.push({ el: val, to: v, fmt: r.fmt });
      return h('div', { class: `vsr${lead ? ' win' : ''}`, vars: { d: `${360 + i * 90 + (side === 'r' ? 40 : 0)}ms` } },
        h('span', { class: 'kicker' }, r.label), val, h('div', { class: 'bar' }, fill));
    });
    const chips = (['fists', 'legs'] as const).map((slot) => {
      const part = getPart(build[slot]);
      const sp = specialOf(part);
      if (!sp) return null;
      const pm = MANUFACTURERS[part.maker];
      return h('div', { class: 'spc', style: `--ac:${hex(pm.accent)}` },
        h('span', { class: 'spc-i' }, iconEl(sp.icon)),
        h('div', { class: 'spc-t' },
          h('span', { class: 'spc-k' }, slot === 'fists' ? 'Fists' : 'Legs'),
          h('b', null, sp.name)));
    });
    return h('div', { class: `panel tape ${side} st ${side}`, style: `--ac:${hex(m.accent)}`, 'data-i': base },
      h('div', { class: 'tp-head' },
        h('span', { class: 'kicker tp-tag ellip' }, tag),
        h('div', { class: 'tp-name disp ellip' }, name),
        h('div', { class: 'tp-maker' }, h('i'), h('span', null, m.name),
          threat ? h('span', { class: 'tp-thr' }, h('em', null, 'Threat'), pips(threat)) : h('span', { class: 'tp-sz num' }, `${s.height.toFixed(2)} m  ·  ${fmt(s.mass)} kg`))),
      h('div', { class: 'tp-rows' }, ...rows),
      h('div', { class: 'tp-sp' }, ...chips));
  }

  override onShow(): void {
    // the bars fill and the numbers count up once the screen is in, in the order they are read
    this.bars.forEach((b, i) => requestAnimationFrame(() => {
      b.el.style.transitionDelay = `${380 + (i % 4) * 90}ms`;
      b.el.style.transform = `scaleX(${b.to.toFixed(3)})`;
    }));
    const t0 = performance.now();
    const step = (now: number): void => {
      if (!this.root.isConnected) return;
      let busy = false;
      this.nums.forEach((n, i) => {
        const u = Math.max(0, Math.min(1, (now - t0 - 380 - (i % 4) * 90) / 700));
        if (u < 1) busy = true;
        const e = 1 - Math.pow(1 - u, 3);
        n.el.textContent = n.fmt(n.to * e);
      });
      if (busy) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  private fight(cup: Cup, idx: number): void {
    haptics.play('heavy');
    void this.app.runFight(cup, idx);
  }
}
