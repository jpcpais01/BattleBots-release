import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { CUPS } from '../../meta/cups';
import { button, creditsChip, dominantMaker, iconButton, accentOf, promptDialog } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { iconEl, type IconName } from '../icons';
import { BaseScreen, type Params } from '../screen';
import type { GarageScene } from '../../scenes/garage';
import { ensurePortraits, portraitEl } from '../portraits';
import { pips } from './cup';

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
    const totalStars = CUPS.reduce((a, c) => a + game.cup(c.id).stars, 0);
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

    // ---- left: career + navigation
    const segs = h('div', { class: 'segs' });
    CUPS.forEach((c) => {
      const p = game.cup(c.id);
      segs.appendChild(h('i', { class: p.completed ? 'on' : p.unlocked ? 'cur' : '', style: `--ac:${hex(c.accent)}` }));
    });
    const career = h('div', { class: 'panel career st l', 'data-i': 2 },
      h('div', { class: 'row', style: 'align-items:flex-end;gap:calc(var(--u)*2.5)' },
        h('div', { class: 'big disp' }, h('b', { class: 'num' }, `${doneCups}`), h('small', null, `/${CUPS.length}`)),
        h('div', { class: 'col', style: 'gap:2px;padding-bottom:3px' }, h('span', { class: 'kicker' }, 'World tour'), h('span', { class: 'cl' }, 'CUPS WON')),
        h('div', { class: 'sp' }),
        h('div', { class: 'row', style: 'gap:6px;color:var(--brand);padding-bottom:3px' }, iconEl('star'), h('b', { class: 'num', style: 'font-size:var(--t-l)' }, String(totalStars)))),
      segs);
    const nav = (label: string, sub: string, ic: IconName, click: () => void, badge?: string, i = 3): HTMLElement => {
      const b = h('button', { class: 'navbtn st l pressable', type: 'button', data: { snd: 'click', i } },
        h('span', { class: 'ni' }, iconEl(ic)),
        h('span', { class: 'nt' }, h('b', null, label), h('small', null, sub)),
        badge ? h('span', { class: 'tag good' }, badge) : null,
        iconEl('chevR', 'ar'));
      b.addEventListener('click', click);
      return b;
    };
    const left = h('div', { class: 'hm-left' }, career,
      nav('GARAGE', 'Build and tune your bot', 'nut', () => void app.go('garage'), fresh ? `${fresh} NEW` : undefined, 3),
      nav('SHOP', 'Buy new parts', 'bag', () => void app.go('shop'), undefined, 4),
      nav('WORLD TOUR', `${doneCups} of ${CUPS.length} cups cleared`, 'globe', () => void app.go('map'), undefined, 5));

    // ---- right: next fight
    const mk = MANUFACTURERS[dominantMaker(next.build)];
    const port = portraitEl(next.build, next.name, true);
    port.style.setProperty('--ac', hex(mk.accent));
    const cta = allDone
      ? button('WORLD TOUR', { primary: true, lg: true, icon: 'globe', snd: 'confirm', cls: 'wide', onClick: () => void app.go('map') })
      : button('NEXT FIGHT', { primary: true, lg: true, icon: 'play', snd: 'confirm', cls: 'wide pulse', onClick: () => void app.go('vs', { cupId: cup.id, fight: fightIdx }) });
    const cupRow = h('button', { class: 'cuprow pressable', type: 'button', data: { snd: 'tick' } },
      h('span', { class: 'ellip' }, allDone ? 'ALL CUPS CLEARED' : `${cup.name} · FIGHT ${fightIdx + 1}/${cup.fights.length}`), iconEl('chevR'));
    cupRow.addEventListener('click', () => void app.go('cup', { cupId: cup.id }));
    const card = h('div', { class: 'panel nf st r', 'data-i': 3, style: `--ac:${hex(cup.accent)}` },
      h('div', { class: 'sec-h' }, h('b', null, allDone ? 'REPLAY' : 'UP NEXT'), h('span', { class: 'sp' }), h('span', { class: 'tx3', style: 'letter-spacing:.06em' }, cup.city.toUpperCase())),
      h('div', { class: 'row nf-opp', style: `--ac:${hex(mk.accent)}` }, port,
        h('div', { class: 'col', style: 'gap:calc(var(--u)*1.2);min-width:0' },
          h('div', { class: 'nm disp ellip' }, next.name),
          h('div', { class: 'ti ellip' }, next.title),
          pips(next.difficulty))),
      cupRow,
      cta);
    r.append(top, h('div', { class: 'hm-body fill pass' }, left, h('div', { class: 'sp pass' }), card));
    stagger(r);
  }
}
