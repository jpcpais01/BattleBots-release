import { PerspectiveCamera, Vector3, type Group, type Object3D, type Scene } from 'three';
import { clamp, lerp, smoothstep, hyp3 } from '../anim/curves';
import { MOVES } from '../anim/library';
import type { BotBuild } from '../bots/data/types';
import { Brain } from '../combat/brain';
import { icon } from '../ui/icons';
import { Commentator } from '../combat/commentary';
import { ReplaySystem, type ReplayClip, type ReplayDetach } from '../combat/replay';
import { FightDirector, type DirectorEvent } from '../combat/director';
import type { StyleId } from '../combat/styles';
import { SPECIALS, type SpecialId } from '../bots/data/specials';
import type { SpecialEvent } from '../combat/specials';
import { SpecialFx } from '../fx/specialFx';
import { bus } from '../core/events';
import { Fighter } from '../combat/fighter';
import type { FighterStats, MatchOptions, MatchResult } from '../combat/match';
import { muteSfx, sfx } from '../combat/sfxEvents';
import { TUNE, DIFFICULTY } from '../combat/tuning';
import type { HitEvent, LossMethod, PartKey } from '../combat/types';
import { slotOf } from '../combat/types';
import { World } from '../combat/world';
import { FightHud } from '../combat/hud/hud';
import { haptics } from '../core/haptics';
import { Rng } from '../core/rng';
import type { GameLoop } from '../core/loop';
import { DebrisField } from '../fx/debris';
import { CableFx } from '../fx/cables';
import { Particles } from '../fx/particles';
import { MotionTrails } from '../fx/trail';
import type { BcFighter } from '../render/broadcast';
import { FightCamera } from '../render/fightCamera';
import type { GameRenderer } from '../render/renderer';
import { MANUFACTURERS } from '../bots/data/manufacturers';
import { ArenaScene } from './arena';
import type { ScreenInfo } from './arena/signage';
import { StretcherStage } from './stretcher';
import type { GameScene, SceneContext } from './types';
import { VictoryStage } from './victory';

const _koV = new Vector3();
const fighterStats = (f: Fighter): FighterStats => ({ thrown: f.thrown, landed: f.landed, blocked: f.blocked, evaded: f.evaded, parried: f.parried, specialUses: f.specialUses, specialHits: f.specialHits, knockdowns: f.knockdowns, maxCombo: f.maxCombo });

export type Phase = 'intro' | 'countdown' | 'fight' | 'roundEnd' | 'break' | 'ko' | 'victory' | 'stretcher' | 'done';

export interface FightInit {
  match?: MatchOptions;
  container?: HTMLElement;
  loop?: GameLoop;
  onFinish?: (r: MatchResult) => void;
  onPause?: () => void;
}

/** sound ids per special (audio/sfx.ts special()) and how hard each lands (camera / slow-mo / replay weight) */
const SFX_OF: Record<SpecialId, string> = { piston: 'piston', jet: 'jet', saw: 'buzzsaw', tesla: 'tesla', bash: 'parry', wreck: 'haymaker', quake: 'quake', knee: 'knee', blade: 'blade', sweep: 'sweep', ram: 'ram', flame: 'flame' };
const SP_BIG: Partial<Record<SpecialId, number>> = { piston: 1.3, jet: 1.0, tesla: 1.0, bash: 1.0, wreck: 1.4, knee: 1.2, blade: 0.7, sweep: 0.6, ram: 0.6, flame: 0.6, saw: 0.3 };

const START_X = 1.55;
const CORNER_X = 3.55;
const CORNER_Z = -1.35;
const _v = new Vector3();
const _w = new Vector3();

/**
 * The fight scene: composes the arena, two fighters, the combat world, AI, controls, HUD, camera, particles and the
 * victory / stretcher stages, and runs the match flow of DESIGN 7.6 (intro, 3-2-1-FIGHT, fight, KO slow-mo, victory,
 * stretcher, result). It is a normal GameScene so the router (or startMatch) can drive it.
 */
export class FightScene implements GameScene {
  readonly id = 'fight';
  readonly arena: ArenaScene;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly grade;
  readonly tone: 'agx' | 'aces';
  readonly world: World;
  readonly fighters: [Fighter, Fighter];
  readonly director: FightDirector;
  readonly replay: ReplaySystem;
  readonly comm: Commentator;
  /** visuals of the part specials */
  readonly spfx: SpecialFx;
  readonly styles: [StyleId, StyleId];
  readonly particles: Particles;
  readonly trails: MotionTrails;
  readonly cam: FightCamera;
  readonly hud: FightHud;
  readonly victory: VictoryStage;
  readonly stretcher: StretcherStage;
  readonly debris: DebrisField;
  readonly names: [string, string];
  phase: Phase = 'intro';
  phaseT = 0;
  simT = 0;
  loop: GameLoop | null;
  userTimeScale = 1;
  onFinish: ((r: MatchResult) => void) | null;
  result: MatchResult | null = null;
  difficulty: number;
  /** current round (1-based) */
  round = 1;
  /** fast-forwarding to the end of the match (spectator Skip): effects are muted */
  skipping = false;
  seed: number;
  readonly root: HTMLElement;
  private ownsRoot: boolean;
  private rng: Rng;
  private fxRng: Rng;
  private gl: GameRenderer;
  private slowT = 0;
  private slowScale = 1;
  private koTarget = 1;
  private jitterT = 0;
  private jitterAmp = 0;
  private jitterIdx = 1;
  /** NDC y of the lower edge of the scorebug and the upper edge of the bottom controls: the broadcast camera frames the bots between them */
  private readonly safeBand = { top: 0.7, bot: -0.76 };
  private safeT = 0;
  private countN = 4;
  private excite = 0;
  private stumps: Array<{ f: Fighter; part: PartKey; t: number; par: Object3D | null; lp: Vector3 | null }> = [];
  private cables = new CableFx();
  private cableV = new Vector3();
  private lostParts: Array<{ f: Fighter; part: PartKey; holder: Group }> = [];
  private detachedByPlayer = 0;
  private finished = false;
  private reactorFlicker = 0;
  private playerIdx = 0;
  private disposed = false;

