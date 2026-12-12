import { PerspectiveCamera, Vector3 } from 'three';
import { MANUFACTURERS } from '../../bots/data/manufacturers';
import type { MakerId } from '../../bots/data/types';
import type { Fighter } from '../fighter';
import { STYLES, type StyleId } from '../styles';
import { TUNE } from '../tuning';
import type { PartKey } from '../types';
import type { CalloutKind, World } from '../world';
import { icon } from '../../ui/icons';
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

const SIL: Array<{ k: PartKey; svg: string }> = [
  { k: 'head', svg: '<rect x="15" y="2" width="10" height="10" rx="3"/>' },
  { k: 'chest', svg: '<rect x="10" y="14" width="20" height="16" rx="3"/>' },
  { k: 'core', svg: '<rect x="13" y="31" width="14" height="9" rx="2"/>' },
  { k: 'armR', svg: '<rect x="2" y="14" width="6" height="24" rx="3"/>' },
  { k: 'armL', svg: '<rect x="32" y="14" width="6" height="24" rx="3"/>' },
  { k: 'legR', svg: '<rect x="12" y="41" width="7" height="21" rx="3"/>' },
  { k: 'legL', svg: '<rect x="21" y="41" width="7" height="21" rx="3"/>' },
];

interface Side {
  root: HTMLElement;
  bar: HTMLElement;
  fill: HTMLElement;
  trail: HTMLElement;
  energy: HTMLElement;
  /** the number text node inside the % readout (updated without re-parsing html) */
  pct: Text;
  /** 0 healthy, 1 hurt, 2 critical (bar colour) */
  tone: number;
  /** body-silhouette cells (array, not Map: the per-frame loop must not allocate iterator entries) */
  cells: { k: PartKey; g: SVGGElement; x: SVGGElement | undefined; last: number }[];
  trailV: number;
  lastHp: number;
  lastEnergy: number;
  flash: number;
}

/**
 * Broadcast fight HUD in DOM/CSS (DESIGN 8.6): a scorebug with two fighter plates around the round clock (segmented HP bars with a
 * delayed damage trail, energy bar, per-part damage silhouette that goes green -> red and shows an X when a part is gone), a
 * lower-third commentary line, replay bug, between-round stat card, combo counter, floating damage numbers, callouts, countdown,
 * VS cards and the result banner. One root element, removed on dispose.
 */
export class FightHud {
  private readonly root: HTMLElement;
  private readonly camera: PerspectiveCamera;
  private readonly fighters: [Fighter, Fighter];
  private sides: Side[] = [];
  private top: HTMLElement;
  private timerEl: HTMLElement;
  private callEls: HTMLElement[] = [];
  private callI = 0;
  private numEls: HTMLElement[] = [];
  private numI = 0;
  private comboEl: HTMLElement;
  private comboT = 0;
  private countEl: HTMLElement;
  private vsEl: HTMLElement;
  private resultEl: HTMLElement;
  private capEl: HTMLElement;
  private capT = 0;
  private w = 844;
  private h = 390;
  private ro: ResizeObserver | null = null;
  private lastTimer = -1;
  private style: HTMLStyleElement;
  private roundEl!: HTMLElement;
  private pipEls: HTMLElement[] = [];
  private refEls: HTMLElement[] = [];
  private refT = [0, 0];
  private rcEl: HTMLElement;
  private replayEl: HTMLElement;
  private tickEl: HTMLElement;
  private ffEl: HTMLElement;
  private snap: Array<{ thrown: number; landed: number; blocked: number; evaded: number; dmg: number; downs: number }> = [];

