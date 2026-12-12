import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { CUPS } from '../../meta/cups';
import { button, creditsChip, dominantMaker, iconButton, accentOf, promptDialog } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { iconEl, type IconName } from '../icons';
import { BaseScreen, type Params } from '../screen';
import type { GarageScene } from '../../scenes/garage';
import { ensurePortraits, portraitEl } from '../portraits';
import { isStarterBuild, showcaseBuild } from './title';

export class HomeScreen extends BaseScreen {
  readonly id = 'home' as const;

  async setup(_p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    const g = (await app.stage.use('garage')) as GarageScene;
    g.reset();
    const cup = app.recommendedCup();
    const prog = game.cup(cup.id);
    const fightIdx = Math.min(prog.fight, cup.fights.length - 1);
    const next = cup.fights[fightIdx];
    // the next opponent's portrait is rendered first (it borrows the studio), then the player's bot goes back on the turntable
    ensurePortraits(g, [next.build]);
    // still on the starter scrap: show the premium showcase set; once anything else is equipped it is the player's own garage bot
    const hero = isStarterBuild(game.build) ? showcaseBuild() : game.build;
    g.setBuild({ ...hero });
    g.setAccent(accentOf(hero));
    app.stage.frame('home', true);
    app.setBudget(1);
    app.setMusic('menu');
    this.accent = 0xffb020;
    const doneCups = CUPS.filter((c) => game.cup(c.id).completed).length;
        const fresh = game.d.fresh.length;
    const allDone = doneCups === CUPS.length;
    const r = this.root;
    r.classList.add('home');

    // ---- header: wordmark, then rank (pilot) + currency + settings
    const pilotName = h('div', { class: 'pn' }, game.d.playerName);
    const pilot = h('button', { class: 'pilot st d pressable', type: 'button', 'aria-label': 'Rename pilot', data: { snd: 'tick' } },
      pilotName, h('span', { class: 'ps' }, h('b', { class: 'num' }, fmt(game.d.stats.wins)), ' WINS'));
    pilot.addEventListener('click', () => {
      void promptDialog(app.host, 'PILOT NAME', game.d.playerName).then((v) => {
        if (!v) return;
        game.d.playerName = v;
        game.save.commit();
        pilotName.textContent = v;
      });
    });
    const chip = creditsChip(game.credits);
    chip.el.classList.add('st', 'd');
    this.track(game.save.onChange((d) => chip.set(d.credits)));
    const gear = iconButton('gear', 'Settings', () => void app.go('settings'), 'st d');
    const wordmark = h('div', { class: 'hm-wm st l', 'aria-label': 'BattleBots' }, h('span', null, 'BATTLE', h('b', null, 'BOTS')));
    const top = h('div', { class: 'top' }, wordmark, h('div', { class: 'sp' }), pilot, chip.el, gear);

    // ---- left: navigation (icon + label only)
    const nav = (label: string, ic: IconName, click: () => void, badge?: string, i = 3): HTMLElement => {
      const b = h('button', { class: 'navbtn st l pressable', type: 'button', data: { snd: 'click', i } },
        h('span', { class: 'ni' }, iconEl(ic)),
        h('span', { class: 'nt' }, h('b', null, label)),
        badge ? h('span', { class: 'tag good' }, badge) : null);
      b.addEventListener('click', click);
      return b;
    };
    const left = h('div', { class: 'hm-left' },
      nav('GARAGE', 'nut', () => void app.go('garage'), fresh ? `${fresh} NEW` : undefined, 3),
      nav('SHOP', 'bag', () => void app.go('shop'), undefined, 4),
      nav('WORLD TOUR', 'globe', () => void app.go('map'), undefined, 5));

    // ---- right: next fight + quick battle
    const mk = MANUFACTURERS[dominantMaker(next.build)];
    const port = portraitEl(next.build, next.name, true);
    port.style.setProperty('--ac', hex(mk.accent));
    const cta = allDone
      ? button('WORLD TOUR', { primary: true, lg: true, icon: 'globe', snd: 'confirm', cls: 'wide', onClick: () => void app.go('map') })
      : button('NEXT FIGHT', { primary: true, lg: true, icon: 'play', snd: 'confirm', cls: 'wide', onClick: () => void app.go('vs', { cupId: cup.id, fight: fightIdx }) });
    const quick = button('QUICK BATTLE', { lg: true, icon: 'dice', snd: 'confirm', ghost: true, cls: 'wide', onClick: () => void app.go('vs', { quick: 'new' }) });
    // featured event banner: the cup the UP NEXT fight belongs to (same data as before, restyled) with a pip per fight
    const pips = h('div', { class: 'pips' }, ...cup.fights.map((_, i) => h('i', { class: i < prog.fight ? 'on' : i === fightIdx && !allDone ? 'cur' : '' })));
    const banner = h('div', { class: 'nf-ban' },
      h('div', { class: 'bn-top' }, h('span', { class: 'kick' }, allDone ? 'ALL CUPS CLEARED' : 'FEATURED EVENT'), h('div', { class: 'sp' }), pips, h('span', { class: 'cf num' }, `${Math.min(prog.fight, cup.fights.length)}/${cup.fights.length}`)),
      h('b', { class: 'cn disp ellip' }, cup.name),
      h('span', { class: 'cc ellip' }, `${cup.city}, ${cup.country}`));
    const card = h('div', { class: 'panel nf st r', 'data-i': 3, style: `--ac:${hex(cup.accent)}` },
      banner,
      h('div', { class: 'sec-h' }, h('b', null, allDone ? 'REPLAY' : 'UP NEXT')),
      h('div', { class: 'row nf-opp', style: `--ac:${hex(mk.accent)}` }, port,
        h('div', { class: 'col', style: 'gap:calc(var(--u)*1);min-width:0' },
          h('div', { class: 'nm disp ellip' }, next.name),
          h('div', { class: 'ti ellip' }, next.title))),
      h('div', { class: 'nf-btns' }, cta, quick));

    // slim pilot progress strip (existing save data only): tour progress by fights won, plus the lifetime counters
    const totalFights = CUPS.reduce((n, c) => n + c.fights.length, 0);
    const wonFights = CUPS.reduce((n, c) => n + Math.min(game.cup(c.id).fight, c.fights.length), 0);
    const starSum = CUPS.reduce((n, c) => n + (game.cup(c.id).completed ? game.cup(c.id).stars : 0), 0);
    const stat = (label: string, v: string): HTMLElement => h('div', { class: 'ps-stat' }, h('span', null, label), h('b', { class: 'num' }, v));
    const strip = h('div', { class: 'pstrip st', 'data-i': 6 },
      h('div', { class: 'ps-tour' },
        h('span', { class: 'ps-l' }, 'WORLD TOUR'),
        h('div', { class: 'ps-bar' }, ...CUPS.map((c) => {
          const n = c.fights.length;
          const w = Math.min(game.cup(c.id).fight, n);
          return h('i', { style: `--ac:${hex(c.accent)};--f:${n ? w / n : 0}` });
        })),
        h('b', { class: 'num' }, `${wonFights}/${totalFights}`)),
      stat('WINS', fmt(game.d.stats.wins)),
      stat('FIGHTS', fmt(game.d.stats.fights)),
      stat('CUPS', `${doneCups}/${CUPS.length}`),
      stat('STARS', `${starSum}/${CUPS.length * 3}`));
    r.append(top, h('div', { class: 'hm-body fill pass' }, left, h('div', { class: 'sp pass' }), card), strip);
    stagger(r);
  }
}
