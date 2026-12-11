import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { CUPS } from '../../meta/cups';
import { accentOf, button, dominantMaker, promptDialog } from '../kit';
import { fmt, h, hex, stagger } from '../dom';
import { BaseScreen, type Params } from '../screen';
import type { GarageScene } from '../../scenes/garage';
import { ensurePortraits, portraitEl } from '../portraits';

const ICONS = {
  play: '<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M7 4l13 8-13 8z" fill="currentColor"/></svg>',
  garage: '<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zm8.4 5.2l1.6 1.3-2 3.4-2-.8a7.8 7.8 0 01-1.9 1.1l-.3 2.1h-4l-.3-2.1a7.8 7.8 0 01-1.9-1.1l-2 .8-2-3.4 1.6-1.3a7.800 7.800 0 010-2.200L2 10.200l2-3.400 2 .8a7.800 7.800 0 011.900-1.100L8.200 4.400h4l.3 2.100a7.800 7.800 0 011.900 1.100l2-.8 2 3.400-1.600 1.300c.1.700.1 1.500 0 2.200z" fill="currentColor" transform="translate(0 -.5)"/></svg>',
  shop: '<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M4 8h16l-1.500 11h-13zM8 8a4 4 0 018 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="1em" height="1em"><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 2.5v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/></svg>',
};

export class HomeScreen extends BaseScreen {
  readonly id = 'home' as const;

  async setup(_p: Params): Promise<void> {
    const app = this.app;
    const game = app.game;
    const g = (await app.stage.use('garage')) as GarageScene;
    g.reset();
    // the next opponent's portrait is rendered first (it borrows the studio), then the player's bot goes back on the turntable
    const nextCup = app.recommendedCup();
    ensurePortraits(g, [nextCup.fights[Math.min(game.cup(nextCup.id).fight, nextCup.fights.length - 1)].build]);
    g.setBuild({ ...game.build });
    g.setAccent(accentOf(game.build));
    app.stage.frame('home', true);
    app.setBudget(1);
    app.setMusic('menu');
    const maker = MANUFACTURERS[dominantMaker(game.build)];
    this.accent = 0xffb21a;
    void maker;
    const cup = app.recommendedCup();
    const prog = game.cup(cup.id);
    const next = cup.fights[Math.min(prog.fight, cup.fights.length - 1)];
    const doneCups = CUPS.filter((c) => game.cup(c.id).completed).length;
    const fresh = game.d.fresh.length;

    const menu = (label: string, sub: string, icon: string, o: { primary?: boolean; click: () => void; badge?: string; cls?: string }): HTMLElement => {
      const b = h('button', { class: `mbtn st l ${o.primary ? 'primary' : ''} ${o.cls ?? ''}`, type: 'button', data: { snd: o.primary ? 'confirm' : 'click' } },
        h('span', { class: 'ic', html: icon }),
        h('span', { class: 'tx' }, h('b', null, label), h('small', null, sub)),
        o.badge ? h('span', { class: 'badge' }, o.badge) : null,
        h('span', { class: 'ar' }, '❯'));
      b.classList.add('btn-like', 'pressable');
      b.addEventListener('click', o.click);
      return b;
    };

    const left = h('div', { class: 'home-menu' },
      menu('PLAY', `WORLD TOUR · ${doneCups}/${CUPS.length} CUPS`, ICONS.play, { primary: true, click: () => void app.go('map') }),
      menu('GARAGE', 'BUILD & TUNE YOUR BOT', ICONS.garage, { click: () => void app.go('garage'), badge: fresh ? `${fresh} NEW` : undefined }),
      menu('SHOP', 'NEW PARTS', ICONS.shop, { click: () => void app.go('shop') }),
      menu('SETTINGS', 'AUDIO · GRAPHICS', ICONS.gear, { click: () => void app.go('settings'), cls: 'sm' }),
    );

    const bar = this.topbar(game.d.playerName, 'PILOT', {
      back: false,
      extra: [
        h('div', { class: 'chip st d' }, h('span', { class: 'dim' }, 'WINS'), h('span', { class: 'num' }, fmt(game.d.stats.wins))),
      ],
    });

    // tap the pilot name to rename it
    const nameEl = bar.querySelector('h1');
    if (nameEl) {
      nameEl.style.cursor = 'pointer';
      nameEl.title = 'Rename pilot';
      nameEl.addEventListener('click', () => {
        void promptDialog(this.app.host, 'PILOT NAME', game.d.playerName).then((v) => {
          if (!v) return;
          game.d.playerName = v;
          game.save.commit();
          nameEl.replaceChildren(h('small', null, 'PILOT · TAP TO RENAME'), v);
        });
      });
      nameEl.replaceChildren(h('small', null, 'PILOT · TAP TO RENAME'), game.d.playerName);
    }

    const cont = h('div', { class: 'panel next-card st r', style: `--ac:${hex(cup.accent)}` },
      h('div', { class: 'panel-h' }, h('b', null, 'NEXT'), `${cup.name}`),
      h('div', { class: 'nc-row' },
        (() => {
          const p = portraitEl(next.build, next.name, true);
          p.style.setProperty('--ac', hex(MANUFACTURERS[dominantMaker(next.build)].accent));
          return p;
        })(),
        h('div', { class: 'col', style: 'gap:2px;min-width:0' },
          h('div', { class: 'nc-name' }, next.name),
          h('div', { class: 'dim nc-sub' }, `FIGHT ${Math.min(prog.fight, cup.fights.length - 1) + 1} / ${cup.fights.length} · ${cup.city.toUpperCase()}`))),
      button('CONTINUE', { sm: true, primary: true, snd: 'confirm', cls: 'wide', onClick: () => void app.go('cup', { cupId: cup.id }) }));

    this.root.append(bar, h('div', { class: 'home-body fill pass' }, left, h('div', { class: 'sp pass' }), cont));
    stagger(this.root);
  }
}
