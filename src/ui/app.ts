import { bus } from '../core/events';
import type { GameLoop } from '../core/loop';
import { haptics } from '../core/haptics';
import { audio } from '../audio/engine';
import { crowdBed, crowdTick, installSfx } from '../audio/sfx';
import { music, type TrackName } from '../audio/music';
import { CUP_BY_ID, CUPS, type Cup } from '../meta/cups';
import { QUICK_CUP_ID, quickCup, randomOpponent } from '../meta/quick';
import { Game, type Settlement } from '../meta/game';
import type { ResolutionPref } from '../meta/save';
import { pauseMatch, quitMatch, startMatch, type MatchResult } from '../combat/matchApi';
import { sfx } from '../combat/sfxEvents';
import { isStyleId } from '../combat/styles';
import { getPart } from '../bots/data/parts';
import { SLOTS } from '../bots/data/types';
import type { GameRenderer } from '../render/renderer';
import type { SceneRouter } from '../scenes/router';
import { dropLoader, h, hex, wait } from './dom';
import { confirmDialog, installPressFeedback, setToastHost } from './kit';
import { Stage } from './stage';
import { BASE_CSS } from './styles';
import { SCREEN_CSS } from './screens/css';
import { BaseScreen, type ScreenId, type Params } from './screen';
import { TitleScreen } from './screens/title';
import { HomeScreen } from './screens/home';
import { GarageUiScreen } from './screens/garage';
import { ShopScreen } from './screens/shop';
import { MapScreen } from './screens/worldmap';
import { CupScreen } from './screens/cup';
import { VsScreen } from './screens/vs';
import { ResultsScreen } from './screens/results';
import { SettingsScreen } from './screens/settings';
import { PauseOverlay } from './screens/pause';

export const SCREEN_IDS: ScreenId[] = ['boot', 'title', 'home', 'garage', 'shop', 'map', 'cup', 'vs', 'results', 'settings', 'pause'];

/** the app shell: screen router with choreographed transitions, 3D stage, flows, settings glue */
export class App {
  readonly host: HTMLElement;
  readonly layer: HTMLElement;
  readonly stage: Stage;
  current: BaseScreen | null = null;
  currentId: ScreenId | null = null;
  lastResult: { settlement: Settlement; match: MatchResult; cup: Cup; fight: number } | null = null;
  private wipeEl: HTMLElement;
  private busy = false;
  private fpsEl: HTMLElement;
  private fpsT = 0;
  private governorWanted = true;
  private pause: PauseOverlay | null = null;
  private inMatch = false;
  private history: Array<{ id: ScreenId; params: Params }> = [];
  /** the Quick Battle in progress (a synthetic one-fight cup around a random opponent) */
  quickBattle: Cup | null = null;
  /** the cup / fight the player is currently working through */
  session: { cupId: string; fight: number } = { cupId: CUPS[0].id, fight: 0 };

  constructor(readonly game: Game, readonly gl: GameRenderer, readonly loop: GameLoop, readonly router: SceneRouter, appHost: HTMLElement) {
    const style = document.createElement('style');
    style.textContent = BASE_CSS + SCREEN_CSS;
    document.head.appendChild(style);
    this.host = h('div', { id: 'ui' });
    this.layer = h('div', { class: 'layer', style: 'position:absolute;inset:0' });
    this.wipeEl = h('div', { class: 'wipe' }, h('i', { class: 'wp' }));
    const toasts = h('div', { class: 'toasts' });
    this.fpsEl = h('div', { class: 'fps hidden' });
    this.host.append(this.layer, toasts, this.wipeEl, this.fpsEl);
    appHost.parentElement!.appendChild(this.host);
    setToastHost(toasts);
    installPressFeedback(this.host);
    this.stage = new Stage(gl, router, loop, () => game.build);
    this.applySettings();
    game.save.onChange(() => this.applySettings());
    installSfx();
    // the crowd bed follows the fight scene
    bus.on('sceneChange', (e) => {
      if (e.to !== 'fight') crowdBed(false);
    });
    // unlock audio on the first touch
    const unlock = (): void => {
      audio.unlock();
      this.applySettings();
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    // android back button / escape
    window.addEventListener('keydown', (e) => {
      // Esc / P while the pause menu is open close it (and stop the fight scene's own handler from re-opening it)
      if (this.pause && (e.code === 'Escape' || e.code === 'KeyP')) {
        e.stopImmediatePropagation();
        e.preventDefault();
        this.closePause();
        return;
      }
      if (e.code === 'Escape') this.back();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        void game.save.flush();
        if (this.inMatch) this.openPause();
      }
    });
  }

  // ---- settings glue -----------------------------------------------------------------------------

