import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { deriveStats, type DerivedStats } from '../../bots/data/stats';
import { CUP_BY_ID, CUPS, type Cup } from '../../meta/cups';
import { isStyleId, STYLE_IDS, STYLES, type StyleId } from '../../combat/styles';
import type { GarageScene } from '../../scenes/garage';
import { button, dominantMaker } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { iconEl, type IconName } from '../icons';
import { BaseScreen, type Params } from '../screen';
import { pips } from './cup';
import { haptics } from '../../core/haptics';
import { cachedPortrait, ensurePortraits, portraitEl } from '../portraits';

const ROWS: Array<{ label: string; get: (s: DerivedStats) => number; fmt: (v: number) => string }> = [
  { label: 'Health', get: (s) => s.totalHP, fmt: (v) => fmt(v) },
  { label: 'Power', get: (s) => s.power, fmt: (v) => fmt(v) },
  { label: 'Speed', get: (s) => s.speed, fmt: (v) => v.toFixed(1) },
  { label: 'Armor', get: (s) => s.armor * 100, fmt: (v) => `${v.toFixed(0)}%` },
];

const STYLE_SHORT: Record<string, string> = { BALANCED: 'BALANCE', 'COUNTER-PUNCHER': 'COUNTER', 'LIMB HUNTER': 'LIMBS', 'OUT-BOXER': 'OUTBOX', AGGRESSOR: 'AGGRO' };

export class VsScreen extends BaseScreen {
  readonly id = 'vs' as const;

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
    ensurePortraits(g, [opp.build]);
    g.setBuild({ ...game.build });
    g.setVersus({ ...opp.build });
    g.viewShiftTarget = g.viewShift = 0;
    const H = Math.max(g.bot.height, 2.3);
    g.rig.distTarget = g.rig.distance = H * 1.3 + 3.5;
    g.rig.focusTarget.set(0, H * 0.47, 0);
    g.rig.focus.copy(g.rig.focusTarget);
    g.rig.autoSpin = 0;
    app.setBudget(1);
    app.setMusic('menu');
    this.root.classList.add('vs');

    const me = deriveStats(game.build);
    const them = deriveStats(opp.build);
    const mMe = MANUFACTURERS[dominantMaker(game.build)];
    const mThem = MANUFACTURERS[dominantMaker(opp.build)];

    const plate = (side: 'l' | 'r', name: string, maker: ReturnType<typeof dominantMaker>, extra: HTMLElement | null, build?: typeof opp.build): HTMLElement => {
      const m = MANUFACTURERS[maker];
      const port = build && cachedPortrait(build) ? portraitEl(build, name, true) : null;
      return h('div', { class: `panel vs-plate ${side} st ${side}`, style: `--ac:${hex(m.accent)}`, 'data-i': side === 'l' ? 1 : 2 },
        port,
        h('div', { class: 'vp-main' },
          h('div', { class: 'vp-name disp ellip' }, name),
          h('div', { class: 'vp-sub' }, h('span', null, m.name), extra)));
    };
    const statCard = (side: 'l' | 'r', s: DerivedStats, other: DerivedStats, accent: number): HTMLElement => {
      const rows = ROWS.map((r) => {
        const v = r.get(s), o = r.get(other), mx = Math.max(v, o, 1e-6);
        const win = v >= o;
        const bar = h('div', { class: 'bar' }, h('i', { style: `transform:scaleX(${Math.max(0.04, v / mx)})` }));
        return h('div', { class: `vsr ${win ? 'win' : ''}` }, h('span', { class: 'kicker' }, r.label), h('b', { class: 'num' }, r.fmt(v)), bar);
      });
      return h('div', { class: `panel flat vs-stats ${side} st ${side}`, style: `--ac:${hex(accent)}`, 'data-i': side === 'l' ? 4 : 5 }, ...rows);
    };

    // fighting style picker (DESIGN 7.1): the player never steers a fight, they pick HOW the bot fights
    let style: StyleId = isStyleId(game.d.playerStyle) ? game.d.playerStyle : 'balanced';
    const blurb = h('div', { class: 'vs-blurb' });
    const oppStyle = STYLES[opp.styleId];
    const setBlurb = (): void => blurb.replaceChildren(h('b', null, STYLES[style].name), ' ', STYLES[style].blurb);
    const chips = STYLE_IDS.map((id) => {
      const nm = STYLES[id].name;
      const b = h('button', { class: `schip pressable${id === style ? ' on' : ''}`, type: 'button', 'aria-label': nm, data: { snd: 'tab' } }, iconEl(id as IconName), h('span', null, STYLE_SHORT[nm] ?? nm));
      b.addEventListener('click', () => {
        style = id;
        game.d.playerStyle = id;
        game.save.commit();
        for (const c of chips) c.classList.toggle('on', c === b);
        setBlurb();
      });
      return b;
    });
    setBlurb();
    const ctl = h('div', { class: 'vs-ctl' },
      h('div', { class: 'vs-style st', 'data-i': 6 }, h('div', { class: 'schips' }, ...chips), blurb),
      button('FIGHT', { primary: true, lg: true, icon: 'play', snd: 'start', cls: 'st z wide', onClick: () => this.fight(cup, idx) }));

    this.root.append(
      h('div', { class: 'vs-top pass' },
        button('Back', { iconOnly: true, icon: 'back', snd: 'back', cls: 'back st l', onClick: () => app.back() }),
        plate('l', game.d.playerName, dominantMaker(game.build), h('span', { class: 'tx3' }, 'Your bot')),
        h('div', { class: 'vs-cup st d', 'data-i': 0 }, h('b', null, cup.name), h('span', { class: 'fn' }, quick ? 'Exhibition' : `Fight ${idx + 1} of ${cup.fights.length}`)),
        plate('r', opp.name, dominantMaker(opp.build), h('span', { class: 'row', style: 'gap:6px' }, pips(opp.difficulty), h('span', { class: 'tx3' }, oppStyle.name)), opp.build)),
      h('div', { class: 'vs-mid pass' }, h('div', { class: 'vs-big st z', 'data-i': 3 }, 'VS')),
      h('div', { class: 'vs-bot pass' }, statCard('l', me, them, mMe.accent), ctl, statCard('r', them, me, mThem.accent)),
    );
    stagger(this.root);
    void haptics;
  }

  private fight(cup: Cup, idx: number): void {
    haptics.play('heavy');
    void this.app.runFight(cup, idx);
  }
}
