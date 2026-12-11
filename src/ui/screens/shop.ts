import { MANUFACTURERS } from '../../bots/data/manufacturers';
import { buildFromMaker, partsOf } from '../../bots/data/parts';
import type { MakerId } from '../../bots/data/types';
import { MAKER_IDS } from '../../bots/data/types';
import { sfx } from '../../combat/sfxEvents';
import { haptics } from '../../core/haptics';
import type { GarageScene } from '../../scenes/garage';
import { button, makerTag, stars, toast } from '../kit';
import { clear, fmt, h, hex, stagger } from '../dom';
import { BaseScreen, type Params } from '../screen';
import { SLOT_ICON, SLOT_LABEL } from './garage';

const MAKER_ORDER: MakerId[] = ['kodiak', 'zephyr', 'talon', 'volta', 'aegis', 'scrapyard'];

export class ShopScreen extends BaseScreen {
  readonly id = 'shop' as const;
  private g!: GarageScene;
  private maker: MakerId = 'kodiak';
  private list!: HTMLElement;
  private tabs!: HTMLElement;
  private blurb!: HTMLElement;
  private setBtn!: HTMLElement;

  async setup(p: Params): Promise<void> {
    const app = this.app;
    this.g = (await app.stage.use('garage')) as GarageScene;
    this.g.reset();
    app.stage.frame('shop', true);
    app.setBudget(1);
    app.setMusic('menu');
    this.maker = (p.maker as MakerId) ?? 'kodiak';
    this.tabs = h('div', { class: 'g-rail shop-tabs' });
    this.list = h('div', { class: 'g-list' });
    this.blurb = h('div', { class: 'panel glass shop-blurb st l', 'data-i': 3 });
    this.setBtn = h('div', { class: 'shop-set' });
    const listPanel = h('div', { class: 'panel glass g-listpanel st r', 'data-i': 2 }, h('div', { class: 'panel-h shop-h' }), this.list, this.setBtn);
    this.root.append(
      this.topbar('PART SHOP', 'MANUFACTURERS'),
      h('div', { class: 'g-main fill pass' }, this.tabs, h('div', { class: 'g-center pass' }, this.blurb), listPanel),
    );
    stagger(this.root);
    this.buildTabs();
    this.select(this.maker, true);
    this.track(() => this.g.setBuild({ ...app.game.build }));
  }

  private buildTabs(): void {
    clear(this.tabs);
    MAKER_ORDER.forEach((m, i) => {
      const mf = MANUFACTURERS[m];
      const owned = partsOf(m).filter((x) => this.app.game.owns(x.id)).length;
      const b = h('button', { class: 'tab st l' + (m === this.maker ? ' on' : ''), type: 'button', style: `--ac:${hex(mf.accent)}`, data: { maker: m, snd: 'tab', i: i + 1 } },
        h('span', { class: 'mk', style: `background:${hex(mf.accent)}` }),
        h('span', { class: 'tw' }, h('span', { class: 'tl' }, mf.name), h('span', { class: 'cnt' }, `${owned}/6`)));
      b.addEventListener('click', () => this.select(m));
      this.tabs.appendChild(b);
    });
  }

  private select(m: MakerId, first = false): void {
    this.maker = m;
    const mf = MANUFACTURERS[m];
    this.accent = mf.accent;
    this.tabs.querySelectorAll<HTMLElement>('.tab').forEach((t) => t.classList.toggle('on', t.dataset.maker === m));
    this.root.style.setProperty('--ac', hex(mf.accent));
    this.g.setBuild(buildFromMaker(m), !first);
    this.g.setAccent(mf.accent);
    if (!first) for (const s of ['head', 'chest', 'arms', 'legs'] as const) this.g.bot.hitPart(s, 'both', 0.35);
    this.app.stage.frame('shop', first);
    this.blurb.replaceChildren(
      h('div', { class: 'panel-h' }, h('b', null, mf.name)),
      h('div', { class: 'sb-tag' }, `“${mf.tagline}”`),
      h('div', { class: 'sb-focus' }, h('span', { class: 'lbl' }, 'FOCUS'), mf.focus.toUpperCase()),
      h('div', { class: 'sb-focus' }, h('span', { class: 'lbl' }, '3+ SET'), `${mf.setBonus.desc.toUpperCase()}`),
    );
    this.renderList();
  }