  constructor(ctx: SceneContext, init: FightInit = {}) {
    const mo = init.match;
    const o = { ...ctx.opts };
    if (mo) {
      o.a = JSON.stringify(mo.player);
      o.b = JSON.stringify(mo.enemy);
      o.theme = mo.theme;
    }
    this.seed = mo?.seed ?? Number(o.seed ?? 1);
    this.difficulty = clamp(Math.round(mo?.difficulty ?? Number(o.difficulty ?? 3)), 1, 5);
    this.names = [mo?.playerName ?? 'PLAYER', mo?.enemyName ?? 'CHALLENGER'];
    this.gl = ctx.gl;
    this.loop = init.loop ?? ctx.loop ?? null;
    this.onFinish = init.onFinish ?? null;
    this.arena = new ArenaScene({ ...ctx, opts: o });
    this.scene = this.arena.scene;
    this.camera = this.arena.camera;
    this.grade = this.arena.grade;
    this.tone = this.arena.tone;
    this.rng = new Rng(this.seed * 7919 + 13);
    this.fxRng = this.rng.fork('fx');
    this.debris = this.arena.debris;
    this.debris.apothem = TUNE.ringApothem;
    this.debris.onImpact = (x, y, z, s) => this.onDebrisImpact(x, y, z, s);

    // ---- fighters ----------------------------------------------------------------------------
    const [ba, bb] = this.arena.bots;
    const fa = new Fighter(0, ba, this.arena.builds[0], this.names[0], 'R', this.rng.fork('a'));
    const fb = new Fighter(1, bb, this.arena.builds[1], this.names[1], 'L', this.rng.fork('b'));
    this.fighters = [fa, fb];
    this.world = new World(fa, fb, this.rng.fork('w'));
    this.world.parent = this.scene;
    fa.reset(-START_X * 2.3, 0, Math.PI / 2);
    fb.reset(START_X * 2.3, 0, -Math.PI / 2);
    for (const f of this.fighters) {
      f.locked = true;
      f.fightLive = false;
      f.walkTo = null;
    }
    fb.dmgMul = DIFFICULTY.dmgMul[this.difficulty - 1];
    this.world.tierDmg = DIFFICULTY.tierDmg[this.difficulty - 1];
    // the player's bot fights as well as its Head lets it (reaction stat), the opponent at the cup's difficulty
    const react = fa.stats.reaction;
    const skillA = clamp(this.difficulty + (react < 185 ? 1 : react > 250 ? -1 : 0), 1, 5);
    this.replay = new ReplaySystem(this.fighters);
    // no chosen styles any more: temperaments come from the builds and adapt live (combat/temperament.ts); `MatchOptions.*Style` is ignored
    this.director = new FightDirector(this.world, fa, fb, null, [skillA, this.difficulty], this.rng.fork('dir'));
    this.styles = this.director.archetypes;
    this.world.sink = {
      hit: (e, a, d) => this.onHit(e, a, d),
      detach: (d, p, h, vx, vy, vz, force) => this.onDetach(d, p, h, vx, vy, vz, force),
      fall: (f, force) => this.onFall(f, force),
      ko: (l, w, m) => this.onKO(l, w, m),
      reactor: (f) => this.onReactor(f),
      beep: (f, rate) => sfx('sfx:beep', { rate, fighter: f.idx }),
      explosion: (f, x, y, z) => this.onExplosion(f, x, y, z),
      cue: (f, c) => this.onCue(f, c),
      evade: (f, a) => this.onEvade(f, a),
      wall: (f, s, x, z) => this.onWall(f, s, x, z),
      callout: (t, k, f) => {
        if (!this.skipping) this.hud.callout(t, k, f.idx === this.playerIdx);
      },
      count: (f, n) => this.onCount(f, n),
      roundEnd: (r) => this.beginRoundEnd(r),
      clinch: (a, d) => this.onClinch(a, d),
      grapple: (id, a) => this.director.onGrapple(id, a),
      clinchBreak: (s, v) => this.onClinchBreak(s, v),
      step: (f, foot, heavy) => this.onStep(f, foot, heavy),
      parry: (d) => {
        sfx('sfx:block', { fighter: d.idx, force: 1, parry: true });
        this.particles.arcs(d.anim.look.x, 1.3, d.z, 6, 2);
      },
      zap: (d) => this.particles.arcs(d.x, 1.3, d.z, 10, 3.5),
    };

    // ---- presentation -------------------------------------------------------------------------
    this.scene.add(this.cables.mesh);
    this.particles = new Particles(this.gl.quality.particles + (this.arena.theme.id === 'neon' ? 100 : 0), 0.02);
    this.scene.add(this.particles.mesh);
    this.trails = new MotionTrails(8);
    this.scene.add(this.trails.mesh);
    this.cam = new FightCamera(this.camera, this.rng.fork('cam'));
    this.comm = new Commentator(this.names, (t, x) => { if (!this.skipping) this.hud.say(t, x); }, (() => { const r = this.rng.fork('comm'); return () => r.next(); })());
    this.spfx = new SpecialFx(this.scene, this.particles, this.director.specials, this.fighters);
    this.director.specials.onEvent = (e) => this.onSpecial(e);
    this.director.coach.onLine = (pool, side) => this.comm.say(pool, side);
    this.director.onEvent = (e) => this.onDirEvent(e);
    const host = init.container ?? ctx.canvas.parentElement ?? document.body;
    this.ownsRoot = true;
    this.root = document.createElement('div');
    this.root.className = 'bb-fight';
    this.root.dataset.bb = 'fight-root';
    host.appendChild(this.root);
    this.hud = new FightHud(this.root, this.fighters, this.names, this.playerIdx, this.camera);
    this.victory = new VictoryStage(this);
    this.stretcher = new StretcherStage(this);
    this.cam.a.set(fa.x, 0, fa.z);
    this.cam.b.set(fb.x, 0, fb.z);
    this.cam.setMode('intro', true);
    this.cam.aspect = ctx.gl.size.width / Math.max(1, ctx.gl.size.height);
    this.cam.snap();
    this.hud.setPhaseVisible(false);
    if (!mo?.skipVsCards) this.hud.showVS(this.names, this.fighters.map((f) => f.dominantMaker()) as [never, never], { label: mo?.label, styles: this.styles });
    this.buildSpectator(init.onPause);
    this.syncOverlays();
    sfx('sfx:crowd', { kind: 'chant', intensity: 0.6 });
    this.arena.fitCamera();
  }

  // ---- spectator controls (1x / 2x, Skip, Pause) -------------------------------------------------------------

