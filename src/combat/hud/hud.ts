import { PerspectiveCamera, Vector3 } from 'three';
import { MANUFACTURERS } from '../../bots/data/manufacturers';
import type { MakerId } from '../../bots/data/types';
import type { Fighter } from '../fighter';
import { STYLES, type StyleId } from '../styles';
import { TUNE } from '../tuning';
import type { PartKey } from '../types';
import type { CalloutKind, World } from '../world';
import { bus } from '../../core/events';
import { icon } from '../../ui/icons';
import { cachedPortrait } from '../../ui/portraits';
import { specialOf } from '../../ui/partInfo';
import { getPart } from '../../bots/data/parts';
import { CoachPanel } from './coach';
import { HUD_CSS } from './style';

const _v = new Vector3();
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** damage colour ramp: green -> yellow -> orange -> red */
function dmgColor(f: number): string {
  const stops: Array<[number, number, number]> = [[61, 245, 138], [245, 214, 61], [255, 138, 42], [255, 47, 61]];
  const x = Math.min(0.999, Math.max(0, f)) * 3;
  const i = Math.floor(x);
  const t = x - i;
  const a = stops[i];
  const b = stops[i + 1];
  return `rgb(${(a[0] + (b[0] - a[0]) * t) | 0},${(a[1] + (b[1] - a[1]) * t) | 0},${(a[2] + (b[2] - a[2]) * t) | 0})`;
}

/** part-damage figure (viewBox 44 x 70): one cell per part, filled green -> red by damage and outlined in the part's maker colour */
const SIL: Array<{ k: PartKey; slot: 'head' | 'chest' | 'core' | 'arms' | 'legs'; x: number; y: number; w: number; h: number; r: number }> = [
  { k: 'head', slot: 'head', x: 15, y: 1, w: 14, h: 12, r: 4.5 },
  { k: 'chest', slot: 'chest', x: 10, y: 15, w: 24, h: 19, r: 4 },
  { k: 'core', slot: 'core', x: 14, y: 36, w: 16, h: 9, r: 3 },
  { k: 'armR', slot: 'arms', x: 1, y: 15, w: 8, h: 30, r: 4 },
  { k: 'armL', slot: 'arms', x: 35, y: 15, w: 8, h: 30, r: 4 },
  { k: 'legR', slot: 'legs', x: 12, y: 47, w: 9.5, h: 22, r: 3 },
  { k: 'legL', slot: 'legs', x: 22.5, y: 47, w: 9.5, h: 22, r: 3 },
];

/** thin engraved detail over the doll cells (visor slit, chest seam, elbow / knee joints) */
const SIL_DETAIL = 'M18.2 7h7.6M22 15v18M14 25h16M15 40.5h14M1.4 29h7.2M35.4 29h7.2M12.4 58h8.7M22.9 58h8.7';

/** sfx fire ids -> the names the players read (fallback when no `special:used` event arrives) */
const FX_NAME: Record<string, string> = { haymaker: 'Haymaker', piston: 'Piston Punch', jet: 'Jet Fist', buzz: 'Buzzsaw', buzzsaw: 'Buzzsaw', tesla: 'Tesla Knuckle', parry: 'Bulwark Parry' };

interface Side {
  root: HTMLElement;
  bar: HTMLElement;
  fill: HTMLElement;
  trail: HTMLElement;
  energy: HTMLElement;
  /** the part doll: shown 2.5 s after a part takes a big hit or comes off, then rests as a 35% ghost */
  fig: HTMLElement;
  figT: number;
  /** damage trail: seconds of hold left, and the drain's start value / elapsed time */
  hold: number;
  dFrom: number;
  dT: number;
  /** 0 healthy, 1 hurt, 2 critical (bar colour) */
  tone: number;
  /** body-silhouette cells (array, not Map: the per-frame loop must not allocate iterator entries) */
  cells: { k: PartKey; g: SVGGElement; x: SVGGElement | undefined; last: number }[];
  trailV: number;
  lastHp: number;
  lastEnergy: number;
  hitAlt: boolean;
  /** the SPECIAL row (label, icon, bar): gold while the special is ready */
  sub: HTMLElement;
  spReady: boolean;
}

/** a hit shows a floating number only from this much damage up (crits always do) */
const BIG_HIT = 75;
/** damage trail: bright hold, then a quick drain (seconds) */
const TRAIL_HOLD = 0.35;
const TRAIL_DRAIN = 0.45;
/** a part losing more than this share of its health in one go (or coming off) pops the part doll up */
const DOLL_HIT = 0.15;
const DOLL_SHOW = 2.5;