  private lastTier = '';
  applySettings(): void {
    const s = this.game.d.settings;
    audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    haptics.enabled = s.haptics;
    this.fpsEl.classList.toggle('hidden', !s.showFps);
    this.applyResolution(s.resolution ?? 'auto');
    const want = s.quality === 'auto' ? this.gl.detection.tier : s.quality;
    if (this.lastTier !== want) {
      this.lastTier = want;
      if (this.gl.quality.tier !== want && !new URLSearchParams(location.search).get('quality')) this.gl.setTier(want);
    }
    document.documentElement.classList.toggle('fx', this.gl.quality.tier !== 'low');
  }

  private lastRes = '';
  /** Settings > Resolution (auto / performance / balanced / sharp) drives the renderer's resolution mode; `?res=` still wins for testing. */
  private applyResolution(pref: ResolutionPref): void {
    if (pref === this.lastRes) return;
    this.lastRes = pref;
    if (new URLSearchParams(location.search).get('res')) return;
    if (this.gl.resolutionMode !== pref) this.gl.setResolutionMode(pref);
  }

  // ---- frame hook (called from the main loop with the real frame time) ------------------------------

  tick(dt: number): void {
    this.current?.tick?.(dt);
    crowdTick(dt);
    this.fpsT += dt;
    if (this.fpsT > 0.4 && !this.fpsEl.classList.contains('hidden')) {
      this.fpsT = 0;
      this.fpsEl.textContent = `${this.gl.stats.fps.toFixed(0)} FPS  ${this.gl.stats.frameMs.toFixed(1)} ms  ${this.gl.quality.tier}`;
    }
    document.documentElement.classList.toggle('fx', this.gl.quality.tier !== 'low');
  }

  shouldRender(): boolean {
    return this.stage.shouldRender();
  }

  /** menu backdrop render rate: 1 = every frame, 2 = half rate, 0 = frozen */
  setBudget(n: number): void {
    this.stage.budget = n;
    if (n !== 1) {
      this.governorWanted = this.gl.governor.enabled || this.governorWanted;
      this.gl.governor.enabled = false;
    } else this.gl.governor.enabled = this.governorWanted && !new URLSearchParams(location.search).get('scale');
  }

  setMusic(t: TrackName): void {
    music.play(t);
  }

  // ---- screen router -----------------------------------------------------------------------------

  private async make(id: ScreenId): Promise<BaseScreen> {
    switch (id) {
      case 'title': return new TitleScreen(this);
      case 'home': return new HomeScreen(this);
      case 'garage': return new GarageUiScreen(this);
      case 'shop': return new ShopScreen(this);
      case 'map': return new MapScreen(this);
      case 'cup': return new CupScreen(this);
      case 'vs': return new VsScreen(this);
      case 'results': return new ResultsScreen(this);
      case 'settings': return new SettingsScreen(this);
      default: return new HomeScreen(this);
    }
  }

