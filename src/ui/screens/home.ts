import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { CUPS } from '../../meta/cups';
import { button, creditsChip, dominantMaker, iconButton, accentOf, promptDialog } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { iconEl, type IconName } from '../icons';
import { BaseScreen, type Params } from '../screen';
import type { GarageScene } from '../../scenes/garage';
import { ensurePortraits, portraitEl } from '../portraits';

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
    g.setBuild({ ...game.build });
    g.setAccent(accentOf(game.build));
    app.stage.frame('home', true);
    app.setBudget(1);
    app.setMusic('menu');
    this.accent = 0xffb020;
    const doneCups = CUPS.filter((c) => game.cup(c.id).completed).length;
        const fresh = game.d.fresh.length;
    const allDone = doneCups === CUPS.length;
    const r = this.root;
    r.classList.add('home');

    // ---- header: pilot + currency + settings
    const initial = (game.d.playerName[0] ?? 'Y').toUpperCase();
    const pilotName = h('div', { class: 'pn disp' }, game.d.playerName);
    const pilot = h('button', { class: 'pilot st l pressable', type: 'button', 'aria-label': 'Rename pilot', data: { snd: 'tick' } },
      h('span', { class: 'av' }, initial),
      h('span', { class: 'col', style: 'gap:2px;align-items:flex-start' }, pilotName, h('span', { class: 'ps' }, h('b', { class: 'num' }, fmt(game.d.stats.wins)), ' WINS')));
    pilot.addEventListener('click', () => {
      void promptDialog(app.host, 'PILOT NAME', game.d.playerName).then((v) => {
        if (!v) return;
        game.d.playerName = v;
        game.save.commit();
        pilotName.textContent = v;
        (pilot.querySelector('.av') as HTMLElement).textContent = v[0];
      });
    });
    const chip = creditsChip(game.credits);
    chip.el.classList.add('st', 'd');
    this.track(game.save.onChange((d) => chip.set(d.credits)));
    const gear = iconButton('gear', 'Settings', () => void app.go('settings'), 'st d');
    const top = h('div', { class: 'top' }, pilot, h('div', { class: 'sp' }), chip.el, gear);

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
    const quick = button('QUICK BATTLE', { lg: true, icon: 'dice', snd: 'confirm', cls: 'wide quiet', onClick: () => void app.go('vs', { quick: 'new' }) });
    const card = h('div', { class: 'panel nf st r', 'data-i': 3, style: `--ac:${hex(cup.accent)}` },
      h('div', { class: 'sec-h' }, h('b', null, allDone ? 'REPLAY' : 'UP NEXT'), h('span', { class: 'sp' }), h('span', { class: 'tx3', style: 'letter-spacing:.06em' }, allDone ? 'ALL CUPS CLEARED' : `${cup.name} ${fightIdx + 1}/${cup.fights.length}`)),
      h('div', { class: 'row nf-opp', style: `--ac:${hex(mk.accent)}` }, port,
        h('div', { class: 'col', style: 'gap:calc(var(--u)*1);min-width:0' },
          h('div', { class: 'nm disp ellip' }, next.name),
          h('div', { class: 'ti ellip' }, next.title))),
      h('div', { class: 'nf-btns' }, cta, quick));
    r.append(top, h('div', { class: 'hm-body fill pass' }, left, h('div', { class: 'sp pass' }), card));
    stagger(r);
  }
}