/**
 * Broadcast fight HUD in DOM/CSS (DESIGN 8.6): a compact scorebug (two fighter plates around the round clock: name, health bar
 * with a delayed damage trail, energy bar, special-ready bolt and a per-part damage silhouette that goes green -> red and shows an
 * X when a part is gone), special-attack banners, a lower-third commentary line, the corner coach panel, replay bug, between-round
 * stat card, combo counter, floating damage numbers, callouts, countdown, VS cards and the result banner. One root element,
 * removed on dispose.
 */
export class FightHud {
  private readonly root: HTMLElement;
  private readonly camera: PerspectiveCamera;
  private readonly fighters: [Fighter, Fighter];
  private readonly playerIdx: number;
  private readonly names: [string, string];
  private sides: Side[] = [];
  private top: HTMLElement;
  /** the fight is decided: the scorebug leaves at once (the KO card and director own the screen) */
  private koHide = false;
  private timerEl: HTMLElement;
  private callEls: HTMLElement[] = [];
  private callI = 0;
  private critAt = -9999;
  /** true from the moment the fight is decided (ko / victory / stretcher / done): fight-time banners stay off */
  private ended = false;
  private numEls: HTMLElement[] = [];
  private numI = 0;
  private comboEl: HTMLElement;
  private comboT = 0;
  private countEl: HTMLElement;
  private vsEl: HTMLElement;
  private vsHidden = false;
  private vsT = 0;
  /** damage numbers only show for crits and big hits while the fight is live */
  private numsOn = true;
  private resultEl: HTMLElement;
  private capEl: HTMLElement;
  private capT = 0;
  private w = 844;
  private h = 390;
  private ro: ResizeObserver | null = null;
  private lastTimer = -1;
  private style: HTMLStyleElement;
  private roundEl!: HTMLElement;
  private refEls: HTMLElement[] = [];
  private refT = [0, 0];
  private rcEl: HTMLElement;
  private replayEl: HTMLElement;
  private rplEl: HTMLElement;
  private tickEl: HTMLElement;
  private ffEl: HTMLElement;
  private lbEls: HTMLElement[] = [];
  private spcEls: HTMLElement[] = [];
  private spcT = [0, 0];
  private spcLast = [-9, -9];
  private spcPending: Array<number | null> = [null, null];
  readonly coach: CoachPanel;
  private offs: Array<() => void> = [];
  private snap: Array<{ thrown: number; landed: number; blocked: number; evaded: number; dmg: number; downs: number }> = [];