  /** go to a screen with the diagonal wipe. `replace` keeps the history stack unchanged. */
  async go(id: ScreenId, params: Params = {}, o: { wipe?: boolean; back?: boolean } = {}): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const next = await this.make(id);
      const from = this.current;
      const useWipe = o.wipe !== false && !!from;
      if (from) from.root.classList.add('out');
      if (useWipe) {
        sfx('sfx:ui', { kind: 'whoosh' });
        await this.wipe(true);
      } else if (from) await wait(160);
      from?.destroy();
      this.current = null;
      if (this.currentId && !o.back && id !== this.currentId) this.history.push({ id: this.currentId, params: this.currentParams });
      if (o.back) this.history.pop();
      this.currentId = id;
      this.currentParams = params;
      await next.setup(params);
      this.theme(next);
      this.layer.appendChild(next.root);
      this.current = next;
      await new Promise((r) => requestAnimationFrame(r));
      next.root.classList.add('in');
      next.onShow?.();
      if (useWipe) await this.wipe(false);
    } finally {
      this.busy = false;
    }
  }

  private currentParams: Params = {};

  /** accent colours of a screen (CSS custom properties on its root) */
  private theme(s: BaseScreen): void {
    const c = s.accent;
    const dark = ((((c >> 16) & 255) * 0.72) << 16) | ((((c >> 8) & 255) * 0.5) << 8) | ((c & 255) * 0.3);
    if (!s.root.style.getPropertyValue('--ac')) s.root.style.setProperty('--ac', hex(c));
    s.root.style.setProperty('--ac2', hex(s.accent2 ?? (dark & 0xffffff)));
  }

  /** navigate back in the history (android back button, back buttons) */
  back(): void {
    if (this.busy) return;
    if (this.pause) {
      this.closePause();
      return;
    }
    if (this.inMatch) return;
    const prev = this.history[this.history.length - 1];
    if (!prev || this.currentId === 'home' || this.currentId === 'title') return;
    void this.go(prev.id, prev.params, { back: true });
  }

  /** screen transition: a slanted dark slab with an amber leading edge sweeps across (transform only); `cover` sweeps it in, otherwise out the far side. */
  private async wipe(cover: boolean): Promise<void> {
    const el = this.wipeEl;
    const wp = el.firstElementChild as HTMLElement;
    const sk = ' skewX(-12deg)';
    if (cover) {
      el.classList.add('on');
      const sweep = wp.animate([{ transform: 'translateX(-112%)' + sk }, { transform: 'translateX(0%)' + sk }], { duration: 300, easing: 'cubic-bezier(.5,0,.15,1)', fill: 'forwards' });
      this.layer.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.015)', opacity: 0.7 }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
      await sweep.finished;
    } else {
      const sweep = wp.animate([{ transform: 'translateX(0%)' + sk }, { transform: 'translateX(112%)' + sk }], { duration: 340, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' });
      this.layer.animate([{ transform: 'scale(.99)', opacity: 0.8 }, { transform: 'scale(1)', opacity: 1 }], { duration: 340, easing: 'ease-out', fill: 'forwards' });
      await sweep.finished;
      el.classList.remove('on');
      wp.getAnimations().forEach((x) => x.cancel());
      this.layer.getAnimations().forEach((x) => x.cancel());
    }
  }

  // ---- flows -------------------------------------------------------------------------------------

  /** a fresh random Quick Battle (`keep` reuses the current opponent for a rematch) */
  prepareQuick(keep = false): Cup {
    if (!keep || !this.quickBattle) this.quickBattle = quickCup(randomOpponent(this.game.build));
    return this.quickBattle;
  }

  /** first cup that still has fights to play (or the last unlocked one) */
  recommendedCup(): Cup {
    for (const c of CUPS) {
      const p = this.game.cup(c.id);
      if (p.unlocked && !p.completed) return c;
    }
    return CUPS[CUPS.length - 1];
  }

  /** play one fight of a cup: wipe out, run the match, wipe in to the results */
  async runFight(cup: Cup, fightIndex: number): Promise<void> {
    if (this.busy || this.inMatch) return;
    dropLoader();
    this.busy = true;
    this.inMatch = true;
    const opp = cup.fights[fightIndex];
    this.session = { cupId: cup.id, fight: fightIndex };
    try {
      this.current?.root.classList.add('out');
      sfx('sfx:ui', { kind: 'start' });
      await this.wipe(true);
      this.current?.destroy();
      this.current = null;
      this.currentId = null;
      this.stage.suspended = true;
      this.setBudget(1);
      this.setMusic('fight');
      let ready!: () => void;
      const readyP = new Promise<void>((r) => (ready = r));
      const matchP = startMatch(
        { gl: this.gl, loop: this.loop, container: this.host.parentElement!.querySelector('#app') as HTMLElement, router: this.router, onPause: () => this.openPause(), onReady: ready },
        {
          player: { ...this.game.build },
          enemy: { ...opp.build },
          playerName: this.game.d.playerName,
          enemyName: opp.name,
          difficulty: opp.difficulty,
          theme: cup.theme,
          playerStyle: isStyleId(this.game.d.playerStyle) ? this.game.d.playerStyle : 'balanced',
          enemyStyle: opp.styleId,
          skipVsCards: false,
          label: cup.id === QUICK_CUP_ID ? 'Quick battle' : `${cup.name} · Fight ${fightIndex + 1} of ${cup.fights.length}`,
        },
      );
      await readyP;
      await new Promise((r) => requestAnimationFrame(r));
      await this.wipe(false);
      this.busy = false;
      const result = await matchP;
      this.busy = true;
      this.closePause();
      this.setMusic('menu');
      await this.wipe(true);
      this.stage.suspended = false;
      const settlement = this.game.settle(cup, fightIndex, result);
      this.lastResult = { settlement, match: result, cup, fight: fightIndex };
      this.inMatch = false;
      this.busy = false;
      // the garage / globe stage the match replaced is restored by startMatch; make sure it is showing the garage
      await this.stage.use('garage');
      this.stage.garage!.reset();
      this.stage.garage!.setBuild({ ...this.game.build });
      if (result.quit) {
        if (cup.id === QUICK_CUP_ID) await this.goNoWipeIn('home', {});
        else await this.goNoWipeIn('cup', { cupId: cup.id });
      } else await this.goNoWipeIn('results', {});
    } catch (e) {
      console.error('fight failed', e);
      this.inMatch = false;
      this.busy = false;
      this.stage.suspended = false;
      await this.wipe(false).catch(() => undefined);
      void this.go('home');
    }
  }

  /** go to a screen when the wipe is already covering the screen (then reveal) */
  private async goNoWipeIn(id: ScreenId, params: Params): Promise<void> {
    this.busy = true;
    try {
      const next = await this.make(id);
      this.current?.destroy();
      this.history.length = 0;
      this.history.push({ id: 'home', params: {} });
      this.currentId = id;
      this.currentParams = params;
      await next.setup(params);
      this.theme(next);
      this.layer.appendChild(next.root);
      this.current = next;
      await new Promise((r) => requestAnimationFrame(r));
      next.root.classList.add('in');
      next.onShow?.();
      await this.wipe(false);
    } finally {
      this.busy = false;
    }
  }

  // ---- pause -------------------------------------------------------------------------------------

  openPause(): void {
    if (this.pause || !this.inMatch) return;
    pauseMatch(true);
    sfx('sfx:ui', { kind: 'whoosh' });
    this.pause = new PauseOverlay(this, {
      resume: () => this.closePause(),
      quit: async () => {
        const ok = await confirmDialog(this.host, 'LEAVE FIGHT?', this.session.cupId === QUICK_CUP_ID ? 'You will go back home. No rewards.' : 'You will go back to the cup screen. No penalty, no rewards.', 'LEAVE', 'STAY', true);
        if (!ok) return;
        this.closePause(false);
        quitMatch();
      },
    });
    this.host.appendChild(this.pause.root);
    requestAnimationFrame(() => this.pause?.root.classList.add('in'));
  }

  closePause(resume = true): void {
    if (!this.pause) return;
    this.pause.root.remove();
    this.pause = null;
    if (resume) pauseMatch(false);
  }

  // ---- dev / test --------------------------------------------------------------------------------

  /** `__bb.goto(screen)`: jump to any screen with sensible sample params */
  async gotoDev(name: string, params: Params = {}): Promise<void> {
    const id = name as ScreenId;
    for (let i = 0; i < 100 && this.busy; i++) await wait(50);
    if (id === 'boot') {
      const el = document.getElementById('loading');
      if (el) el.classList.remove('done');
      await wait(900);
      el?.classList.add('done');
      return;
    }
    if (id === 'pause') {
      if (!this.inMatch) {
        this.pause = new PauseOverlay(this, { resume: () => this.closePause(), quit: () => this.closePause() });
        this.host.appendChild(this.pause.root);
        requestAnimationFrame(() => this.pause?.root.classList.add('in'));
      } else this.openPause();
      return;
    }
    this.closePause();
    const cupId = (params.cupId as string) ?? this.session.cupId ?? CUPS[0].id;
    const p: Params = { ...params };
    if (id === 'cup' || id === 'vs') p.cupId = cupId;
    if (id === 'vs') p.fight = (params.fight as number) ?? 0;
    if (id === 'results' && !this.lastResult) {
      const cup = CUP_BY_ID[cupId] ?? CUPS[0];
      const sample: MatchResult = { winner: 'player', method: 'KO_HEAD', time: 34.2, detachedByPlayer: 1, damageDealt: 1400, damageTaken: 180,
        stats: { player: { thrown: 37, landed: 24, blocked: 4, evaded: 6, parried: 1, specialUses: 3, specialHits: 2, knockdowns: 0, maxCombo: 5 }, enemy: { thrown: 21, landed: 7, blocked: 5, evaded: 3, parried: 0, specialUses: 1, specialHits: 0, knockdowns: 2, maxCombo: 2 } } };
      // sample settlement without touching the save
      this.lastResult = { settlement: sampleSettlement(cup), match: sample, cup, fight: 0 };
      p.sample = true;
    }
    if (this.currentId === null && !this.current) await this.goNoWipeFirst(id, p);
    else await this.go(id, p);
  }

  /** the very first screen has nothing to wipe away */
  async goNoWipeFirst(id: ScreenId, params: Params): Promise<void> {
    await this.go(id, params, { wipe: false });
    this.history.length = 0;
  }
}

function sampleSettlement(cup: Cup): Settlement {
  const part = getPart(cup.prize);
  void SLOTS;
  return {
    won: true, quit: false, cupId: cup.id, fightIndex: 0,
    lines: [{ label: 'VICTORY', amount: cup.base }, { label: 'KNOCKOUT BONUS', amount: Math.round(cup.base * 0.15) }, { label: 'PARTS TORN OFF x1', amount: Math.round(cup.base * 0.12) }, { label: 'QUICK FINISH', amount: Math.round(cup.base * 0.1) }],
    total: Math.round(cup.base * 1.37), parts: [part], prizePart: null, cupCompleted: false, unlockedCup: null, stars: 0, nextFight: 1, detaches: 1,
  };
}
