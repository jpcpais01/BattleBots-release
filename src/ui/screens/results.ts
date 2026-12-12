import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { CUPS } from '../../meta/cups';
import type { GarageScene } from '../../scenes/garage';
import { button, countUp, creditsChip, flyCoins, stars } from '../kit';
import { fmt, h, hex, stagger, wait } from '../dom';
import { coinEl, iconEl } from '../icons';
import { BaseScreen, type Params } from '../screen';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';
import { music } from '../../audio/music';
import type { MatchResult } from '../../combat/match';
import { SLOT_ICON } from './garage';
import { MANUFACTURERS as MF } from '../../bots/data/manufacturers';

const METHOD: Record<string, string> = {
  KO_HEAD: 'HEAD KNOCKED OFF', KO_ARMS: 'BOTH ARMS GONE', KO_LEGS: 'BOTH LEGS GONE', CHEST_EXPLODED: 'REACTOR OVERLOAD', CORE_COLLAPSE: 'CORE COLLAPSE', KO_COUNT: 'COUNTED OUT', DECISION: 'JUDGES’ DECISION',
};

void MF;
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

/** performance rating of one fight: result first, then damage share, accuracy, specials and torn-off parts */
export function rateFight(m: MatchResult): { score: number; grade: Grade; label: string } {
  const won = m.winner === 'player';
  const dealt = Math.max(0, m.damageDealt);
  const taken = Math.max(0, m.damageTaken);
  const share = dealt + taken > 0 ? dealt / (dealt + taken) : 0.5;
  const ps = m.stats?.player;
  const acc = ps && ps.thrown > 0 ? ps.landed / ps.thrown : 0.4;
  let score = (won ? 48 : 12) + share * 30 + acc * 10 + Math.min(6, (ps?.specialHits ?? 0) * 3) + Math.min(6, m.detachedByPlayer * 3);
  if (won && taken < dealt * 0.12) score += 4;
  score = Math.max(0, Math.min(100, Math.round(score)));
  const grade: Grade = score >= 88 ? 'S' : score >= 74 ? 'A' : score >= 58 ? 'B' : score >= 42 ? 'C' : 'D';
  const label = { S: 'Flawless', A: 'Dominant', B: 'Solid', C: 'Scrappy', D: 'Outclassed' }[grade];
  return { score, grade, label };
}