  constructor(root: HTMLElement, fighters: [Fighter, Fighter], names: [string, string], playerIdx: number, camera: PerspectiveCamera) {
    this.root = root;
    this.camera = camera;
    this.fighters = fighters;
    this.names = names;
    this.playerIdx = playerIdx;
    this.style = document.createElement('style');
    this.style.textContent = HUD_CSS;
    root.appendChild(this.style);
    const top = document.createElement('div');
    top.className = 'bb-top';
    this.top = top;
    root.appendChild(top);
    for (let i = 0; i < 2; i++) top.appendChild(this.makePanel(i, names[i]));
    this.timerEl = document.createElement('div');
    this.timerEl.className = 'bb-timer';
    this.timerEl.innerHTML = `<i class="rd">R1</i><b>60</b><span class="bb-rp">${'<i></i>'.repeat(TUNE.rounds)}</span>`;
    this.roundEl = this.timerEl.querySelector('.rd') as HTMLElement;
    top.insertBefore(this.timerEl, top.children[1]);
    const mk = (cls: string, parent: HTMLElement = root): HTMLElement => {
      const e = document.createElement('div');
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    for (let i = 0; i < 2; i++) this.lbEls.push(mk(`bb-lb ${i ? 'b' : 't'}`));
    for (let i = 0; i < 4; i++) this.callEls.push(mk('bb-call'));
    for (let i = 0; i < 14; i++) this.numEls.push(mk('bb-num'));
    this.spcEls = [mk('bb-spc l'), mk('bb-spc r')];
    this.comboEl = mk('bb-combo');
    this.countEl = mk('bb-count');
    this.vsEl = mk('bb-vs');
    this.resultEl = mk('bb-result');
    this.capEl = mk('bb-caption');
    this.refEls = [mk('bb-ref l'), mk('bb-ref r')];
    this.rcEl = mk('bb-rc');
    this.rplEl = mk('bb-rpl');
    this.rplEl.innerHTML = '<i class="vg"></i><i class="fr"></i><i class="gr"></i>';
    this.replayEl = mk('bb-replay');
    this.replayEl.innerHTML = this.replayHtml('');
    this.tickEl = mk('bb-ticker');
    this.ffEl = mk('bb-ff');
    this.ffEl.innerHTML = `<span>${icon('ff')}Fast forward</span>`;
    this.coach = new CoachPanel(root);
    this.setRound(1);
    this.measure();
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.measure());
      this.ro.observe(root);
    }
    // special attacks: the gameplay side announces `special:used { who, partSlot, name }`; the sfx cue is the fallback
    this.offs.push(bus.on('special:used', (p) => this.onSpecialEvent(p as unknown)));
    this.offs.push(bus.on('sfx:special', (p) => {
      const e = p as { id: string; fighter: number; stage: string };
      if (e.stage !== 'fire' || !FX_NAME[e.id]) return;
      const i = e.fighter === 1 ? 1 : 0;
      if (this.spcPending[i] !== null) return;
      this.spcPending[i] = window.setTimeout(() => {
        this.spcPending[i] = null;
        this.special(i, 'fists', FX_NAME[e.id]);
      }, 140);
    }));
  }

  private measure(): void {
    this.w = this.root.clientWidth || window.innerWidth;
    this.h = this.root.clientHeight || window.innerHeight;
    // the HUD is laid out in % of the screen: 1% of each axis, in px
    this.root.style.setProperty('--hp', `${this.h / 100}px`);
    this.root.style.setProperty('--wp', `${this.w / 100}px`);
  }

  private makePanel(i: number, name: string): HTMLElement {
    const f = this.fighters[i];
    const maker = f.dominantMaker();
    const accent = hex(MANUFACTURERS[maker].accent);
    const p = document.createElement('div');
    p.className = `bb-panel ${i === 0 ? 'l' : 'r'}`;
    p.style.setProperty('--ac', accent);
    let sil = '';
    let xs = '';
    for (const c of SIL) {
      const pm = MANUFACTURERS[f.bot.parts[c.slot].maker];
      sil += `<g data-k="${c.k}" style="--pc:${hex(pm.accent)}"><rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="${c.r}"/></g>`;
      if (c.k === 'chest' || c.k === 'core') continue;
      const cx = c.x + c.w / 2, cy = c.y + c.h / 2, d = Math.min(c.w, c.h) * 0.3;
      xs += `<g data-x="${c.k}"><path d="M${cx - d} ${cy - d}L${cx + d} ${cy + d}M${cx + d} ${cy - d}L${cx - d} ${cy + d}"/></g>`;
    }
    xs = `<path class="bb-dt" d="${SIL_DETAIL}"/>` + xs;
    const sp = specialOf(getPart(f.build.fists));
    const portrait = cachedPortrait(f.build);
    const mono = escapeHtml(name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase() || '?');
    p.innerHTML = `
      <div class="bb-chip">${portrait ? `<img src="${portrait}" alt="" draggable="false">` : `<b>${mono}</b>`}</div>
      <i class="bb-tab"></i>
      <div class="bb-bar"><div class="bb-bi"><div class="bb-trail"></div><div class="bb-fill"></div></div></div>
      <div class="bb-sub"><div class="bb-en"><div class="bb-enf"></div></div><span class="bb-spl" title="${escapeHtml(sp?.name ?? 'Special')}">${icon(sp?.icon ?? 'special')}</span></div>
      <div class="bb-who"><span class="bb-name">${escapeHtml(name)}</span><em class="bb-mk">${MANUFACTURERS[maker].name}</em></div>
      <div class="bb-fig"><svg class="bb-sil" viewBox="0 0 44 70" aria-hidden="true">${sil}<g class="bb-x">${xs}</g></svg></div>`;
    const xm = new Map<string, SVGGElement>();
    p.querySelectorAll<SVGGElement>('g[data-x]').forEach((g) => xm.set(g.dataset.x as string, g));
    const cells: Side['cells'] = [];
    p.querySelectorAll<SVGGElement>('g[data-k]').forEach((g) => cells.push({ k: g.dataset.k as PartKey, g, x: xm.get(g.dataset.k as string), last: -1 }));
    this.sides[i] = {
      root: p,
      bar: p.querySelector('.bb-bar') as HTMLElement,
      fill: p.querySelector('.bb-fill') as HTMLElement,
      trail: p.querySelector('.bb-trail') as HTMLElement,
      energy: p.querySelector('.bb-enf') as HTMLElement,
      fig: p.querySelector('.bb-fig') as HTMLElement,
      figT: 0,
      hold: 0,
      dFrom: 1,
      dT: 0,
      tone: 0,
      cells,
      trailV: 1,
      lastHp: 1,
      lastEnergy: -1,
      hitAlt: false,
      sub: p.querySelector('.bb-sub') as HTMLElement,
      spReady: false,
    };
    return p;
  }

  setPhaseVisible(v: boolean): void {
    this.top.classList.toggle('hide', !v || this.koHide);
  }

  stopControls(): void {
    /* controls keep working until the fighters are locked by the world */
  }

  // ---- overlays ----------------------------------------------------------------------------------------

  showVS(names: [string, string], makers: [MakerId, MakerId], extra: { label?: string; styles?: [StyleId, StyleId] } = {}): void {
    const card = (i: number): string => {
      const m = MANUFACTURERS[makers[i]];
      const sp = specialOf(getPart(this.fighters[i].build.fists));
      return `<div class="bb-card ${i === 0 ? 'l' : 'r'}" style="--ac:${hex(m.accent)}"><b>${escapeHtml(names[i])}</b><i>${m.name}${sp ? `<em>/</em>${escapeHtml(sp.name)}` : ''}</i></div>`;
    };
    this.vsEl.innerHTML = `${extra.label ? `<div class="bb-vs-lab">${escapeHtml(extra.label)}</div>` : ''}<div class="bb-vs-row">${card(0)}<div class="bb-vstxt">VS</div>${card(1)}</div>`;
    clearTimeout(this.vsT);
    this.vsHidden = false;
    this.vsEl.classList.remove('out', 'gone');
    this.vsEl.classList.add('in');
  }

  /** fade the lower-third out; `instant` drops it at once (the intro was skipped, the fight is already live) */
  hideVS(instant = false): void {
    this.vsHidden = true;
    this.vsEl.classList.add('out');
    if (instant) this.vsEl.classList.add('gone');
    else {
      clearTimeout(this.vsT);
      this.vsT = window.setTimeout(() => this.vsEl.classList.add('gone'), 450);
    }
  }

  countdown(txt: string): void {
    const e = this.countEl;
    e.textContent = txt;
    e.className = 'bb-count' + (txt === 'FIGHT!' ? ' go' : /^ROUND/.test(txt) ? ' rnd' : '');
    void e.offsetWidth;
    e.classList.add('pop');
  }

  callout(text: string, kind: CalloutKind, mine: boolean): void {
    const now = performance.now();
    // a 'warn' that lands right after a 'crit' is the same moment told twice: the crit owns it
    if (kind === 'warn' && now - this.critAt < 400) return;
    if (kind === 'crit') this.critAt = now;
    // one callout at a time: the earlier ones leave before the new one pops
    for (const o of this.callEls) o.classList.remove('pop');
    const e = this.callEls[this.callI++ % this.callEls.length];
    e.innerHTML = `<span>${escapeHtml(text)}</span>`;
    e.className = `bb-call ${kind}${mine ? ' mine' : ''}`;
    void e.offsetWidth;
    e.classList.add('pop');
  }

  /** a special attack was used: a banner on the user's side of the screen (name, the device it comes from) */
  special(who: number, slot: string, name: string): void {
    if (this.ended) return;
    const i = who === 1 ? 1 : 0;
    const now = performance.now();
    if (now - this.spcLast[i] < 700) return;
    this.spcLast[i] = now;
    const f = this.fighters[i];
    const part = getPart(slot === 'legs' ? f.build.legs : f.build.fists);
    const info = specialOf(part);
    const m = MANUFACTURERS[part.maker];
    const e = this.spcEls[i];
    e.style.setProperty('--ac', hex(m.accent));
    e.innerHTML = `<span class="ic-b">${icon(info?.icon ?? 'special')}</span><span class="tx"><small>${escapeHtml(this.names[i])} <em>/</em> ${slot === 'legs' ? 'Leg' : 'Fist'} special</small><b>${escapeHtml(name || info?.name || 'Special')}</b></span>`;
    e.classList.remove('pop');
    void e.offsetWidth;
    e.classList.add('pop');
    this.spcT[i] = 1.9;
  }

  private onSpecialEvent(p: unknown): void {
    const e = p as { who?: unknown; fighter?: unknown; partSlot?: string; slot?: string; name?: string } | null;
    if (!e) return;
    const w = e.who ?? e.fighter;
    let idx = 0;
    if (typeof w === 'number') idx = w === 1 ? 1 : 0;
    else if (w === 'enemy' || w === 'opponent' || w === 'b') idx = 1 - this.playerIdx;
    else if (w === 'player' || w === 'a') idx = this.playerIdx;
    else if (typeof w === 'object' && w !== null && 'idx' in w) idx = (w as { idx: number }).idx === 1 ? 1 : 0;
    const pend = this.spcPending[idx];
    if (pend !== null) {
      clearTimeout(pend);
      this.spcPending[idx] = null;
    }
    this.special(idx, e.partSlot ?? e.slot ?? 'fists', e.name ?? '');
  }

  damageNumber(x: number, y: number, z: number, dmg: number, crit: boolean, onPlayer: boolean): void {
    // TV look: only crits and big hits get a floating number
    if (!this.numsOn || (!crit && dmg < BIG_HIT)) return;
    _v.set(x, y + 0.15, z).project(this.camera);
    if (_v.z > 1) return;
    const e = this.numEls[this.numI++ % this.numEls.length];
    e.textContent = String(Math.max(1, Math.round(dmg)));
    e.className = `bb-num${crit ? ' crit' : ''}${onPlayer ? ' me' : ''}`;
    e.style.left = `${((_v.x * 0.5 + 0.5) * this.w + (Math.random() - 0.5) * 24).toFixed(0)}px`;
    e.style.top = `${((-_v.y * 0.5 + 0.5) * this.h).toFixed(0)}px`;
    void e.offsetWidth;
    e.classList.add('pop');
  }

  combo(n: number, mine: boolean): void {
    if (this.ended) return;
    const e = this.comboEl;
    e.className = `bb-combo ${mine ? 'l' : 'r'}`;
    e.innerHTML = `<b>${n}</b><span>HIT COMBO</span>`;
    void e.offsetWidth;
    e.classList.add('pop');
    this.comboT = 1.7;
  }

  showResult(win: boolean, sub: string): void {
    for (const e of this.callEls) e.classList.remove('pop');
    this.comboEl.classList.remove('pop');
    // the winner's colours: the title card is lit in their maker colour and carries their name
    const wi = win ? this.playerIdx : 1 - this.playerIdx;
    const wf = this.fighters[wi];
    const m = MANUFACTURERS[wf.dominantMaker()];
    const decision = /DECISION/i.test(sub);
    const loser = this.names[1 - wi];
    // the card says who won and who lost in plain words: "<WINNER> WINS" over "<LOSER> COUNTED OUT"
    const how = /COUNTED/i.test(sub) ? 'counted out' : /HEAD/i.test(sub) ? 'lost its head' : /ARMS/i.test(sub) ? 'disarmed' : /LEGS/i.test(sub) ? 'legs taken out' : /REACTOR/i.test(sub) ? 'reactor overload' : /CORE/i.test(sub) ? 'core collapsed' : sub.toLowerCase();
    const second = decision
      ? '<span class="rs-how">on the judges’ cards</span>'
      : `<span class="rs-how">${escapeHtml(loser)} ${escapeHtml(how)}</span>`;
    this.resultEl.className = `bb-result ${win ? 'win' : 'lose'} in`;
    this.resultEl.style.setProperty('--wc', hex(m.accent));
    this.resultEl.innerHTML = `<div class="rs-l"><div class="rs-tag"><span>${win ? 'Victory' : 'Defeat'}</span></div><b class="rs-big"><span>${decision ? 'DECISION' : 'KNOCKOUT'}</span></b></div>
      <i class="rs-sep"></i>
      <div class="rs-r"><div class="rs-win"><span class="rs-nm">${escapeHtml(this.names[wi])}</span><span class="rs-wins">wins</span></div><span class="rs-mk">${m.name}</span>${second}</div>`;
    // the card owns the screen: clear every transient overlay (an unfinished "X DOWN" count included) and hide the fight chrome
    for (const e of this.refEls) e.classList.remove('pop', 'final');
    this.refT[0] = this.refT[1] = 0;
    this.countEl.classList.remove('pop');
    this.root.classList.add('resulting');
  }

  hideResultCard(): void {
    this.root.classList.remove('resulting');
    this.resultEl.classList.remove('in');
    this.resultEl.classList.add('out');
  }

  caption(text: string): void {
    this.capEl.textContent = text;
    this.capEl.className = 'bb-caption';
    void this.capEl.offsetWidth;
    this.capEl.classList.add('in');
    this.capT = 4.2;
  }

  /** the fight is decided: drop the special banners, the combo counter and any commentary caption so the KO is clean */
  private clearFightChrome(): void {
    for (let i = 0; i < 2; i++) {
      this.spcT[i] = 0;
      this.spcEls[i].classList.remove('pop');
      const pend = this.spcPending[i];
      if (pend !== null) {
        clearTimeout(pend);
        this.spcPending[i] = null;
      }
    }
    this.comboT = 0;
    this.comboEl.classList.remove('pop');
    this.capT = 0;
    this.hideCaption();
  }

  hideCaption(): void {
    this.capEl.classList.remove('in');
  }

  // ---- rounds, count, cards, replay bug, ticker -------------------------------------------------------------------

  setRound(n: number): void {
    this.roundEl.textContent = `R${n}`;
    this.timerEl.querySelectorAll('.bb-rp i').forEach((p, k) => {
      p.className = k + 1 < n ? 'done' : k + 1 === n ? 'cur' : '';
    });
  }

  setSkipping(on: boolean): void {
    this.root.classList.toggle('skipping', on);
  }

  /** the referee's count over a downed bot: big numerals on that bot's side of the screen, a row of ten ticks under them */
  count(idx: number, n: number, final: boolean): void {
    const e = this.refEls[idx];
    let ticks = '';
    for (let k = 1; k <= 10; k++) ticks += `<i${k <= n ? ' class=on' : ''}></i>`;
    e.innerHTML = `<small>${escapeHtml(this.names[idx])} down</small><b>${Math.min(10, n)}</b><span class="tk">${ticks}</span>`;
    // one shared slot under the clock: a stale count from the other side must not stack with this one
    this.refEls[1 - idx].classList.remove('pop');
    e.className = `bb-ref ${idx === 0 ? 'l' : 'r'}${final || n >= 8 ? ' final' : ''}`;
    void e.offsetWidth;
    e.classList.add('pop');
    this.refT[idx] = 0.7;
  }

  /** between-round stat card: strikes landed / thrown, damage, knockdowns for the round that just ended */
  showRoundCard(round: number, fighters: [Fighter, Fighter], names: [string, string], _next: number): void {
    const cur = fighters.map((f) => ({ thrown: f.thrown, landed: f.landed, blocked: f.blocked, evaded: f.evaded, dmg: Math.round(f.damageDealt), downs: f.opp.knockdowns }));
    const prev = this.snap.length ? this.snap : cur.map(() => ({ thrown: 0, landed: 0, blocked: 0, evaded: 0, dmg: 0, downs: 0 }));
    const d = (i: number, k: 'thrown' | 'landed' | 'blocked' | 'evaded' | 'dmg' | 'downs'): number => cur[i][k] - prev[i][k];
    // one comparison row: value, label, value, and a split bar under it that shows who led the round
    const row = (label: string, a: number, b: number, ta: string = String(a), tb: string = String(b), lowerWins = false): string => {
      const nil = a === b;
      const aw = !nil && (lowerWins ? a < b : a > b);
      const wa = Math.max(a, 0.001), wb = Math.max(b, 0.001);
      return `<div class="row${nil ? ' nil' : ''}"><b class="${aw ? 'w' : ''}">${ta}</b><span>${label}</span><b class="${!nil && !aw ? 'w' : ''}">${tb}</b><div class="sp"><i class="${aw ? 'w' : ''}" style="flex:${nil ? 1 : wa}"></i><i class="${!nil && !aw ? 'w' : ''}" style="flex:${nil ? 1 : wb}"></i></div></div>`;
    };
    const ca = hex(MANUFACTURERS[fighters[0].dominantMaker()].accent);
    const cb = hex(MANUFACTURERS[fighters[1].dominantMaker()].accent);
    const pct = (i: number): number => Math.round(fighters[i].hpPct() * 100);
    const lead = d(0, 'dmg') === d(1, 'dmg') ? -1 : d(0, 'dmg') > d(1, 'dmg') ? 0 : 1;
    this.rcEl.style.setProperty('--a', ca);
    this.rcEl.style.setProperty('--b', cb);
    this.rcEl.innerHTML = `<h4><small>Round summary</small>Round ${round}</h4>
      <div class="row head"><b><span class="nm">${escapeHtml(names[0])}</span>${lead === 0 ? '<em>Edge</em>' : ''}</b><span></span><b><span class="nm">${escapeHtml(names[1])}</span>${lead === 1 ? '<em>Edge</em>' : ''}</b></div>
      ${row('Landed', d(0, 'landed'), d(1, 'landed'), `${d(0, 'landed')}/${d(0, 'thrown')}`, `${d(1, 'landed')}/${d(1, 'thrown')}`)}
      ${row('Damage', d(0, 'dmg'), d(1, 'dmg'))}
      ${row('Defended', d(0, 'blocked') + d(0, 'evaded'), d(1, 'blocked') + d(1, 'evaded'))}
      ${row('Knockdowns', d(0, 'downs'), d(1, 'downs'))}
      ${row('Integrity', pct(0), pct(1), `${pct(0)}%`, `${pct(1)}%`)}`;
    this.snap = cur;
    this.rcEl.className = 'bb-rc in';
  }

  hideRoundCard(): void {
    if (this.rcEl.classList.contains('in')) {
      this.rcEl.classList.remove('in');
      this.rcEl.classList.add('out');
    }
  }

  setReplay(on: boolean, label = ''): void {
    this.replayEl.classList.toggle('on', on);
    this.root.classList.toggle('replaying', on);
    if (on) this.replayEl.innerHTML = this.replayHtml(label);
  }

  /** replay badge: two chevrons, REPLAY, the clip label, and slow-mo speed lines streaming behind */
  private replayHtml(label: string): string {
    return `<span class="rb-ln"><i></i><i></i><i></i></span><span class="rb-ic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5l9 7-9 7zM12 5l9 7-9 7z" fill="currentColor"/></svg></span><span class="rb-tx"><b>Replay</b>${label ? `<small>${escapeHtml(label)}</small>` : '<small>Slow motion</small>'}</span>`;
  }

  /** commentary ticker line */
  say(tag: string, text: string): void {
    const e = this.tickEl;
    e.innerHTML = `<b>${escapeHtml(tag)}</b><span>${escapeHtml(text)}</span>`;
    e.className = 'bb-ticker';
    void e.offsetWidth;
    e.classList.add('in');
  }

  // ---- per-frame -------------------------------------------------------------------------------------------

  update(dt: number, world: World, phase: string): void {
    // the VS lower-third never outlives the intro: a skipped intro (or any path that reaches the fight) drops it at once
    if (!this.vsHidden && phase !== 'intro' && phase !== 'countdown') this.hideVS(true);
    const nums = phase === 'intro' || phase === 'countdown' || phase === 'fight' || phase === 'break' || phase === 'roundEnd';
    if (nums !== this.numsOn) {
      this.numsOn = nums;
      this.root.classList.toggle('nonum', !nums);
      if (!nums) for (const e of this.numEls) e.classList.remove('pop');
    }
    const over = phase === 'ko' || phase === 'victory' || phase === 'stretcher' || phase === 'done';
    if (over !== this.ended) {
      this.ended = over;
      this.root.classList.toggle('ending', over);
      // the scorebug leaves the moment the KO is called
      this.koHide = over;
      if (over) {
        this.top.classList.add('hide');
        this.clearFightChrome();
      }
    }
    this.coach.setAvailable(phase === 'fight' || phase === 'break' || phase === 'roundEnd');
    this.coach.update(dt, world.matchTime);
    if (phase === 'intro') return;
    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      const s = this.sides[i];
      const hp = f.hpPct();
      if (Math.abs(hp - s.lastHp) > 0.001) {
        s.fill.style.transform = `scaleX(${hp.toFixed(4)})`;
        const tone = hp < 0.3 ? 2 : 0;
        if (tone !== s.tone) {
          s.tone = tone;
          s.bar.classList.toggle('low', tone === 2);
        }
        if (hp < s.lastHp) {
          s.hold = TRAIL_HOLD;
          // hit flash on the bar + a small shake of the plate; two alternating classes restart the CSS animation without a forced reflow
          const a = s.hitAlt ? 'hitA' : 'hitB';
          s.bar.classList.remove(s.hitAlt ? 'hitB' : 'hitA');
          s.bar.classList.add(a);
          s.root.classList.remove(s.hitAlt ? 'hitB' : 'hitA');
          s.root.classList.add(a);
          s.hitAlt = !s.hitAlt;
        }
        s.lastHp = hp;
      }
      // delayed trail: holds at full strength for 350 ms, then drains linearly over 450 ms
      if (s.trailV > hp) {
        if (s.hold > 0) {
          s.hold -= dt;
          if (s.hold <= 0) {
            s.dFrom = s.trailV;
            s.dT = 0;
          }
        } else {
          s.dT += dt;
          s.trailV = Math.max(hp, s.dFrom + (hp - s.dFrom) * Math.min(1, s.dT / TRAIL_DRAIN));
          if (s.dT >= TRAIL_DRAIN) s.trailV = hp;
        }
        s.trail.style.transform = `scaleX(${s.trailV.toFixed(4)})`;
      } else if (s.trailV < hp) {
        s.trailV = hp;
        s.trail.style.transform = `scaleX(${hp.toFixed(4)})`;
      }
      const en = f.energy / f.energyMax;
      if (Math.abs(en - s.lastEnergy) > 0.01) {
        s.energy.style.transform = `scaleX(${en.toFixed(3)})`;
        s.root.classList.toggle('lowen', en < 0.25);
        s.lastEnergy = en;
      }
      const ready = f.specialCd <= 0 && !f.detached.fistL && !f.detached.fistR;
      if (ready !== s.spReady) {
        s.spReady = ready;
        s.sub.classList.toggle('rdy', ready);
        s.sub.classList.remove('flash');
        if (ready && s.lastEnergy >= 0) {
          void s.sub.offsetWidth;
          s.sub.classList.add('flash');
        }
      }
      for (let ci = 0; ci < s.cells.length; ci++) {
        const c = s.cells[ci];
        const det = f.detached[c.k];
        const fr = det ? 1 : f.partFrac(c.k);
        if (c.last < 0 || Math.abs(fr - c.last) > 0.008) {
          // a big hit on a part (more than 15% of it in one go) or a part coming off wakes the part doll
          if (c.last >= 0 && ((det && !c.g.classList.contains('gone')) || (!det && fr - c.last > DOLL_HIT))) {
            s.fig.classList.add('seen', 'show');
            s.figT = DOLL_SHOW;
          }
          c.g.style.fill = det ? '' : dmgColor(fr);
          c.g.classList.toggle('gone', !!det);
          c.g.classList.toggle('flash', !det && fr >= 0.85);
          c.last = fr;
          if (c.x) c.x.style.display = det ? 'block' : 'none';
        }
      }
    }
    for (let i = 0; i < 2; i++) {
      const s = this.sides[i];
      if (s.figT > 0) {
        s.figT -= dt;
        if (s.figT <= 0) s.fig.classList.remove('show');
      }
    }
    const left = Math.max(0, TUNE.roundSeconds - world.time);
    const sec = Math.ceil(left);
    if (sec !== this.lastTimer) {
      this.lastTimer = sec;
      (this.timerEl.querySelector('b') as HTMLElement).textContent = String(sec);
      this.timerEl.classList.toggle('low', sec <= 10);
    }
    for (let i = 0; i < 2; i++) {
      if (this.refT[i] > 0) {
        this.refT[i] -= dt;
        if (this.refT[i] <= 0 && this.fighters[i].state !== 'down') this.refEls[i].classList.remove('pop');
      }
      if (this.spcT[i] > 0) {
        this.spcT[i] -= dt;
        if (this.spcT[i] <= 0) this.spcEls[i].classList.remove('pop');
      }
    }
    if (this.comboT > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.comboEl.classList.remove('pop');
    }
    if (this.capT > 0) {
      this.capT -= dt;
      if (this.capT <= 0) this.hideCaption();
    }
  }

  dispose(): void {
    this.ro?.disconnect();
    clearTimeout(this.vsT);
    for (const o of this.offs) o();
    for (const t of this.spcPending) if (t !== null) clearTimeout(t);
    this.coach.dispose();
    this.style.remove();
    this.top.remove();
    for (const e of [...this.lbEls, ...this.spcEls, ...this.callEls, ...this.numEls, ...this.refEls, this.comboEl, this.countEl, this.vsEl, this.resultEl, this.capEl, this.rcEl, this.replayEl, this.rplEl, this.tickEl, this.ffEl]) e.remove();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

export type { Fighter };
void STYLES;
export type { StyleId };
