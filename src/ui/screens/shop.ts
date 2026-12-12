import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { buildFromMaker, partsOf } from '../../bots/data/parts';
import type { MakerId } from '../../bots/data/types';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';
import type { GarageScene } from '../../scenes/garage';
import { button, price, stars, toast } from '../kit';
import { clear, h, hex, stagger } from '../dom';
import { iconEl, makerIconEl } from '../icons';
import { specialOf } from '../partInfo';
import { BaseScreen, type Params } from '../screen';
import { SLOT_ICON, SLOT_LABEL } from './garage';

const MAKER_ORDER: MakerId[] = ['kodiak', 'zephyr', 'talon', 'volta', 'aegis', 'scrapyard'];

export class ShopScreen extends BaseScreen {
  readonly id = 'shop' as const;
  private g!: GarageScene;
  private maker: MakerId = 'kodiak';
  private list!: HTMLElement;
  private tiles!: HTMLElement;
  private info!: HTMLElement;
  private footer!: HTMLElement;
  private head!: HTMLElement;

  async setup(p: Params): Promise<void> {
    const app = this.app;
    this.g = (await app.stage.use('garage')) as GarageScene;
    this.g.reset();
    app.stage.frame('shop', true);
    app.setBudget(1);
    app.setMusic('menu');
    this.root.classList.add('garage', 'shop');
    this.maker = (p.maker as MakerId) ?? 'kodiak';
    this.tiles = h('div', { class: 'g-slots' });
    this.list = h('div', { class: 'g-list' });
    this.info = h('div', { class: 'panel flat g-stats shop-info st l', 'data-i': 7 });
    this.footer = h('div', { class: 'g-foot' });
    this.head = h('div', { class: 'g-head' });
    const right = h('div', { class: 'panel g-right st r', 'data-i': 2 }, this.head, this.list, this.footer);
    this.root.append(
      this.topbar('PART SHOP'),
      h('div', { class: 'g-body fill pass' }, h('div', { class: 'g-left' }, this.tiles, this.info), h('div', { class: 'g-center pass' }), right),
    );
    stagger(this.root);
    this.buildTiles();
    this.select(this.maker, true);
    this.track(() => this.g.setBuild({ ...app.game.build }));
    this.listPanel = right;
    this.list.addEventListener('scroll', () => this.updateMore(), { passive: true });
  }

  private listPanel!: HTMLElement;
  private updateMore(): void {
    const l = this.list;
    this.listPanel?.classList.toggle('more', l.scrollHeight - l.scrollTop - l.clientHeight > 8);
  }

  private buildTiles(): void {
    clear(this.tiles);
    MAKER_ORDER.forEach((m, i) => {
      const mf = MANUFACTURERS[m];
      const owned = partsOf(m).filter((x) => this.app.game.owns(x.id)).length;
      const b = h('button', { class: 'stile tab mk st l' + (m === this.maker ? ' on' : ''), type: 'button', style: `--ac:${hex(mf.accent)}`, data: { maker: m, snd: 'tab', i: i + 1 }, 'aria-label': mf.name },
        h('span', { class: 'mono' }, mf.name[0]),
        h('span', { class: 'sl' }, mf.name),
        h('span', { class: 'cn num' }, `${owned}/6`),
        h('i', { class: 'mk' }));
      b.addEventListener('click', () => this.select(m));
      this.tiles.appendChild(b);
    });
  }

  private select(m: MakerId, first = false): void {
    this.maker = m;
    const mf = MANUFACTURERS[m];
    this.accent = mf.accent;
    this.tiles.querySelectorAll<HTMLElement>('.stile').forEach((t) => t.classList.toggle('on', t.dataset.maker === m));
    this.root.style.setProperty('--ac', hex(mf.accent));
    this.g.setBuild(buildFromMaker(m), !first);
    this.g.setAccent(mf.accent);
    if (!first) for (const s of ['head', 'chest', 'arms', 'legs'] as const) this.g.bot.hitPart(s, 'both', 0.35);
    this.app.stage.frame('shop', first);
    this.info.replaceChildren(
      h('div', { class: 'si-tag' }, `“${mf.tagline}”`),
      h('div', { class: 'si-row' }, h('span', { class: 'kicker b' }, 'Set bonus · 3+ parts'), h('span', { class: 'si-set' }, mf.setBonus.desc)));
    this.renderList();
  }

