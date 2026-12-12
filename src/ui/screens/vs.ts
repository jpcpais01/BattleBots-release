import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { deriveStats, type DerivedStats } from '../../bots/data/stats';
import { CUP_BY_ID, CUPS } from '../../meta/cups';
import { isStyleId, STYLE_IDS, STYLES, type StyleId } from '../../combat/styles';
import type { GarageScene } from '../../scenes/garage';
import { button, dominantMaker, makerTag } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { BaseScreen, type Params } from '../screen';
import { pips } from './cup';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';
import type { BotBuild } from '../../bots/data/types';

const ROWS: Array<{ k: string; label: string; get: (s: DerivedStats) => number; fmt: (v: number) => string }> = [
  { k: 'hp', label: 'HP', get: (s) => s.totalHP, fmt: (v) => fmt(v) },
  { k: 'pwr', label: 'POWER', get: (s) => s.power, fmt: (v) => fmt(v) },
  { k: 'spd', label: 'SPEED', get: (s) => s.speed, fmt: (v) => v.toFixed(1) },
  { k: 'arm', label: 'ARMOR', get: (s) => s.armor * 100, fmt: (v) => `${v.toFixed(0)}%` },
];

export class VsScreen extends BaseScreen {
  readonly id = 'vs' as const;

  async setup(p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    const cup = CUP_BY_ID[p.cupId as string] ?? CUPS[0];
    const idx = Math.min(Number(p.fight ?? 0), cup.fights.length - 1);
    const opp = cup.fights[idx];
    app.session = { cupId: cup.id, fight: idx };
    this.accent = cup.accent;
    const g = (await app.stage.use('garage')) as GarageScene;
    g.reset();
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

    const me = deriveStats(game.build);
    const them = deriveStats(opp.build);
    const mMe = MANUFACTURERS[dominantMaker(game.build)];
    const mThem = MANUFACTURERS[dominantMaker(opp.build)];

    const plate = (side: 'l' | 'r', name: string, maker: ReturnType<typeof dominantMaker>, sub: HTMLElement | string, tagline: string): HTMLElement => {
      const m = MANUFACTURERS[maker];
      return h('div', { class: `panel vs-plate ${side} st ${side}`, style: `--ac:${hex(m.accent)}`, 'data-i': side === 'l' ? 1 : 2 },
        h('div', { class: 'vp-top' }, makerTag(maker), h('span', { class: 'dim vp-sub' }, sub)),
        h('div', { class: 'vp-name' }, name),
        h('div', { class: 'vp-tag' }, tagline));
    };
    const statCard = (side: 'l' | 'r', s: DerivedStats, other: DerivedStats, accent: number): HTMLElement => {
      const rows = ROWS.map((r) => {
        const v = r.get(s), o = r.get(other), mx = Math.max(v, o, 1e-6);
        const win = v >= o;
        return h('div', { class: `vsr ${win ? 'win' : ''}` }, h('span', { class: 'lbl' }, r.label), h('div', { class: 'track' }, h('i', { style: `transform:scaleX(${Math.max(0.04, v / mx)})` })), h('b', { class: 'num' }, r.fmt(v)));
      });
      return h('div', { class: `panel glass vs-stats ${side} st ${side}`, style: `--ac:${hex(accent)}`, 'data-i': side === 'l' ? 3 : 4 }, ...rows);
    };

    const sub = h('span', null, `FIGHT ${idx + 1}/${cup.fights.length}`);
    // fighting style picker (DESIGN 7.1): the player never steers a fight, they pick HOW the bot fights
    let style: StyleId = isStyleId(game.d.playerStyle) ? game.d.playerStyle : 'balanced';
    const blurb = h('div', { class: 'vs-blurb' });
    const oppStyle = STYLES[opp.styleId];
    const setBlurb = (): void => blurb.replaceChildren(h('em', null, STYLES[style].name), ` ${STYLES[style].blurb}`, h('br'), h('span', { class: 'dim' }, `${opp.name}: ${oppStyle.name}`));
    const chips = STYLE_IDS.map((id) => {
      const b = h('button', { class: `vs-chip${id === style ? ' on' : ''}`, type: 'button', data: { snd: 'tab' } }, STYLES[id].name === 'COUNTER-PUNCHER' ? 'COUNTER' : STYLES[id].name === 'LIMB HUNTER' ? 'LIMB HUNT' : STYLES[id].name);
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
    const picker = h('div', { class: 'vs-style' }, h('small', null, 'FIGHTING STYLE'), h('div', { class: 'vs-chips' }, ...chips), blurb);
    this.root.append(
      h('div', { class: 'vs-top pass' },
        plate('l', game.d.playerName, dominantMaker(game.build), 'YOU', mMe.tagline),
        h('div', { class: 'vs-cup st d', 'data-i': 0 }, h('small', null, cup.city.toUpperCase()), h('b', null, cup.name), h('div', { class: 'dim', style: 'font-size:var(--fs-xs);letter-spacing:.2em' }, sub)),
        plate('r', opp.name, dominantMaker(opp.build), pips(opp.difficulty), `“${opp.quirk}”`)),
      h('div', { class: 'vs-mid pass' }, h('div', { class: 'vs-big st z', 'data-i': 3 }, 'VS')),
      h('div', { class: 'vs-bot pass' },
        statCard('l', me, them, mMe.accent),
        h('div', { class: 'vs-actions' },
          picker,
          button('FIGHT', { primary: true, big: true, snd: 'start', cls: 'st z pulse', onClick: () => this.fight(cup.id, idx) }),
          button('❮ BACK', { sm: true, ghost: true, snd: 'back', cls: 'st', onClick: () => app.back() })),
        statCard('r', them, me, mThem.accent)),
    );
    stagger(this.root);
    this.root.classList.add('vs');
    void haptics;
    void sfx;
  }

  private fight(cupId: string, idx: number): void {
    haptics.play('heavy');
    void this.app.runFight(CUP_BY_ID[cupId], idx);
  }
}
void ({} as BotBuild);