  paused = false;
  private specEl: HTMLElement | null = null;
  private speedBtn: HTMLElement | null = null;
  private onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Escape' || e.code === 'KeyP') this.requestPause?.();
    else if (e.code === 'KeyS') this.skipToResult();
    else if (e.code === 'KeyF') this.cycleSpeed();
  };
  private requestPause: (() => void) | undefined;

  private buildSpectator(cb?: () => void): void {
    this.requestPause = cb;
    const box = document.createElement('div');
    box.className = 'bb-spec';
    const mk = (cls: string, label: string, aria: string, fn: () => void): HTMLElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `bb-sb ${cls}`;
      b.setAttribute('aria-label', aria);
      b.innerHTML = label;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', () => fn());
      box.appendChild(b);
      return b;
    };
    this.speedBtn = mk('speed', `<span class="sp-t">1x</span>${icon('ff')}`, 'Playback speed', () => this.cycleSpeed());
    mk('skip', `<span>Skip</span>${icon('skip')}`, 'Skip to the result', () => this.skipToResult());
    if (cb) mk('pause', icon('pause'), 'Pause', () => {
      if (!this.paused && this.phase !== 'done') cb();
    });
    this.root.appendChild(box);
    this.specEl = box;
    window.addEventListener('keydown', this.onKey);
  }

  /** 1x <-> 2x */
  cycleSpeed(): void {
    this.speed = this.speed === 1 ? 2 : 1;
    const sp = this.speedBtn?.querySelector('.sp-t');
    if (sp) sp.textContent = `${this.speed}x`;
    this.specEl?.classList.toggle('fast', this.speed > 1);
    if (!this.paused) this.setUserTimeScale(this.speed);
  }
  speed = 1;

  /** stop / resume sim time (the pause menu is drawn by the UI layer) */
  setPaused(on: boolean): void {
    if (this.paused === on) return;
    this.paused = on;
    this.setUserTimeScale(on ? 0 : this.speed);
    if (this.specEl) this.specEl.style.visibility = on ? 'hidden' : '';
  }

  /** leave the match early (pause menu > quit); the result is flagged `quit` */
  abort(): void {
    if (this.finished) return;
    this.finished = true;
    this.setPaused(false);
    this.setPhase('done');
    const p = this.fighters[this.playerIdx];
    const e = this.fighters[1 - this.playerIdx];
    this.result = { winner: 'enemy', method: 'DECISION', time: +this.world.matchTime.toFixed(2), detachedByPlayer: this.detachedByPlayer, damageDealt: Math.round(p.damageDealt), damageTaken: Math.round(e.damageDealt), quit: true };
    this.onFinish?.(this.result);
  }

  /** fast-forward the simulation to the end of the fight (effects muted), then the normal KO / victory / stretcher flow plays */
  skipToResult(): void {
    if (this.world.over || this.skipping) return;
    if (this.phase === 'intro' || this.phase === 'countdown') this.skipIntro();
    if (this.phase !== 'fight' && this.phase !== 'roundEnd' && this.phase !== 'break') return;
    this.skipping = true;
    this.skipFrameStart = performance.now();
    this.hud.setSkipping(true);
    muteSfx(true);
    this.particles.clear();
    this.slowT = 0;
  }
  private skipFrameStart = 0;
  private skipFrameNo = -1;
  private lastRenderSim = 0;
  private endSkip(): void {
    if (!this.skipping) return;
    this.skipping = false;
    this.hud.setSkipping(false);
    muteSfx(false);
    this.particles.clear();
  }

  // ---- GameScene -------------------------------------------------------------------------------------

  setUserTimeScale(x: number): void {
    this.userTimeScale = x;
    if (this.loop) this.loop.timeScale = x;
  }

  update(dt: number): void {
    if (this.disposed) return;
    if (this.skipping) {
      // spectator Skip: run sim steps back to back until the budget of this frame is used or the fight is over
      // the budget window opens at the first update of each loop frame (it used to open at render time, so any frame longer than 11 ms left no budget and Skip never advanced)
      const fr = this.loop?.frame ?? 0;
      const nowMs = performance.now();
      if (fr !== this.skipFrameNo || nowMs - this.skipFrameStart > 100) {
        this.skipFrameNo = fr;
        this.skipFrameStart = nowMs;
      }
      let n = 0;
      while (this.skipping && n < 900 && performance.now() - this.skipFrameStart < 11) {
        this.simStep(dt);
        n++;
      }
      return;
    }
    this.simStep(dt);
  }

  /** brains of both fighters (tools / tests can pause them: `scene.ai[1].paused = true`) */
  get ai(): [Brain, Brain] {
    return this.director.brains;
  }

  /** the last render wrote an interpolated pose into the scene graph (see simStep) */
  private graphDirty = false;

  private simStep(dt: number): void {
    // an instant replay owns the screen: the sim waits
    if (this.replay.playing) {
      this.replayDebt += dt;
      return;
    }
    // a render leaves the scene graph in an interpolated (or replay / jitter) pose: the sim reads the graph (aim points, hit tests), so it goes back
    // to the sim-step pose before the first step after a render. Without this, how often (and at which alpha) the frames were drawn changed the
    // outcome of a seed
    if (this.graphDirty) {
      this.fighters[0].anim.applySim();
      this.fighters[1].anim.applySim();
      this.graphDirty = false;
    }
    this.simT += dt;
    this.phaseT += dt;
    this.comm.update(dt);
    this.stepPhase(dt);
    this.director.update(dt);
    this.world.update(dt);
    this.debris.update(dt);
    if (this.phase === 'fight' || this.phase === 'ko' || this.phase === 'roundEnd') this.replay.record();
    if (this.phase === 'fight') this.liveReplay();
    if (this.phase === 'victory') this.victory.update(dt);
    if (this.phase === 'stretcher') this.stretcher.update(dt);
    this.excite = Math.max(0, this.excite - dt * 0.35);
  }

  // ---- instant replays ---------------------------------------------------------------------------------------------

  private replayMode: '' | 'live' | 'break' | 'ko' = '';
  private replayDebt = 0;
  private lastReplayEnd = -99;
  private koReplayDone = false;
  private skippedKo = false;
  private replayLimit = 0;

  private lastBusyT = 0;

  /**
   * a big moment is in the can: show it again in slow motion, from a dramatic angle, then back to the live fight. Replays are sequenced
   * around the action: never while a bot is on the floor, the referee is counting, a bot is stunned / staggering / locked in a clinch or a reactor
   * is about to blow (the clip waits), and only once the ring has been calm for a second; a clip that waited more than 14 s is dropped.
   */
  private liveReplay(): void {
    const [a, b] = this.fighters;
    const busy = (f: Fighter): boolean => f.state === 'down' || f.state === 'ko' || f.state === 'zapped' || f.state === 'stagger' || f.state === 'stun' || f.state === 'clinch' || f.lyingAmt() > 0.02 || f.reactorT >= 0;
    if (busy(a) || busy(b) || a.attacking || b.attacking) {
      if (busy(a) || busy(b)) this.lastBusyT = this.simT;
      return;
    }
    if (this.skipping || this.world.over || this.simT - this.lastReplayEnd < 9 || this.replayLimit >= 5) return;
    if (this.simT - this.lastBusyT < 1.0) return;
    const c = this.replay.take(70);
    if (!c || c.round !== this.world.round) return;
    if (this.replay.frames - c.madeAt > 14 * 60) {
      this.replay.drop(c);
      return;
    }
    this.replayLimit++;
    this.beginReplay(c, 'live');
  }

  private beginReplay(c: ReplayClip, mode: 'live' | 'break' | 'ko'): void {
    this.replayMode = mode;
    this.replay.start(c);
    // the KO replay is shot by the broadcast replay cameras too (a dramatic angle on the finishing blow), not by the wide KO frame
    if (mode === 'ko') this.cam.setMode('fight', true);
    const style = this.fxRng.int(0, 5);
    this.cam.bc.startReplay(c.fx, c.fy, c.fz, c.dx, c.dz, style, this.replay.duration(c));
    this.hud.setReplay(true, c.label);
    this.hud.hideRoundCard();
    sfx('sfx:ui', { kind: 'whoosh' });
    this.cam.addTrauma(0.1);
  }

  private endReplay(): void {
    if (!this.replay.playing) return;
    this.replay.stop();
    this.cam.bc.stopReplay();
    this.hud.setReplay(false);
    this.lastReplayEnd = this.simT;
    sfx('sfx:ui', { kind: 'whoosh' });
    this.particles.clear();
    const m = this.replayMode;
    this.replayMode = '';
    if (m === 'break') this.hud.showRoundCard(this.round, this.fighters, this.names, this.world.round);
    if (m === 'ko') this.beginVictory();
  }

  private replayEvent(kind: ReplayClip['kind'], score: number, x: number, y: number, z: number, dx: number, dz: number, label: string, detach?: ReplayDetach): void {
    if (this.skipping) return;
    this.replay.event(kind, score, this.world.round, x, y, z, dx, dz, label, detach);
  }

  render(alpha: number, frameDt: number): void {
    if (this.disposed) return;
    this.arena.fitCamera();
    this.cam.aspect = this.camera.aspect;
    this.graphDirty = true;
    let rdt = frameDt;
    if (this.replay.playing) {
      // tools step the sim in bursts between two renders: the replay clock follows the steps that were skipped
      rdt = Math.max(frameDt, this.replayDebt);
      this.replayDebt = 0;
      if (!this.paused && this.replay.render(rdt)) this.endReplay();
    } else for (let fi = 0; fi < 2; fi++) this.fighters[fi].anim.applyRender(alpha);
    // victim jitter while the sim is frozen on an impact
    if (this.jitterT > 0) {
      this.jitterT -= frameDt;
      const v = this.fighters[this.jitterIdx];
      const k = this.jitterAmp * clamp(this.jitterT * 10, 0, 1);
      v.bot.root.position.x += (this.fxRng.next() - 0.5) * 2 * k;
      v.bot.root.position.z += (this.fxRng.next() - 0.5) * 2 * k;
    }
    this.arena.tickEnv(frameDt, 0.25 + 0.55 * clamp(this.excite, 0, 1) + (this.phase === 'victory' ? 0.5 : 0));
    this.feedScreens();
    this.particles.setTime(this.simT + alpha / 60);
    this.damageFx(frameDt);
    if (!this.skipping) {
      this.spfx.rate = this.gl.fxLevel >= 2 ? 0.45 : this.gl.fxLevel >= 1 ? 0.7 : 1;
      this.spfx.update(frameDt);
    }
    this.updateTrails(frameDt);
    // camera
    const [fa, fb] = this.fighters;
    this.cam.a.set(fa.bot.root.position.x, 0, fa.bot.root.position.z);
    this.cam.b.set(fb.bot.root.position.x, 0, fb.bot.root.position.z);
    this.fillBc(this.cam.bfa, fa);
    this.fillBc(this.cam.bfb, fb);
    this.safeT -= frameDt;
    if (this.safeT <= 0) {
      this.safeT = 0.5;
      this.measureSafeBand();
    }
    this.cam.bctx.hudTop = this.safeBand.top;
    this.cam.bctx.hudBot = this.safeBand.bot;
    this.cam.bctx.phase = this.phase;
    this.cam.bctx.dir = this.director.phase;
    this.cam.bctx.momentum = this.director.momentum;
    this.cam.bctx.attacker = fa.attacking ? 0 : fb.attacking ? 1 : -1;
    if (this.phase === 'ko') {
      const l = this.fighters[this.koTarget];
      // frame the whole fallen body (head, hands, feet), not the root: a body lying along the arena can be 2.5 m long
      const J = l.bot.joints;
      const pts = [J.head, J.chest, J.pelvis, J.hand.L, J.hand.R, J.foot.L, J.foot.R];
      let cx = 0, cy = 0, cz = 0;
      for (const o of pts) {
        o.getWorldPosition(_koV);
        cx += _koV.x; cy += _koV.y; cz += _koV.z;
      }
      cx /= pts.length; cy /= pts.length; cz /= pts.length;
      let r = 0.6;
      for (const o of pts) {
        o.getWorldPosition(_koV);
        r = Math.max(r, Math.hypot(_koV.x - cx, _koV.z - cz) + 0.35);
      }
      this.cam.focus.set(cx, Math.max(0.4, cy), cz);
      this.cam.focusR = r;
    }
    if (this.phase === 'victory') this.victory.render(frameDt);
    if (this.phase === 'stretcher') this.stretcher.render(frameDt);
    this.skipFrameStart = performance.now();
    // the camera clock follows the sim when many steps run between two renders (tools / fast-forward), real time otherwise
    const simDelta = this.simT - this.lastRenderSim;
    this.lastRenderSim = this.simT;
    this.cam.update(Math.min(4, Math.max(frameDt, simDelta / this.speed, rdt)));
    this.particles.flush();
    this.hud.update(frameDt, this.world, this.phase);
    this.applyTimeScale(frameDt);
  }

  /** the HUD's layout boxes (not the animated rects) turned into the NDC band the camera keeps the fighters out of */
  private measureSafeBand(): void {
    const H = this.root.clientHeight;
    if (H < 100) return;
    const edge = (e: HTMLElement): [number, number] => {
      let y = 0;
      let x: HTMLElement | null = e;
      while (x && x !== this.root) {
        y += x.offsetTop;
        x = x.offsetParent as HTMLElement | null;
      }
      return [y, y + e.offsetHeight];
    };
    let topPx = 0;
    for (const e of this.root.querySelectorAll<HTMLElement>('.bb-top')) if (e.offsetHeight > 2) topPx = Math.max(topPx, edge(e)[1]);
    let botPx = H;
    for (const e of this.root.querySelectorAll<HTMLElement>('.bb-ticker, .bb-coach')) if (e.offsetHeight > 2) botPx = Math.min(botPx, edge(e)[0]);
    const card = this.root.querySelector<HTMLElement>('.bb-result');
    if (card && card.offsetHeight > 2) this.cam.titleSafe = clamp(1 - (2 * edge(card)[1]) / H - 0.05, 0.1, 0.6);
    if (topPx > 0) this.safeBand.top = clamp(1 - (2 * topPx) / H, 0.4, 0.95);
    this.safeBand.bot = clamp(1 - (2 * botPx) / H, -0.95, -0.5);
  }

  private fillBc(o: BcFighter, f: Fighter): void {
    const p = f.bot.root.position;
    o.x = p.x;
    o.z = p.z;
    o.h = f.bot.height;
    o.r = f.radius;
    f.bot.joints.head.getWorldPosition(_v);
    o.hx = _v.x;
    o.hy = _v.y;
    o.hz = _v.z;
    o.state = f.state;
    o.attacking = f.attacking;
  }

  private onDirEvent(e: DirectorEvent): void {
    if (e.kind === 'knockdown') this.cam.bc.knockdown(e.who === 0 ? 1 : -1);
    const c = this.comm;
    switch (e.kind) {
      case 'exchange': c.say('exch', e.who); break;
      case 'probe': c.say('feel', e.who); break;
      case 'counter': c.say('counter', e.who); break;
      case 'swing': c.say('swingFor', e.who); break;
      case 'pressure': c.say('pressure', e.who); break;
      case 'clinch': c.say('clinch', 0); break;
      case 'grapple': c.say('grapple', e.who); break;
      case 'shove': c.say('shove', e.who); break;
      case 'stalemate': c.say('stalemate', 0); break;
      case 'taunt': c.say('taunt', e.who); break;
      case 'getup': c.say('getup', e.who); break;
      default: break;
    }
  }

  /** smear ribbons behind the striking fist / foot (render-time, interpolated positions) */
  private updateTrails(frameDt: number): void {
    for (let fi = 0; fi < 2; fi++) {
      const f = this.fighters[fi];
      const r = f.runner;
      const cm = r.cm;
      if (cm && !r.done && f.state === 'move' && cm.def.hit && r.t > cm.actStart - 0.05 && r.t < cm.actEnd + 0.1) {
        const h = cm.def.hit;
        const si = f.srcIndex(h.src);
        if (si < 4) {
          const side = f.anim.sideOf(si & 1);
          const sock = f.bot.sockets[si < 2 ? `fist.${side}.strike` : `foot.${side}.sole`];
          if (sock) {
            sock.getWorldPosition(_v);
            const id = f.idx * 4 + si;
            const speed = this.trailLast[id] >= 0 && frameDt > 1e-4 ? hyp3(_v.x - this.trailX[id * 3], _v.y - this.trailX[id * 3 + 1], _v.z - this.trailX[id * 3 + 2]) / frameDt : 0;
            this.trailX[id * 3] = _v.x; this.trailX[id * 3 + 1] = _v.y; this.trailX[id * 3 + 2] = _v.z;
            this.trailLast[id] = 1;
            const k = clamp((speed - 2) / 5, 0, 1);
            const heat = clamp(h.force / 1.4, 0, 1);
            if (k > 0.02) this.trails.push(id, _v.x, _v.y, _v.z, 0.35 + 0.65 * k + 0.2 * heat, si < 2 ? 0.075 : 0.11, 1.0, 0.82 - 0.35 * heat, 0.55 - 0.4 * heat);
            continue;
          }
        }
      }
      for (let i = 0; i < 4; i++) this.trailLast[f.idx * 4 + i] = -1;
    }
    this.trails.update(frameDt, this.camera);
  }
  private trailX = new Float32Array(24);
  private trailLast = new Int8Array(8).fill(-1);

  // ---- match flow ------------------------------------------------------------------------------------

  private setPhase(p: Phase): void {
    this.phase = p;
    this.phaseT = 0;
    this.syncOverlays();
  }

  /** the spectator cluster is visible while there is a fight to watch (not during the intro cards, victory or stretcher shots) */
  private syncOverlays(): void {
    const on = this.phase === 'countdown' || this.phase === 'fight' || this.phase === 'roundEnd' || this.phase === 'break' || this.phase === 'ko';
    if (this.specEl) this.specEl.style.display = on ? '' : 'none';
  }

  private stepPhase(dt: number): void {
    const [fa, fb] = this.fighters;
    switch (this.phase) {
      case 'intro': {
        if (this.phaseT < dt * 1.5) {
          fa.walkTo = { x: -START_X, z: 0, speed: 0.78 };
          fb.walkTo = { x: START_X, z: 0, speed: 0.78 };
          sfx('sfx:bell', { kind: 'start' });
          sfx('sfx:ui', { kind: 'whoosh' });
        }
        if (this.phaseT > 3.1) {
          this.hud.hideVS();
          this.setPhase('countdown');
          this.cam.setMode('fight');
          this.hud.setPhaseVisible(true);
          this.countN = 4;
        }
        break;
      }
      case 'countdown': {
        if (this.round > 1) {
          // later rounds: "ROUND n" then FIGHT (the bots are already back in the middle)
          if (this.countN === 4) {
            this.countN = 3;
            this.hud.countdown(`ROUND ${this.round}`);
            sfx('sfx:countdown', { n: 2 });
          }
          if (this.phaseT >= 1.15 && this.countN !== 0) this.fightBell();
          if (this.phaseT > 1.8) this.setPhase('fight');
          break;
        }
        const n = 3 - Math.floor(this.phaseT / 0.75);
        if (n !== this.countN && n >= 1) {
          this.countN = n;
          this.hud.countdown(String(n));
          sfx('sfx:countdown', { n });
          haptics.play('light', 0.6);
        }
        if (this.phaseT >= 2.25 && this.countN !== 0) this.fightBell();
        if (this.phaseT > 3.0) this.setPhase('fight');
        break;
      }
      case 'fight':
        break;
      case 'roundEnd':
        if (this.phaseT > 0.9) {
          // the round's best moment again (the sim waits), then the corner break with the stat card
          this.replay.flush();
          const best = this.skipping ? null : this.replay.bestOfRound(this.world.round);
          this.setPhase('break');
          if (best && best.score >= 30) this.beginReplay(best, 'break');
          else this.hud.showRoundCard(this.round, this.fighters, this.names, this.world.round);
        }
        break;
      case 'break': {
        const t = this.phaseT;
        if (!this.breakWalk && t > TUNE.breakSeconds - 1.9) {
          this.breakWalk = true;
          fa.walkTo = { x: -START_X, z: 0, speed: 0.95 };
          fb.walkTo = { x: START_X, z: 0, speed: 0.95 };
          this.hud.hideRoundCard();
        }
        if (t >= TUNE.breakSeconds) {
          this.world.nextRound();
          this.round = this.world.round;
          this.hud.setRound(this.round);
          this.countN = 4;
          this.setPhase('countdown');
        }
        break;
      }
      case 'ko': {
        // slow-mo handled in applyTimeScale; go to the victory scene once the fall has played out
        const need = this.world.outcome?.method === 'DECISION' ? 1.2 : 1.35;
        if (this.phaseT > need) {
          // the finishing blow again, from a dramatic angle, before the victory scene
          const kc = !this.koReplayDone && !this.skippedKo ? this.replay.take(100, 'ko') : null;
          if (kc) {
            this.koReplayDone = true;
            this.beginReplay(kc, 'ko');
          } else this.beginVictory();
        }
        break;
      }
      case 'victory':
        if (this.phaseT > 5.2) this.beginStretcher();
        break;
      case 'stretcher':
        if (this.stretcher.done) this.finish();
        break;
      default:
        break;
    }
  }

  private breakWalk = false;

  /** the bell: FIGHT! and the director starts the round */
  private fightBell(): void {
    this.countN = 0;
    this.hud.countdown('FIGHT!');
    sfx('sfx:countdown', { n: 0 });
    sfx('sfx:crowd', { kind: 'roar', intensity: 0.9 });
    haptics.play('heavy', 1);
    this.beginFight();
  }

  private beginFight(): void {
    for (const f of this.fighters) {
      f.locked = false;
      f.walkTo = null;
      f.faceYaw = NaN;
    }
    this.world.setLive(true);
    this.world.time = 0;
    this.director.startRound(this.world.round);
    this.comm.cooldown0();
    this.comm.say(this.world.round <= 1 ? 'openFirst' : 'openLater', 0, { r: this.world.round });
    this.cam.bc.begin();
    this.hud.setRound(this.world.round);
  }

  /** the bell for the end of a round (World: the clock ran out with both bots on their feet): bots go to their corners, stat card, next round */
  private beginRoundEnd(r: number): void {
    this.round = r;
    this.breakWalk = false;
    this.director.phase = 'break';
    for (const f of this.fighters) {
      f.locked = true;
      f.input.block = false;
      f.input.cover = false;
      f.input.move = '';
    }
    this.fighters[0].walkTo = { x: -CORNER_X, z: CORNER_Z, speed: 0.85 };
    this.fighters[1].walkTo = { x: CORNER_X, z: CORNER_Z, speed: 0.85 };
    this.setPhase('roundEnd');
    this.excite = 0.8;
    sfx('sfx:bell', { kind: 'end' });
    sfx('sfx:crowd', { kind: 'cheer', intensity: 0.9 });
    this.arena.crowdCue('wave');
    this.arena.crowdCue('flash', 0.8);
    if (!this.skipping) this.hud.callout(`END OF ROUND ${r}`, 'info', false);
    this.comm.cooldown0();
    this.comm.say('roundEnd', 0, { r });
  }

  private onCount(f: Fighter, n: number): void {
    if (this.skipping) return;
    this.hud.count(f.idx, n, f.getUpAt === Infinity || n >= 10);
    sfx('sfx:countdown', { n: n >= 10 ? 0 : 3 });
  }

  private onClinch(a: Fighter, d: Fighter): void {
    this.director.onClinch();
    void a;
    void d;
  }

  private onClinchBreak(s: Fighter, v: Fighter): void {
    this.director.onClinchBreak(s);
    void v;
  }

  skipIntro(): void {
    if (this.phase === 'intro' || this.phase === 'countdown') {
      this.hud.hideVS();
      this.hud.setPhaseVisible(true);
      for (const [i, f] of this.fighters.entries()) f.reset(i === 0 ? -START_X : START_X, 0, i === 0 ? Math.PI / 2 : -Math.PI / 2);
      this.cam.setMode('fight', true);
      this.beginFight();
      this.setPhase('fight');
      this.round = 1;
    }
  }

  private beginVictory(): void {
    const o = this.world.outcome!;
    this.setPhase('victory');
    this.victory.begin(this.fighters[o.winner], this.fighters[o.loser], o.winner === this.playerIdx);
    this.cam.setMode('victory', true);
    sfx('sfx:confetti', {});
    sfx('sfx:crowd', { kind: o.winner === this.playerIdx ? 'cheer' : 'boo', intensity: 1 });
    this.hud.setPhaseVisible(false);
  }

  private beginStretcher(): void {
    const o = this.world.outcome!;
    this.victory.end();
    this.setPhase('stretcher');
    this.hud.hideResultCard();
    this.stretcher.begin(this.fighters[o.loser], this.fighters[o.winner], this.lostParts.filter((p) => p.f.idx === o.loser));
    this.cam.setMode('stretcher');
  }

  /** dev: jump straight to a stage */
  skipTo(stage: 'victory' | 'stretcher'): void {
    if (this.phase === 'intro' || this.phase === 'countdown') this.skipIntro();
    if (!this.world.over) {
      // end the match with the opponent knocked out (core collapse) so the stage has something to show
      this.world.f[1].hp.core = 0;
      this.world.forceKO(1, 'CORE_COLLAPSE');
    }
    if (this.phase === 'fight' || this.phase === 'ko') {
      this.fighters.forEach((f) => f.runner.holdInput = true);
      // fast-forward the fall animation
      for (let i = 0; i < 90; i++) this.world.update(1 / 60);
      this.beginVictory();
    }
    if (stage === 'stretcher' && this.phase === 'victory') {
      this.victory.update(0.5);
      this.beginStretcher();
    }
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.setPhase('done');
    const o = this.world.outcome!;
    const p = this.fighters[this.playerIdx];
    const e = this.fighters[1 - this.playerIdx];
    this.result = {
      winner: o.winner === this.playerIdx ? 'player' : 'enemy',
      method: o.method,
      time: +o.time.toFixed(2),
      detachedByPlayer: this.detachedByPlayer,
      damageDealt: Math.round(p.damageDealt),
      damageTaken: Math.round(e.damageDealt),
      stats: { player: fighterStats(p), enemy: fighterStats(e) },
    };
    this.onFinish?.(this.result);
  }

  // ---- time scale (slow-mo) --------------------------------------------------------------------------

  /** request slow motion: `scale` for `t` real seconds (does not stack: strongest wins) */
  slowmo(scale: number, t: number): void {
    if (scale < this.slowScale || this.slowT <= 0) this.slowScale = scale;
    this.slowT = Math.max(this.slowT, t);
  }

  private applyTimeScale(frameDt: number): void {
    const loop = this.loop;
    if (!loop) return;
    let f = 1;
    if (this.slowT > 0) {
      this.slowT -= frameDt;
      // ease back out over the last 0.35 s
      const r = clamp(this.slowT / 0.35, 0, 1);
      f = lerp(1, this.slowScale, smoothstep(0, 1, r));
      if (this.slowT <= 0) this.slowScale = 1;
    }
    if (this.phase === 'ko') {
      const u = clamp((this.phaseT - 0.2) / 1.1, 0, 1);
      f = Math.min(f, lerp(0.2, 1, smoothstep(0, 1, u)));
    }
    loop.timeScale = this.userTimeScale * f;
  }

  private screenInfo: ScreenInfo | null = null;

  /** keep the arena's big screens showing the live match card (names, frame makers, health, round) */
  private feedScreens(): void {
    const [a, b] = this.fighters;
    let i = this.screenInfo;
    if (!i) {
      const ma = MANUFACTURERS[a.dominantMaker()], mb = MANUFACTURERS[b.dominantMaker()];
      i = this.screenInfo = { nameA: this.names[0], nameB: this.names[1], makerA: ma.name, makerB: mb.name, hpA: 1, hpB: 1, round: 1, rounds: TUNE.rounds, colA: ma.accent, colB: mb.accent };
    }
    i.hpA = a.hpPct();
    i.hpB = b.hpPct();
    i.round = this.round;
    i.banner = this.phase === 'ko' || this.phase === 'victory' ? 'K.O.' : undefined;
    this.arena.setScreenInfo(i);
  }

  // ---- combat presentation ---------------------------------------------------------------------------

  private onHit(e: HitEvent, a: Fighter, d: Fighter): void {
    this.director.onHit(e, a, d);
    if (this.skipping) return;
    const P = this.particles;
    const force = e.force;
    const mine = a.idx === this.playerIdx || d.idx === this.playerIdx;
    this.excite = Math.min(1.2, this.excite + 0.25 + force * 0.3);
    if (e.parried) {
      this.comm.say('parry', a.idx, { m: e.moveId });
      P.impactFlash(e.x, e.y, e.z, 0.9, 0.7, 1.3, 2.0);
      P.sparks(e.x, e.y, e.z, -e.dx, 0.3, -e.dz, 14, 4.5, 0.6, 1.2, 2.2);
      this.cam.addTrauma(0.35);
      this.requestHitStop(90);
      this.cam.kick(e.dx, e.dz, 0.8, e.dy);
      haptics.play('heavy', 1);
      return;
    }
    if (e.blocked) {
      this.comm.say('block', a.idx, { m: e.moveId });
      P.impactFlash(e.x, e.y, e.z, 0.35 + force * 0.25, 0.9, 1.1, 1.6);
      P.sparks(e.x, e.y, e.z, -e.dx, 0.2, -e.dz, 6 + ((force * 8) | 0), 3.2, 0.9, 1.0, 1.4);
      this.cam.addTrauma(0.1 + force * 0.12);
      if (force > 0.5) this.requestHitStop(40);
      sfx('sfx:block', { fighter: d.idx, force, parry: false });
      sfx('sfx:impact', { force: force * 0.6, material: 'block', part: e.part, x: e.x, y: e.y, z: e.z, crit: false, fighter: d.idx });
      if (mine) haptics.play('light', force);
      return;
    }
    // clean hit: flash, sparks, chips, shake, hit-stop, haptics
    this.cam.bc.hit(e.x, e.y, e.z, force, e.crit, e.knockdown, e.detached);
    if (e.knockdown) this.arena.crowdCue('gasp', 0.7);
    else if (e.crit || force >= 0.85) this.arena.crowdCue('flash', 0.5 + force * 0.4);
    if (e.knockdown) this.comm.say('knock', a.idx, { m: e.moveId });
    else if (!e.detached) this.comm.hit(a.idx, e.part, e.moveId, e.crit, a.comboCount);
    if (e.knockdown) this.replayEvent('knockdown', 70 + force * 10, e.x, e.y, e.z, e.dx, e.dz, 'KNOCKDOWN');
    else if (e.crit && force >= 0.85) this.replayEvent('crit', 40 + force * 20, e.x, e.y, e.z, e.dx, e.dz, 'BIG HIT');
    const big = force >= 0.85;
    P.impactFlash(e.x, e.y, e.z, 0.5 + force * 0.55 + (e.crit ? 0.35 : 0), e.crit ? 1.8 : 1.5, e.crit ? 1.3 : 1.15, e.crit ? 0.4 : 0.7);
    P.sparks(e.x, e.y, e.z, e.dx, 0.35 + e.dy, e.dz, 8 + ((force * 14) | 0), 3.4 + force * 3.2);
    if (force > 0.55) P.chips(e.x, e.y, e.z, 2 + ((force * 4) | 0), 2.2 + force * 2);
    if (e.part === 'chest' || e.part === 'core') P.smoke(e.x, e.y, e.z, 1 + (force > 0.8 ? 2 : 0), 0.25, 0.8, 0.5, 0.25);
    this.cam.addTrauma(0.14 + force * 0.34 + (e.crit ? 0.15 : 0));
    if (big) this.cam.hitPunch(force, e.dx);
    const stopMs = this.impactFeel(force, e.dx, e.dz, e.dy, e.crit);
    this.jitterT = stopMs / 1000;
    this.jitterAmp = 0.012 + 0.016 * force;
    this.jitterIdx = d.idx;
    this.gl.post.pulseChroma(0.3 + force * 0.5);
    if (e.damage > 0) this.hud.damageNumber(e.x, e.y, e.z, e.damage, e.crit, d.idx === this.playerIdx);
    const mat = e.part === 'head' ? 'head' : e.part === 'core' ? 'core' : e.part.startsWith('arm') || e.part.startsWith('leg') ? 'limb' : 'armor';
    sfx('sfx:impact', { force, material: mat, part: e.part, x: e.x, y: e.y, z: e.z, crit: e.crit, fighter: d.idx });
    sfx('sfx:crowd', { kind: big ? 'roar' : 'cheer', intensity: clamp(force, 0.2, 1) });
    if (mine) haptics.play(big ? 'heavy' : force > 0.5 ? 'medium' : 'light', force);
    if (e.knockdown) {
      this.slowmo(0.5, 0.35);
      this.cam.addTrauma(0.3);
    }
    if (a.comboCount >= 3) this.hud.combo(a.comboCount, a.idx === this.playerIdx);
  }

  /**
   * The felt part of a heavy hit or a special: ONE short hit-stop (40..90 ms rising with force, none for light taps; `requestHitStop` keeps
   * the longest, so a strike that also raises a special event never stacks) and a directional camera kick along the blow. Returns the
   * hit-stop in ms.
   */
  private impactFeel(force: number, dx: number, dz: number, dy: number, crit: boolean): number {
    if (force < 0.4 && !crit) return 0;
    const f = clamp((force - 0.4) / 0.7, 0, 1);
    const ms = Math.min(90, TUNE.hitStopBase + TUNE.hitStopForce * f + (crit ? 10 : 0));
    this.requestHitStop(ms);
    this.cam.kick(dx, dz, force + (crit ? 0.25 : 0), dy);
    return ms;
  }

  private requestHitStop(ms: number): void {
    if (this.skipping) return;
    if (this.world.over && this.phase === 'fight') ms += 80;
    this.loop?.hitStop(ms);
  }

  private onDetach(d: Fighter, part: PartKey, holder: Group, vx: number, vy: number, vz: number, force: number): void {
    this.debris.add(holder, { vel: _v.set(vx, vy, vz), spin: _w.set(this.fxRng.range(-9, 9), this.fxRng.range(-6, 6), this.fxRng.range(-9, 9)) });
    this.lostParts.push({ f: d, part, holder });
    if (d.opp.idx === this.playerIdx) this.detachedByPlayer++;
    const ld0 = d.bot.lastDetach;
    this.stumps.push({ f: d, part, t: 16, par: ld0?.parent ?? null, lp: ld0 ? ld0.pos.clone() : null });
    this.comm.partOff(d.idx, part);
    if (this.skipping) return;
    // sparks + oil fountain from the stump, camera punch-in and a slice of slow motion
    const { slot, side } = slotOf(part);
    const J = d.bot.joints;
    const joint = slot === 'head' ? J.neck : slot === 'arms' ? J.upperArm[side === 'L' ? 'L' : 'R'] : J.thigh[side === 'L' ? 'L' : 'R'];
    joint.getWorldPosition(_v);
    this.particles.sparks(_v.x, _v.y, _v.z, 0, 1, 0, 40, 6);
    this.particles.arcs(_v.x, _v.y, _v.z, 10, 3.4);
    this.particles.steam(_v.x, _v.y, _v.z, 0, 1, 0, 8, 2.4, 0.3);
    this.particles.oil(_v.x, _v.y, _v.z, 0, 0.6, 0, 18);
    const st0 = this.stumps[this.stumps.length - 1];
    if (st0.par && st0.lp) {
      const par = st0.par, lp = st0.lp;
      this.cables.add(() => par.localToWorld(this.cableV.copy(lp)), 3, 16, slot === 'head' ? 0.3 : 0.26);
    }
    this.particles.impactFlash(_v.x, _v.y, _v.z, 1.1);
    this.particles.smoke(_v.x, _v.y, _v.z, 3, 0.3, 1.4, 0.8, 0.2);
    this.cam.bc.hit(_v.x, _v.y, _v.z, 1.2, true, false, true);
    const ld = d.bot.lastDetach;
    if (ld && ld.hpos && ld.hquat && ld.hscale && !this.skipping) {
      this.replayEvent('detach', 100, _v.x, _v.y, _v.z, vx, vz, 'PART OFF', {
        fighter: d.idx, slot, side, root: ld.root, parent: ld.parent, holder, pos: ld.pos, quat: ld.quat, scale: ld.scale, hpos: ld.hpos, hquat: ld.hquat, hscale: ld.hscale, tail: [],
      });
    }
    this.cam.addTrauma(0.6);
    this.cam.hitPunch(1.2, 0);
    this.cam.kick(vx, vz, 1.3, vy);
    this.requestHitStop(90);
    this.slowmo(0.28, 0.75);
    this.excite = 1.2;
    sfx('sfx:detach', { part, fighter: d.idx, force });
    sfx('sfx:crowd', { kind: 'gasp', intensity: 1 });
    this.arena.crowdCue('gasp', 1);
    this.arena.crowdCue('flash', 1.2);
    if (d.idx === this.playerIdx || d.opp.idx === this.playerIdx) haptics.play('warning', 1);
    this.gl.post.pulseChroma(1);
  }

  private onFall(f: Fighter, force: number): void {
    if (this.skipping) return;
    this.particles.dust(f.x, f.z, 8, 0.5, 1.2);
    this.arena.crowdCue('gasp', 0.45);
    this.cam.addTrauma(0.25 + force * 0.15);
    sfx('sfx:fall', { fighter: f.idx, force });
  }

  private onKO(l: Fighter, w: Fighter, m: LossMethod): void {
    this.endSkip();
    if (m !== 'DECISION') this.replayEvent('ko', 120, l.x, 1.3, l.z, l.x - w.x, l.z - w.z, 'K.O.');
    this.koTarget = l.idx;
    this.comm.cooldown0();
    this.comm.say(m === 'KO_COUNT' ? 'koCount' : m === 'DECISION' ? 'decision' : 'ko', w.idx);
    this.cam.koSide = this.fxRng.sign();
    sfx('sfx:ko', { fighter: l.idx, method: m });
    this.arena.crowdCue('gasp', 1);
    this.arena.crowdCue('flash', 1.3);
    this.arena.crowdCue('wave');
    sfx('sfx:bell', { kind: 'end' });
    haptics.play(w.idx === this.playerIdx ? 'success' : 'warning', 1);
    this.excite = 1.2;
    this.hud.setPhaseVisible(true);
    this.setPhase('ko');
    this.cam.setMode('ko', true);
    this.cam.addTrauma(0.5);
    if (m !== 'DECISION') {
      this.requestHitStop(240);
      this.particles.dust(l.x, l.z, 12, 0.6, 1.4);
    }
    this.slowmo(0.2, 0.6);
    if (m === 'DECISION') l.enterKO(true);
  }

  private onReactor(f: Fighter): void {
    this.comm.say('reactor', f.opp.idx);
    if (this.skipping) {
      f.input.block = false;
      return;
    }
    this.reactorFlicker = 1.6;
    this.slowmo(0.55, 0.5);
    this.cam.addTrauma(0.35);
    sfx('sfx:spark', { intensity: 1, x: f.x, y: 1.3, z: f.z });
    f.input.block = false;
  }

  private onExplosion(f: Fighter, x: number, y: number, z: number): void {
    if (this.skipping) {
      f.bot.hitPart('chest', 'C', 1, _v.set(x, y, z));
      f.bot.setPartDamage('chest', 'C', 1);
      return;
    }
    this.replayEvent('explosion', 90, x, y, z, 0, 1, 'REACTOR');
    this.particles.explosion(x, y, z, 1.25);
    this.cam.addTrauma(1);
    this.cam.hitPunch(1.5, 1);
    this.requestHitStop(260);
    this.slowmo(0.2, 0.9);
    this.gl.post.pulseChroma(1);
    this.excite = 1.3;
    sfx('sfx:explosion', { size: 1.4, x, y, z });
    sfx('sfx:crowd', { kind: 'gasp', intensity: 1 });
    this.arena.crowdCue('gasp', 1);
    this.arena.crowdCue('flash', 1.4);
    haptics.play('heavy', 1.5);
    f.bot.hitPart('chest', 'C', 1, _v.set(x, y, z));
    f.bot.setPartDamage('chest', 'C', 1);
  }

  private onEvade(f: Fighter, a: Fighter): void {
    this.comm.say('evade', a.idx, { m: a.runner.cm?.id });
    if (this.skipping) return;
    f.energy = Math.min(f.energyMax, f.energy + 8);
    sfx('sfx:whoosh', { speed: 1.2, fighter: f.idx, x: f.x, y: 1.2, z: f.z });
    this.particles.dust(f.x, f.z, 3, 0.3, 0.7);
  }

  private onWall(f: Fighter, speed: number, x: number, z: number): void {
    if (this.skipping) return;
    this.particles.sparks(x, 1.0, z, -x * 0.1, 0.4, -z * 0.1, 10, 3);
    this.cam.addTrauma(clamp(speed * 0.06, 0.1, 0.4));
    sfx('sfx:impact', { force: clamp(speed / 6, 0.2, 1), material: 'metal', part: 'wall', x, y: 1, z, crit: false, fighter: f.idx });
    this.excite = Math.min(1.2, this.excite + 0.2);
  }

  private onStep(f: Fighter, foot: number, heavy: number): void {
    if (this.skipping) return;
    void foot;
    sfx('sfx:step', { mass: f.massN, fighter: f.idx, x: f.x, z: f.z });
    if (heavy > 0.6 && this.phase !== 'stretcher') {
      const s = f.anim.signOf(foot);
      const sy = Math.sin(f.yaw);
      const cy = Math.cos(f.yaw);
      this.particles.dust(f.x + s * cy * 0.2, f.z - s * sy * 0.2, 1, 0.22, 0.5);
    }
    if (f.massN > 0.55) this.cam.addTrauma(0.03 * f.massN);
  }

  private onCue(f: Fighter, c: { type: string; arg?: number; name?: string }): void {
    if (this.skipping) return;
    switch (c.type) {
      case 'whoosh':
        sfx('sfx:whoosh', { speed: c.arg ?? 1, fighter: f.idx, x: f.x, y: 1.3, z: f.z });
        break;
      case 'servo':
        sfx('sfx:servo', { intensity: c.arg ?? 0.5, fighter: f.idx });
        break;
      case 'stomp':
        sfx('sfx:step', { mass: Math.min(1, f.massN + 0.4), fighter: f.idx, x: f.x, z: f.z });
        this.particles.dust(f.x, f.z, 5, 0.4, 1);
        this.cam.addTrauma(0.1);
        break;
      case 'spark':
        sfx('sfx:spark', { intensity: c.arg ?? 0.5, x: f.x, y: 1.3, z: f.z });
        break;
      case 'fx':
        if (c.name && c.name.startsWith('sp:')) this.spfx.onCue(f, c.name);
        else this.specialFx(f, c.name ?? '');
        break;
      default:
        break;
    }
  }

  /** muzzle / thruster / charge effects for the six fist specials */
  private specialFx(f: Fighter, name: string): void {
    const fx = Math.sin(f.yaw);
    const fz = Math.cos(f.yaw);
    f.bot.joints.chest.getWorldPosition(_v);
    sfx('sfx:special', { id: name, fighter: f.idx, stage: 'fire' });
    switch (name) {
      case 'jet':
        this.particles.jet(_v.x + fx * 0.3, _v.y - 0.1, _v.z + fz * 0.3, -fx, 0.1, -fz, 14, 5);
        break;
      case 'tesla':
        this.particles.arcs(_v.x + fx * 0.5, _v.y, _v.z + fz * 0.5, 14, 3.5);
        break;
      case 'buzz':
      case 'buzzsaw':
        this.particles.sparks(_v.x + fx * 0.6, _v.y, _v.z + fz * 0.6, fx, 0.3, fz, 10, 4);
        break;
      case 'piston':
        this.particles.smoke(_v.x + fx * 0.3, _v.y, _v.z + fz * 0.3, 3, 0.3, 0.9, 0.2, 0.5);
        break;
      case 'shield':
        this.particles.arcs(_v.x + fx * 0.6, _v.y, _v.z + fz * 0.6, 6, 2);
        break;
      default:
        break;
    }
    this.cam.addTrauma(0.12);
  }

  private spLastCallout = [-9, -9];
  /** part specials: gameplay events from combat/specials.ts -> visuals (SpecialFx), callouts, camera, replay, sound, commentary */
  private onSpecial(e: SpecialEvent): void {
    if (this.skipping) return;
    this.spfx.onEvent(e);
    const spec = SPECIALS[e.id];
    const a = e.atk;
    const mine = a.idx === this.playerIdx || e.def?.idx === this.playerIdx;
    const now = this.simT;
    const sfxId = SFX_OF[e.id];
    switch (e.type) {
      case 'start':
        sfx('sfx:special', { id: sfxId, fighter: a.idx, stage: 'charge' });
        bus.emit('special:used', { who: a.idx, partSlot: spec.slot, name: spec.name, id: spec.id });
        this.comm.say(`sp_${e.id}`, a.idx);
        this.arena.crowdCue('flash', 0.35);
        break;
      case 'hit': {
        if (e.blocked) {
          this.cam.addTrauma(0.2);
          return;
        }
        sfx('sfx:special', { id: sfxId, fighter: a.idx, stage: 'fire' });
        const big = SP_BIG[e.id] ?? 1;
        if (big > 0.55) {
          this.cam.bc.hit(e.x, e.y, e.z, 0.9 + big * 0.35, true, e.down, false);
          this.cam.addTrauma(0.2 + 0.3 * big);
        }
        if (big >= 1.0) {
          this.cam.hitPunch(1 + big * 0.3, e.dx);
          this.slowmo(0.45, 0.16 + 0.1 * big);
          this.requestHitStop(Math.min(90, 60 + 40 * big));
          this.cam.kick(e.dx, e.dz, 0.95 + big * 0.35, 0);
          this.gl.post.pulseChroma(0.5 + 0.3 * big);
          this.arena.crowdCue('gasp', 0.5);
          if (e.id !== 'tesla' || e.down) this.replayEvent('crit', 72 + big * 8, e.x, e.y, e.z, e.dx, e.dz, spec.callout);
        }
        if (now - this.spLastCallout[a.idx] > 0.9) {
          this.spLastCallout[a.idx] = now;
          this.hud.callout(spec.callout, 'crit', mine);
        }
        break;
      }
      case 'shock':
        sfx('sfx:special', { id: sfxId, fighter: a.idx, stage: 'fire' });
        this.cam.addTrauma(0.85);
        this.cam.bc.hit(e.x, 0.4, e.z, 1.5, true, false, false);
        this.requestHitStop(90);
        this.cam.kick(0, 0, 1.4, 0);
        this.slowmo(0.35, 0.3);
        this.arena.crowdCue('gasp', 0.8);
        this.hud.callout(spec.callout, 'crit', mine);
        this.comm.say('sp_quake_hit', a.idx);
        this.replayEvent('crit', 86, e.x, 0.6, e.z, e.dx, e.dz, spec.callout);
        break;
      case 'wall':
        sfx('sfx:impact', { force: 1, material: 'metal', part: 'wall', x: e.x, y: e.y, z: e.z, crit: true, fighter: e.def?.idx ?? -1 });
        this.cam.addTrauma(0.9);
        this.cam.bc.hit(e.x, e.y, e.z, 1.6, true, false, false);
        this.cam.hitPunch(1.5, e.dx);
        this.requestHitStop(90);
        this.cam.kick(e.dx, e.dz, 1.5, 0);
        this.slowmo(0.3, 0.4);
        this.arena.crowdCue('gasp', 0.9);
        this.comm.say('sp_wall', a.idx);
        this.replayEvent('crit', 92, e.x, e.y, e.z, e.dx, e.dz, 'WALL SLAM');
        break;
      case 'ignite':
        this.comm.say('sp_ignite', a.idx);
        this.cam.addTrauma(0.2);
        break;
      case 'trip':
        this.comm.say('sp_trip', a.idx);
        this.cam.addTrauma(0.3);
        this.slowmo(0.5, 0.25);
        this.replayEvent('knockdown', 74, e.x, 0.3, e.z, e.dx, e.dz, 'TRIPPED');
        break;
      case 'chain':
        sfx('sfx:special', { id: 'tesla', fighter: a.idx, stage: 'fire' });
        this.cam.addTrauma(0.35);
        this.gl.post.pulseChroma(0.8);
        break;
      case 'parry':
        this.comm.say('sp_parry', a.idx === 0 ? 1 : 0);
        break;
      default:
        break;
    }
  }

  private onDebrisImpact(x: number, y: number, z: number, speed: number): void {
    if (this.skipping) return;
    this.particles.sparks(x, y, z, 0, 1, 0, 6, 2 + speed * 0.3);
    if (speed > 3) {
      this.particles.dust(x, z, 3, 0.25, 0.8);
      sfx('sfx:impact', { force: clamp(speed / 8, 0.2, 1), material: 'metal', part: 'debris', x, y, z, crit: false, fighter: -1 });
    }
  }

  /** damage thresholds: smoke wisps (40%), sparks (65%), heavy smoke + fire (85%), stump sparks, reactor flicker */
  private damageFx(frameDt: number): void {
    if (this.phase === 'intro' || frameDt <= 0 || this.skipping) return;
    const P = this.particles;
    const dt = Math.min(frameDt, 0.05);
    // governor / tier effect budget: thin the continuous emitters before anything else
    const rateK = (this.gl.fxLevel >= 2 ? 0.4 : this.gl.fxLevel >= 1 ? 0.7 : 1) * Math.min(1, this.gl.quality.particles / 1200);
    if (this.phase === 'stretcher') this.cables.clear();
    else this.cables.update(dt, (p) => { P.sparks(p.x, p.y, p.z, 0, -0.2, 0, 4, 2.2); P.arcs(p.x, p.y, p.z, 2, 2); });
    for (let fi = 0; fi < 2; fi++) {
      const f = this.fighters[fi];
      if (f.state === 'ko' && this.phase === 'stretcher') continue;
      for (let i = 0; i < f.hurt.length; i++) {
        const w = f.hurt[i];
        if (!w.alive) continue;
        const frac = f.partFrac(w.part);
        if (frac < 0.35) continue;
        const sev = (frac - 0.35) / 0.65;
        const k = rateK;
        const cx = (w.ax + w.bx) * 0.5;
        const cy = (w.ay + w.by) * 0.5;
        const cz = (w.az + w.bz) * 0.5;
        const R = this.fxRng;
        // always: smoke wisps that darken as the part dies
        if (R.next() < dt * (2 + 6 * sev) * k) P.smoke(cx, cy + 0.05, cz, 1, 0.2 + 0.12 * sev, 1.3, 0.9, 0.2 - 0.1 * sev, 0, 0);
        // leaking joints: steam jets and oil drips
        if (frac >= 0.5 && R.next() < dt * (1.2 + 3 * sev) * k) P.steam(cx, cy, cz, R.range(-0.5, 0.5), R.range(0.5, 1), R.range(-0.5, 0.5), 2, 1.5 + sev, 0.16 + 0.08 * sev);
        if (frac >= 0.45 && R.next() < dt * (1 + 2.2 * sev) * k) P.drip(cx, cy - 0.03, cz, 1);
        // live wiring: sparks that bounce on the floor, now and then a blue arc
        if (frac >= 0.6 && R.next() < dt * (0.8 + 5 * sev * sev) * k) P.sparks(cx, cy, cz, R.range(-0.4, 0.4), R.range(0.2, 0.9), R.range(-0.4, 0.4), 2 + ((R.next() * 3) | 0), 2.4 + sev * 1.6);
        if (frac >= 0.8 && R.next() < dt * 1.6 * sev * k) P.arcs(cx, cy, cz, 3, 2.4);
        // nearly dead: the wound flickers with heat
        if (frac >= 0.85 && R.next() < dt * 13 * k) P.glow(cx, cy, cz, 0.22 + 0.18 * R.next());
      }
    }
    for (let i = this.stumps.length - 1; i >= 0; i--) {
      const s = this.stumps[i];
      s.t -= dt;
      if (s.t <= 0 || this.phase === 'stretcher') {
        this.stumps.splice(i, 1);
        continue;
      }
      // the stump socket stays on the body (the joint itself flew off with the part)
      if (s.par && s.lp) s.par.localToWorld(_v.copy(s.lp));
      else continue;
      // the stump sputters hard at first and keeps arcing, leaking and smoking for the rest of the bout
      const hot = 0.35 + 0.65 * Math.min(1, s.t / 8);
      const r = this.fxRng.next();
      if (r < dt * 9 * hot * rateK) this.particles.sparks(_v.x, _v.y, _v.z, 0, 0.7, 0, 3, 2.8);
      if (this.fxRng.next() < dt * 2.4 * hot * rateK) this.particles.arcs(_v.x, _v.y, _v.z, 4, 2.6);
      if (this.fxRng.next() < dt * 2.5 * rateK) this.particles.steam(_v.x, _v.y, _v.z, 0, 1, 0, 2, 1.4, 0.2);
      if (this.fxRng.next() < dt * 3 * rateK) this.particles.drip(_v.x, _v.y - 0.02, _v.z, 1);
      if (this.fxRng.next() < dt * 11 * hot * rateK) this.particles.glow(_v.x, _v.y, _v.z, 0.2 + 0.16 * this.fxRng.next(), 2.4, 1.0, 0.25);
      if (this.fxRng.next() < dt * 4 * rateK) this.particles.smoke(_v.x, _v.y, _v.z, 1, 0.2, 1.1, 0.9, 0.14);
    }
    // reactor critical: chest flickers between damaged and blown, sparks and white light
    for (let fi = 0; fi < 2; fi++) {
      const f = this.fighters[fi];
      if (f.reactorT > 0) {
        const on = Math.sin(this.simT * 38) > 0;
        f.bot.setPartDamage('chest', 'C', on ? 1 : 0.55);
        f.bot.joints.chest.getWorldPosition(_v);
        if (this.fxRng.next() < dt * 28) this.particles.sparks(_v.x, _v.y + 0.1, _v.z, 0, 0.4, 0, 3, 3.4, 1.8, 1.8, 2.2);
        this.cam.addTrauma(0.012);
      }
    }
    void this.reactorFlicker;
  }

  // ---- misc --------------------------------------------------------------------------------------------

  /** the fighters' build objects (debug) */
  get builds(): [BotBuild, BotBuild] {
    return this.arena.builds;
  }

  debugDamage(i: number, part: PartKey, dmg: number): void {
    this.world.debugDamage(i, part, dmg);
  }

  forceDetach(i: number, part: PartKey): void {
    this.world.forceDetach(i, part);
  }

  getState(): Record<string, unknown> {
    const parts = (f: Fighter): Record<string, unknown> => {
      const hp: Record<string, number> = {};
      for (const k of Object.keys(f.hp) as PartKey[]) if (f.maxHp[k] > 0) hp[k] = Math.round(f.hp[k]);
      return {
        name: f.name,
        state: f.state,
        move: f.moveId,
        hp,
        hpPct: +(f.hpPct() * 100).toFixed(1),
        detached: (Object.keys(f.detached) as PartKey[]).filter((k) => f.detached[k]),
        energy: Math.round(f.energy),
        poise: Math.round(f.poise),
        pos: [+f.x.toFixed(2), +f.z.toFixed(2)],
        combo: f.comboCount,
        maxCombo: f.maxCombo,
        specials: [f.specialUses, f.specialHits],
        dodges: f.dodges,
        thrown: f.thrown,
        landed: f.landed,
        blocked: f.blocked,
        evaded: f.evaded,
        parried: f.parried,
        knockdowns: f.knockdowns,
        clinches: f.clinches,
        moves: this.director.brains[f.idx].tele.moves,
        defenses: this.director.brains[f.idx].tele.defenses,
      };
    };
    return {
      phase: this.phase,
      phaseT: +this.phaseT.toFixed(2),
      round: this.world.round,
      director: this.director.summary(),
      styles: this.styles,
      specials: this.director.specials.summary(),
      coach: this.director.coach.summary(),
      temper: this.director.temper.map((t) => ({ archetype: t.archetype, label: t.label, mood: t.mood, focus: t.focus, order: t.coachKey, planned: t.planned, landed: t.landed })),
      speed: this.speed,
      skipping: this.skipping,
      shot: this.cam.shot,
      camera: { shotT: +this.cam.bc.shotT.toFixed(2), ...this.cam.bc.tele, lengths: this.cam.bc.tele.lengths.slice(-40), history: this.cam.bc.tele.history.slice(-30) },
      replay: this.replay.playing,
      replays: this.replay.played,
      commentary: { said: this.comm.said, lines: this.comm.log.slice(-8) },
      timer: +Math.max(0, TUNE.roundSeconds - this.world.time).toFixed(1),
      time: +this.world.time.toFixed(2),
      difficulty: this.difficulty,
      seed: this.seed,
      outcome: this.world.outcome,
      result: this.result,
      fighters: [parts(this.fighters[0]), parts(this.fighters[1])],
      particles: this.particles.alive,
      debris: this.debris.count,
      hits: this.world.hitCount,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('keydown', this.onKey);
    this.specEl?.remove();
    this.hud.dispose();
    this.root.remove();
    this.victory.dispose();
    this.stretcher.dispose();
    this.director.dispose();
    this.spfx.dispose();
    this.particles.dispose();
    this.trails.dispose();
    this.cables.dispose();
    this.arena.dispose();
    if (this.loop) this.loop.timeScale = 1;
    void MOVES;
    void this.ownsRoot;
  }
}