  private renderList(): void {
    const game = this.app.game;
    const mf = MANUFACTURERS[this.maker];
    const head = this.root.querySelector('.shop-h') as HTMLElement;
    head.replaceChildren(h('b', null, mf.name), mf.fullName.toUpperCase().replace(mf.name, '').trim() || 'SURPLUS');
    clear(this.list);
    partsOf(this.maker).forEach((p, i) => {
      const owned = game.owns(p.id);
      const can = game.canAfford(p.price);
      const card = h('div', { class: 'pcard shopcard st r' + (owned ? ' eq' : ''), style: `--ac:${hex(mf.accent)}`, data: { id: p.id, i: 3 + i } },
        h('div', { class: 'sc-ic', html: `<svg viewBox="0 0 24 24" width="1.6em" height="1.6em">${SLOT_ICON[p.slot]}</svg>` }),
        h('div', { class: 'col sc-mid' },
          h('div', { class: 'pc-name' }, p.name),
          h('div', { class: 'pc-mid' }, h('span', { class: 'lbl' }, SLOT_LABEL[p.slot]), stars(p.tier), p.requires ? h('span', { class: 'tag warn' }, `NEEDS ${p.requires.maker.toUpperCase()} ${p.requires.slot.toUpperCase()}`) : null),
          h('div', { class: 'pc-blurb' }, p.blurb)),
        owned
          ? h('span', { class: 'tag good' }, 'OWNED')
          : button(h('span', { class: 'price' }, h('i', { class: 'coin' }), fmt(p.price)), { sm: true, primary: can, snd: can ? 'buy' : 'error', cls: can ? '' : 'cant', onClick: () => this.buy(p.id) }));
      this.list.appendChild(card);
    });
    const { full, missing } = game.setPrice(this.maker);
    clear(this.setBtn);
    if (missing.length) {
      const can = game.canAfford(full);
      this.setBtn.appendChild(button(`BUY FULL SET · ${fmt(full)}`, { primary: can, sub: `${missing.length} PARTS · 10% OFF`, snd: can ? 'buy' : 'error', cls: 'wide stack setb' + (can ? '' : ' cant'), onClick: () => this.buySet() }));
    } else this.setBtn.appendChild(h('div', { class: 'setchip', style: `--ac:${hex(mf.accent)}` }, h('b', null, 'FULL SET OWNED'), ' EQUIP IT IN THE GARAGE'));
    this.buildTabs();
  }

  private buy(id: string): void {
    const game = this.app.game;
    if (game.buy(id)) {
      sfx('sfx:ui', { kind: 'buy' });
      haptics.play('success');
      toast('PURCHASED · FIND IT IN THE GARAGE');
      this.g.bot.hitPart('chest', 'both', 0.6);
      this.renderList();
    } else {
      toast('NOT ENOUGH CREDITS', 'bad');
      haptics.play('warning');
    }
  }

  private buySet(): void {
    const game = this.app.game;
    if (game.buySet(this.maker)) {
      haptics.play('success');
      toast(`${MANUFACTURERS[this.maker].name} SET PURCHASED`);
      for (const s of ['head', 'chest', 'arms', 'legs', 'core', 'fists'] as const) this.g.bot.hitPart(s, 'both', 0.7);
      this.renderList();
    } else {
      toast('NOT ENOUGH CREDITS', 'bad');
      haptics.play('warning');
    }
  }
}
void MAKER_IDS;
void makerTag;