  private renderList(): void {
    const game = this.app.game;
    const mf = MANUFACTURERS[this.maker];
    this.head.replaceChildren(h('i', { class: 'mono' }, makerIconEl(mf.id)), h('b', { class: 'disp' }, mf.name), h('span', { class: 'sp' }), h('span', { class: 'tx3' }, `${partsOf(this.maker).filter((x) => game.owns(x.id)).length}/6 owned`));
    clear(this.list);
    partsOf(this.maker).forEach((p, i) => {
      const owned = game.owns(p.id);
      const can = game.canAfford(p.price);
      const sp = specialOf(p);
      const card = h('div', { class: 'pcard shopcard st r' + (owned ? ' eq' : ''), style: `--ac:${hex(mf.accent)}`, data: { id: p.id, i: 3 + i } },
        h('div', { class: 'pc-row' },
          h('span', { class: 'pc-ic' }, iconEl(SLOT_ICON[p.slot])),
          h('div', { class: 'pc-main' },
            h('div', { class: 'pc-name ellip' }, p.name),
            h('div', { class: 'pc-sub' }, h('span', { class: 'mkn' }, SLOT_LABEL[p.slot]), stars(p.tier), p.requires ? h('span', { class: 'tag warn' }, `Needs ${p.requires.maker.toUpperCase()}`) : null),
            sp ? h('div', { class: 'pc-sp' }, iconEl(sp.icon), h('b', null, sp.name), h('span', { class: 'ellip' }, sp.short)) : null),
          owned
            ? h('span', { class: 'tag good', 'aria-label': 'Owned' }, iconEl('check'))
            : button(price(p.price), { primary: can, snd: can ? 'buy' : 'error', cls: 'buy' + (can ? '' : ' cant'), onClick: () => this.buy(p.id) })));
      this.list.appendChild(card);
    });
    const { full, missing } = game.setPrice(this.maker);
    clear(this.footer);
    if (missing.length) {
      const can = game.canAfford(full);
      this.footer.appendChild(button(h('span', { class: 'price' }, 'FULL SET ', price(full)), { primary: can, sub: `${missing.length} parts · 10% off`, snd: can ? 'buy' : 'error', cls: 'wide' + (can ? '' : ' cant'), onClick: () => this.buySet() }));
    } else this.footer.appendChild(h('div', { class: 'gchip', style: `--ac:${hex(mf.accent)}` }, iconEl('check'), h('span', null, h('b', null, 'Full set owned'), ' equip it in the garage')));
    this.buildTiles();
    requestAnimationFrame(() => this.updateMore());
  }

  private buy(id: string): void {
    const game = this.app.game;
    if (game.buy(id)) {
      sfx('sfx:ui', { kind: 'buy' });
      haptics.play('success');
      toast('Purchased. Find it in the garage');
      this.g.bot.hitPart('chest', 'both', 0.6);
      this.renderList();
    } else {
      toast('Not enough credits', 'bad');
      haptics.play('warning');
    }
  }

  private buySet(): void {
    const game = this.app.game;
    if (game.buySet(this.maker)) {
      haptics.play('success');
      toast(`${MANUFACTURERS[this.maker].name} set purchased`);
      for (const s of ['head', 'chest', 'arms', 'legs', 'core', 'fists'] as const) this.g.bot.hitPart(s, 'both', 0.7);
      this.renderList();
    } else {
      toast('Not enough credits', 'bad');
      haptics.play('warning');
    }
  }
}