const mmss = (t: number): string => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class ResultsScreen extends BaseScreen {
  readonly id = 'results' as const;
  private alive = true;
  private g!: GarageScene;
  private confettiT = 0;
  private lineEls: Array<{ row: HTMLElement; amt: HTMLElement; to: number }> = [];
  private totalEl!: HTMLElement;
  /** the coin glyph beside the TOTAL: flying coins land on it, never on the digits */
  private totalCoin!: SVGSVGElement;
  private chip!: ReturnType<typeof creditsChip>;
  private win = false;

  async setup(_p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    const lr = app.lastResult!;
    const { settlement: s, match, cup } = lr;
    this.win = s.won;
    this.g = (await app.stage.use('garage')) as GarageScene;
    this.g.reset();
    this.g.setBuild({ ...game.build });
    this.g.bot.setHandPose('both', s.won ? (s.cupCompleted ? 'thumbsUp' : 'fist') : 'peace');
    app.stage.frame('results', true);
    app.setBudget(1);
    app.setMusic('none');
    this.accent = s.won ? 0xffb020 : 0xff5262;
    this.root.classList.add('results', s.won ? 'win' : 'lose');
    this.root.style.setProperty('--ac', hex(this.accent));

    const next = cup.fights[s.nextFight];
    const cupDone = s.cupCompleted;
    const title = s.won ? (cupDone ? 'CUP CHAMPION' : 'VICTORY') : 'DEFEAT';
    const sub = s.won ? `${METHOD[match.method] ?? match.method} · ${mmss(match.time)}` : s.quick ? `${METHOD[match.method] ?? match.method} · ${mmss(match.time)}` : 'Cup attempt lost · retrying is free';

    // rewards
    const rows = h('div', { class: 'rw-lines' });
    this.lineEls = s.lines.map((l) => {
      const amt = h('b', { class: 'num' }, '0');
      const row = h('div', { class: 'rw-line' }, h('span', null, l.label), h('span', { class: 'rw-amt' }, h('em', null, '+'), amt));
      rows.appendChild(row);
      return { row, amt, to: l.amount };
    });
    this.totalEl = h('b', { class: 'num rw-total-v' }, '0');
    this.totalCoin = coinEl();
    this.chip = creditsChip(game.credits - s.total);
    this.chip.el.classList.add('st', 'r');
    const rewards = h('div', { class: 'panel rw-panel st l', 'data-i': 3 },
      rows,
      h('div', { class: 'rw-total' }, h('span', { class: 'kicker' }, 'Total'), h('div', { class: 'row', style: 'gap:.4em' }, this.totalCoin, this.totalEl)));

    // salvage + cup progress
    const side = h('div', { class: 'col rw-side' });
    const partList = [...s.parts, ...(s.prizePart && !s.parts.includes(s.prizePart) ? [s.prizePart] : [])];
    for (const [i, p] of partList.entries()) {
      const m = MANUFACTURERS[p.maker];
      const isPrize = s.prizePart?.id === p.id;
      side.appendChild(h('div', { class: 'panel won-part hold', style: `--ac:${hex(m.accent)}`, 'data-i': 5 + i },
        h('div', { class: 'wp-top' }, h('span', { class: 'tag good' }, isPrize ? 'Cup prize' : 'Salvaged part'), h('span', { class: 'tag ac' }, m.name)),
        h('div', { class: 'row', style: 'gap:calc(var(--u)*2.5)' }, h('span', { class: 'wp-ic' }, iconEl(SLOT_ICON[p.slot])), h('div', { class: 'col', style: 'gap:2px;min-width:0' }, h('b', { class: 'wp-name' }, p.name), h('div', { class: 'row', style: 'gap:calc(var(--u)*1.5)' }, stars(p.tier), h('span', { class: 'kicker' }, p.slot)))),
        h('i', { class: 'shine' })));
    }
    const segs = h('div', { class: 'cp-segs' });
    cup.fights.forEach((_, i) => segs.appendChild(h('i', { class: i < (cupDone ? cup.fights.length : s.nextFight) ? 'on' : i === s.fightIndex && !s.won ? 'bad' : '' })));
    if (!s.quick) side.appendChild(h('div', { class: 'panel flat cup-prog st r', 'data-i': 7 },
      h('div', { class: 'row' }, h('span', { class: 'kicker ellip' }, cup.name), h('div', { class: 'sp' }), cupDone ? stars(s.stars) : h('b', { class: 'num', style: 'font-size:var(--t-m)' }, `${s.won ? s.nextFight : 0}/${cup.fights.length}`)), segs,
      s.unlockedCup ? h('div', { class: 'unlock' }, iconEl('unlock'), h('span', null, h('b', null, 'Unlocked'), ` ${s.unlockedCup.name}`)) : null));

    // actions
    const acts = h('div', { class: 'row rw-acts' });
    if (s.quick) acts.append(button('REMATCH', { primary: true, lg: true, icon: 'reset', snd: 'confirm', cls: 'st z', onClick: () => void app.go('vs', { quick: 'again' }) }), button('NEW OPPONENT', { icon: 'dice', cls: 'st', onClick: () => void app.go('vs', { quick: 'new' }) }), button('Home', { ghost: true, snd: 'back', cls: 'st', onClick: () => void app.go('home') }));
    else if (s.won && !cupDone && next) acts.append(button('NEXT FIGHT', { primary: true, lg: true, icon: 'play', snd: 'confirm', cls: 'st z', onClick: () => void app.go('vs', { cupId: cup.id, fight: s.nextFight }) }));
    else if (!s.won) acts.append(button('TRY AGAIN', { primary: true, lg: true, icon: 'reset', snd: 'confirm', cls: 'st z', onClick: () => void app.go('vs', { cupId: cup.id, fight: 0 }) }));
    else acts.append(button('WORLD TOUR', { primary: true, lg: true, icon: 'globe', snd: 'confirm', cls: 'st z', onClick: () => void app.go('map', { cupId: s.unlockedCup?.id ?? cup.id }) }));
    if (!s.quick) acts.append(button('Garage', { icon: 'nut', cls: 'st', onClick: () => void app.go('garage') }), button('Home', { ghost: true, snd: 'back', cls: 'st', onClick: () => void app.go('home') }));

    this.root.append(
      h('div', { class: 'top pass', style: 'justify-content:flex-end' }, this.chip.el),
      h('div', { class: 'rs-body fill pass' },
        h('div', { class: 'rs-left pass' }, this.buildReport(match)),
        h('div', { class: 'rs-right' },
          h('div', { class: 'rs-title st z', 'data-i': 0 }, h('b', null, title), h('span', null, sub)),
          h('div', { class: 'rs-mid' }, rewards, side.childElementCount ? side : null),
          acts)),
    );
    stagger(this.root);

    // reveal sequence (runs after the screen is visible)
    this.lineEls.forEach((l) => l.row.classList.add('pending'));
    void CUPS;
  }

  /** performance summary: strikes, specials, parts torn off, knockdowns, damage split and a letter grade */
  private buildReport(m: MatchResult): HTMLElement {
    const rate = rateFight(m);
    const ps = m.stats?.player;
    const es = m.stats?.enemy;
    const row = (k: string, to: number, of?: number, frac?: number, unit = ''): HTMLElement => {
      const bar = frac !== undefined ? h('div', { class: 'bar' }, h('i', { style: `--f:${Math.max(0.03, Math.min(1, frac)).toFixed(3)}` })) : null;
      return h('div', { class: 'rp-r' + (bar ? ' has-bar' : '') }, h('span', { class: 'kicker' }, k), h('b', { class: 'num' }, h('em', { 'data-to': String(to) }, '0'), of !== undefined ? h('small', null, `/${of}`) : null, unit ? h('small', null, unit) : null), bar);
    };
    const rows: HTMLElement[] = [];
    if (ps) {
      rows.push(row('Strikes landed', ps.landed, ps.thrown, ps.thrown ? ps.landed / ps.thrown : 0));
      rows.push(row('Specials landed', ps.specialHits, ps.specialUses, ps.specialUses ? ps.specialHits / ps.specialUses : 0));
    }
    rows.push(row('Parts torn off', m.detachedByPlayer));
    if (es) rows.push(row('Knockdowns', es.knockdowns));
    if (ps) rows.push(row('Best combo', ps.maxCombo, undefined, undefined, ' hits'));
    const tot = Math.max(1, m.damageDealt + m.damageTaken);
    const dmg = h('div', { class: 'rp-dmg' },
      h('div', { class: 'rp-dl' }, h('span', { class: 'kicker' }, 'Damage'), h('b', { class: 'num g' }, fmt(m.damageDealt)), h('b', { class: 'num r' }, fmt(m.damageTaken))),
      h('div', { class: 'split' }, h('i', { style: `--f:${(m.damageDealt / tot).toFixed(3)}` }), h('i', { class: 'b' })));
    return h('div', { class: `panel rs-report st l g-${rate.grade}`, 'data-i': 2 },
      h('div', { class: 'rp-head' },
        h('div', { class: 'rp-grade' }, h('b', null, rate.grade)),
        h('div', { class: 'rp-ht' }, h('span', { class: 'kicker' }, 'Performance'), h('b', null, rate.label))),
      h('div', { class: 'rp-rows' }, ...rows),
      dmg);
  }

  override onShow(): void {
    void this.run();
    this.runReport();
  }

  /** counts the report numbers up, fills the bars, then stamps the grade */
  private async runReport(): Promise<void> {
    const rep = this.root.querySelector<HTMLElement>('.rs-report');
    if (!rep) return;
    await wait(420);
    if (!this.alive) return;
    rep.classList.add('go');
    rep.querySelectorAll<HTMLElement>('em[data-to]').forEach((el) => void countUp(el, Number(el.dataset.to), 700, 0, false));
    await wait(900);
    if (!this.alive) return;
    rep.classList.add('graded');
    sfx('sfx:ui', { kind: 'stinger' });
    haptics.play('medium');
  }

  private async run(): Promise<void> {
    const app = this.app;
    const s = app.lastResult!.settlement;
    if (this.win) {
      sfx('sfx:ui', { kind: 'win' });
      sfx('sfx:confetti', {});
      haptics.play('success');
      this.burst();
    } else {
      sfx('sfx:ui', { kind: 'lose' });
      haptics.play('warning');
    }
    await wait(650);
    // each reward line counts up, then a few coins arc into the TOTAL, which ticks up as they land
    let running = 0;
    const flights: Promise<void>[] = [];
    for (const l of this.lineEls) {
      if (!this.alive) return;
      l.row.classList.remove('pending');
      l.row.classList.add('show');
      sfx('sfx:ui', { kind: 'pop' });
      await countUp(l.amt, l.to, 520, 0, false);
      sfx('sfx:ui', { kind: 'coin' });
      const n = Math.max(1, Math.min(4, Math.ceil(l.to / 120)));
      flights.push(
        flyCoins(l.amt, this.totalCoin, n, 460, () => {
          running += l.to / n;
          this.totalEl.textContent = fmt(Math.round(running));
          sfx('sfx:ui', { kind: 'tick' });
          haptics.play('light', 0.3);
        }),
      );
      await wait(150);
    }
    await Promise.all(flights);
    if (!this.alive) return;
    await countUp(this.totalEl, s.total, 380, Math.round(running), true);
    this.totalEl.parentElement?.classList.add('done');
    sfx('sfx:ui', { kind: 'stinger' });
    haptics.play('medium');
    // fanfare: the total pays out into the credits chip
    const bank = app.game.credits - s.total;
    await flyCoins(this.totalCoin, this.chip.el, Math.max(5, Math.min(12, Math.round(s.total / 60))), 720, (i) => {
      if (i % 2 === 0) sfx('sfx:ui', { kind: 'coin' });
    });
    if (!this.alive) return;
    this.chip.set(bank + s.total);
    haptics.play('light');
    // part drops are revealed one by one
    const drops = Array.from(this.root.querySelectorAll<HTMLElement>('.won-part.hold'));
    for (const d of drops) {
      if (!this.alive) return;
      d.classList.remove('hold');
      d.classList.add('drop');
      sfx('sfx:ui', { kind: 'unlock' });
      sfx('sfx:confetti', {});
      haptics.play('success');
      await wait(520);
    }
    if (s.unlockedCup) sfx('sfx:ui', { kind: 'unlock' });
    music.play('menu');
  }

  private burst(): void {
    const p = this.g.particles;
    const H = this.g.bot.height;
    for (let i = 0; i < 3; i++) {
      p.confetti(-0.3 + i * 0.3, H * 0.9, 0, 40, 0.8, 4.5);
    }
    p.sparks(0, H + 0.1, 0, 0, 1, 0, 30, 3.5, 1.4, 1.1, 0.4);
  }

  override tick(dt: number): void {
    if (!this.win) return;
    this.confettiT += dt;
    if (this.confettiT > 1.1 && this.confettiT < 4.5) {
      this.confettiT = 1.1 + (this.confettiT - 1.1) % 1.1 + 1.1;
      const H = this.g.bot.height;
      this.g.particles.confetti((Math.random() - 0.5) * 1.6, H * 1.1, (Math.random() - 0.5) * 0.8, 18, 0.9, 3.2);
    }
  }

  override dispose(): void {
    this.alive = false;
    // the confetti belongs to this screen: it must not carry over into the next one on the shared garage stage
    this.g?.particles.clear();
  }
}