  constructor(root: HTMLElement, fighters: [Fighter, Fighter], names: [string, string], _playerIdx: number, camera: PerspectiveCamera) {
    this.root = root;
    this.camera = camera;
    this.fighters = fighters;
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
    this.timerEl.innerHTML = '<i class="rd">Round 1</i><b>60</b><i class="pips"><s class="on"></s><s></s><s></s></i>';
    this.roundEl = this.timerEl.querySelector('.rd') as HTMLElement;
    this.pipEls = Array.from(this.timerEl.querySelectorAll<HTMLElement>('.pips s'));
    top.insertBefore(this.timerEl, top.children[1]);
    const mk = (cls: string, parent: HTMLElement = root): HTMLElement => {
      const e = document.createElement('div');
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    for (let i = 0; i < 4; i++) this.callEls.push(mk('bb-call'));
    for (let i = 0; i < 14; i++) this.numEls.push(mk('bb-num'));
    this.comboEl = mk('bb-combo');
    this.countEl = mk('bb-count');
    this.vsEl = mk('bb-vs');
    this.resultEl = mk('bb-result');
    this.capEl = mk('bb-caption');
    this.refEls = [mk('bb-ref l'), mk('bb-ref r')];
    this.rcEl = mk('bb-rc');
    this.replayEl = mk('bb-replay');
    this.replayEl.innerHTML = '<i></i>Replay';
    this.tickEl = mk('bb-ticker');
    this.ffEl = mk('bb-ff');
    this.ffEl.innerHTML = `<span>${icon('ff')}Fast forward</span>`;
    this.measure();
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.measure());
      this.ro.observe(root);
    }
  }

  private measure(): void {
    this.w = this.root.clientWidth || window.innerWidth;
    this.h = this.root.clientHeight || window.innerHeight;
  }

  private makePanel(i: number, name: string): HTMLElement {
    const f = this.fighters[i];
    const maker = f.dominantMaker();
    const accent = hex(MANUFACTURERS[maker].accent);
    const p = document.createElement('div');
    p.className = `bb-panel ${i === 0 ? 'l' : 'r'}`;
    p.style.setProperty('--ac', accent);
    let sil = '';
    for (const s of SIL) sil += `<g data-k="${s.k}">${s.svg}</g>`;
    let xs = '';
    for (const s of SIL) {
      if (s.k === 'chest' || s.k === 'core') continue;
      const m = /x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/.exec(s.svg)!;
      const [x, y, w, h] = [+m[1], +m[2], +m[3], +m[4]];
      xs += `<g data-x="${s.k}"><path d="M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}"/></g>`;
    }
    p.innerHTML = `
      <div class="bb-info">
        <div class="bb-who"><span class="bb-name">${escapeHtml(name)}</span><span class="bb-mk">${MANUFACTURERS[maker as MakerId].name}</span><b class="bb-pct">100<i>%</i></b></div>
        <div class="bb-bar"><div class="bb-trail"></div><div class="bb-fill"></div><div class="bb-seg"></div></div>
        <div class="bb-en"><div class="bb-enf"></div></div>
      </div>
      <svg class="bb-sil" viewBox="0 0 40 64" aria-hidden="true">${sil}<g class="bb-x">${xs}</g></svg>`;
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
      pct: (p.querySelector('.bb-pct') as HTMLElement).firstChild as Text,
      tone: 0,
      cells,
      trailV: 1,
      lastHp: 1,
      lastEnergy: -1,
      flash: 0,
    };
    return p;
  }

  setPhaseVisible(v: boolean): void {
    this.top.classList.toggle('hide', !v);
  }

  stopControls(): void {
    /* controls keep working until the fighters are locked by the world */
  }

  // ---- overlays ----------------------------------------------------------------------------------------

  showVS(names: [string, string], makers: [MakerId, MakerId], extra: { label?: string; styles?: [StyleId, StyleId] } = {}): void {
    const card = (i: number): string => {
      const m = MANUFACTURERS[makers[i]];
      const st = extra.styles ? STYLES[extra.styles[i]]?.name : '';
      return `<div class="bb-card ${i === 0 ? 'l' : 'r'}" style="--ac:${hex(m.accent)}"><small>${i === 0 ? 'Your bot' : 'Challenger'}</small><b>${escapeHtml(names[i])}</b><i>${m.name}${st ? `<em>/</em>${st}` : ''}</i></div>`;
    };
    this.vsEl.innerHTML = `${extra.label ? `<div class="bb-vs-lab">${escapeHtml(extra.label)}</div>` : ''}<div class="bb-vs-row">${card(0)}<div class="bb-vstxt">VS</div>${card(1)}</div>`;
    this.vsEl.classList.remove('out');
    this.vsEl.classList.add('in');
  }

  hideVS(): void {
    this.vsEl.classList.add('out');
  }

  countdown(txt: string): void {
    const e = this.countEl;
    e.textContent = txt;
    e.className = 'bb-count' + (txt === 'FIGHT!' ? ' go' : '');
    void e.offsetWidth;
    e.classList.add('pop');
  }

  callout(text: string, kind: CalloutKind, mine: boolean): void {
    const e = this.callEls[this.callI++ % this.callEls.length];
    e.textContent = text;
    e.className = `bb-call ${kind}${mine ? ' mine' : ''}`;
    void e.offsetWidth;
    e.classList.add('pop');
  }

  damageNumber(x: number, y: number, z: number, dmg: number, crit: boolean, onPlayer: boolean): void {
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
    this.resultEl.className = `bb-result ${win ? 'win' : 'lose'} in`;
    this.resultEl.innerHTML = `<b>${win ? 'VICTORY' : 'DEFEAT'}</b><i>${escapeHtml(sub)}</i>`;
  }

  hideResultCard(): void {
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

  hideCaption(): void {
    this.capEl.classList.remove('in');
  }

  // ---- rounds, count, cards, replay bug, ticker -------------------------------------------------------------------

  setRound(n: number): void {
    this.roundEl.textContent = `Round ${n}`;
    for (let i = 0; i < this.pipEls.length; i++) this.pipEls[i].classList.toggle('on', i < n);
  }

  setSkipping(on: boolean): void {
    this.root.classList.toggle('skipping', on);
  }

  /** the referee's count over a downed bot: big numerals on that bot's side of the screen */
  count(idx: number, n: number, final: boolean): void {
    const e = this.refEls[idx];
    e.innerHTML = `<b>${n}</b><span>${n >= 10 ? 'OUT' : 'COUNT'}</span>`;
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
      return `<div class="row${nil ? ' nil' : ''}"><b>${ta}</b><span>${label}</span><b>${tb}</b><div class="sp"><i class="${aw ? 'w' : ''}" style="flex:${nil ? 1 : wa}"></i><i class="${!nil && !aw ? 'w' : ''}" style="flex:${nil ? 1 : wb}"></i></div></div>`;
    };
    const ca = hex(MANUFACTURERS[fighters[0].dominantMaker()].accent);
    const cb = hex(MANUFACTURERS[fighters[1].dominantMaker()].accent);
    const pct = (i: number): number => Math.round(fighters[i].hpPct() * 100);
    this.rcEl.style.setProperty('--a', ca);
    this.rcEl.style.setProperty('--b', cb);
    this.rcEl.innerHTML = `<h4><small>Stats</small>Round ${round}<small>Complete</small></h4>
      <div class="row head"><b>${escapeHtml(names[0])}</b><span></span><b>${escapeHtml(names[1])}</b></div>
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
    if (on) this.replayEl.innerHTML = `<i></i>Replay${label ? `<small>${escapeHtml(label)}</small>` : ''}`;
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
    if (phase === 'intro') return;
    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i];
      const s = this.sides[i];
      const hp = f.hpPct();
      if (Math.abs(hp - s.lastHp) > 0.001) {
        s.fill.style.transform = `scaleX(${hp.toFixed(4)})`;
        s.pct.data = String(Math.ceil(hp * 100));
        const tone = hp <= 0.25 ? 2 : hp <= 0.5 ? 1 : 0;
        if (tone !== s.tone) {
          s.tone = tone;
          s.bar.classList.toggle('mid', tone === 1);
          s.bar.classList.toggle('low', tone === 2);
        }
        if (hp < s.lastHp) s.flash = 0.25;
        s.lastHp = hp;
      }
      // delayed trail: holds, then drains
      if (s.trailV > hp) {
        if (s.flash > 0) s.flash -= dt;
        else s.trailV = Math.max(hp, s.trailV - dt * 0.35);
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
      for (let ci = 0; ci < s.cells.length; ci++) {
        const c = s.cells[ci];
        const det = f.detached[c.k];
        const fr = det ? 1 : f.partFrac(c.k);
        if (c.last < 0 || Math.abs(fr - c.last) > 0.008) {
          c.g.style.fill = det ? '#2a2f38' : dmgColor(fr);
          c.g.classList.toggle('flash', !det && fr >= 0.85);
          c.last = fr;
          if (c.x) c.x.style.display = det ? 'block' : 'none';
        }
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
    this.style.remove();
    this.top.remove();
    for (const e of [...this.callEls, ...this.numEls, ...this.refEls, this.comboEl, this.countEl, this.vsEl, this.resultEl, this.capEl, this.rcEl, this.replayEl, this.tickEl, this.ffEl]) e.remove();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

export type { Fighter };
void STYLES;
export type { StyleId };
