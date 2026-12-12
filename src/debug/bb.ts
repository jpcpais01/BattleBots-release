import { bus } from '../core/events';
import { audio } from '../audio/engine';
import type { GameLoop } from '../core/loop';
import type { Slot, Side } from '../bots/data/types';
import type { GameRenderer } from '../render/renderer';
import type { SceneRouter } from '../scenes/router';
import { startMatch, type MatchOptions, type MatchResult } from '../combat/matchApi';
import type { FightScene } from '../scenes/fight';
import { parseBuild } from '../bots/data/parts';
import { isStyleId } from '../combat/styles';
import { SCENE_NAMES } from '../scenes/router';
import type { App } from '../ui/app';
import { SCREEN_IDS } from '../ui/app';

/** Test hooks for automated review (DESIGN §13). Exposed as window.__bb. */
export interface QuickMatchArgs {
  a?: string;
  b?: string;
  styleA?: string;
  styleB?: string;
  difficulty?: number;
  seed?: number;
  theme?: string;
}

export interface BBApi {
  ready: boolean;
  scenes: string[];
  goto(scene: string, opts?: Record<string, string>): Promise<void>;
  getState(): Record<string, unknown>;
  /** setDamage(0.8) = whole bot(s); setDamage('arms','L',0.9) = one part */
  setDamage(a: number | string, b?: string | number, c?: number): void;
  hit(slot: Slot, side?: Side | 'both', strength?: number): void;
  /** knock a part off a fighter (arena): detach('arms','L') hits bot B, pass 0 as 3rd arg for bot A */
  detach(slot: Slot, side?: Side, which?: 0 | 1): boolean;
  setBuild(build: string | Record<string, string>): void;
  setTimeScale(x: number): void;
  setQuality(tier: 'low' | 'med' | 'high'): void;
  /** render resolution: 'auto' | 'performance' | 'balanced' | 'sharp' (what the Settings screen calls) */
  setResolution(mode: 'auto' | 'performance' | 'balanced' | 'sharp'): void;
  measureDrawCalls(): ReturnType<GameRenderer['measureDrawCalls']>;
  /** wait for N rendered frames */
  frames(n: number): Promise<void>;
  /** current scene object (dev / tests) */
  scene(): unknown;
  /**
   * Start a complete spectator match (intro .. stretcher) between two build specs (maker id, "slot:maker,..." or JSON). Resolves with the
   * result. Either `quickMatch('kodiak', 'zephyr', { seed })` or `quickMatch({ a, b, styleA, styleB, difficulty, seed })`.
   */
  quickMatch(playerBuild?: string | QuickMatchArgs, enemyBuild?: string, opts?: Partial<Omit<MatchOptions, 'player' | 'enemy'>>): Promise<MatchResult>;
  /** spectator speed (1 or 2) */
  setSpeed(x: number): void;
  /** fast-forward to the end of the fight (what the Skip button does) */
  skipResult(): void;
  /** tear a part off a fighter in the running fight: forceDetach(1, 'armL') */
  forceDetach(fighter: 0 | 1, part: string): void;
  /** dev: raw damage to a part of a fighter in the running fight */
  damage(fighter: 0 | 1, part: string, amount: number): void;
  /** jump to a stage of the match flow */
  skipTo(stage: 'fight' | 'victory' | 'stretcher'): void;
  /** the last finished match result (dev) */
  lastResult: MatchResult | null;
  /** advance exactly n fixed sim steps then render (deterministic capture; pair with setTimeScale(0)) */
  step(n?: number): void;
  /** stop / restart the real-time rAF loop (deterministic screenshots: only `step` renders while frozen) */
  freeze(on?: boolean): void;
  /** the corner yells for the player's bot: `coach('head')` (attack | defend | head | body | legs | arms | special); also bus `coach:yell` */
  coach(cmd: string, side?: 'player' | 'enemy'): void;
  /** save helpers (full game only) */
  save: {
    reset(): Promise<void>;
    grantCredits(n: number): void;
    grantAll(): void;
    unlockAll(): void;
    get(): unknown;
  };
  /** the app shell (full game only) */
  app?: App;
  screens: string[];
  [k: string]: unknown;
}

export function installBB(router: SceneRouter, gl: GameRenderer, loop: GameLoop, app?: App): BBApi {
  let frameWaiters: Array<{ n: number; res: () => void }> = [];
  const api: BBApi = {
    ready: false,
    scenes: SCENE_NAMES,
    screens: SCREEN_IDS,
    app,
    audio,
    bus,
    save: {
      async reset() {
        await app?.game.reset();
      },
      grantCredits(n) {
        app?.game.addCredits(n);
      },
      grantAll() {
        app?.game.grantAll();
      },
      unlockAll() {
        app?.game.unlockAll();
      },
      get() {
        return app?.game.d;
      },
    },
    coach(cmd, side = 'player') {
      bus.emit('coach:yell', { side, cmd });
    },
    async goto(scene, opts = {}) {
      api.ready = false;
      if (app && (SCREEN_IDS as string[]).includes(scene)) {
        const params: Record<string, unknown> = { ...opts };
        if (opts.fight !== undefined) params.fight = Number(opts.fight);
        await app.gotoDev(scene, params);
        await api.frames(3);
        api.ready = true;
        return;
      }
      await router.goto(scene, opts);
      await api.frames(3);
      api.ready = true;
    },
    getState() {
      const s = gl.stats;
      const cur = router.current;
      return {
        scene: cur?.id ?? null,
        screen: app?.currentId ?? null,
        credits: app?.game.credits,
        ready: api.ready,
        quality: { tier: gl.quality.tier, scale: +gl.governor.scale.toFixed(2), dpr: +gl.pixelRatio.toFixed(2), gpu: gl.gpu, detected: gl.detection, resolution: gl.getResolutionInfo() },
        fps: +s.fps.toFixed(1),
        frameMs: +s.frameMs.toFixed(2),
        drawCalls: { scene: s.sceneCalls, shadow: s.shadowCalls, total: s.calls },
        triangles: { scene: s.sceneTriangles, shadow: s.shadowTriangles, total: s.triangles },
        memory: { geometries: s.geometries, textures: s.textures, programs: s.programs },
        timeScale: loop.timeScale,
        simTime: +loop.simTime.toFixed(2),
        ...(cur ? { details: cur.getState() } : {}),
      };
    },
    setDamage(a, b, c) {
      const cur = router.current as (typeof router.current & { setDamage?: (...x: unknown[]) => void }) | null;
      if (!cur?.setDamage) return;
      if (typeof a === 'number') cur.setDamage(a);
      else cur.setDamage(c ?? 0, a, b);
    },
    hit(slot, side = 'both', strength = 0.8) {
      const cur = router.current as (typeof router.current & { hit?: (...x: unknown[]) => void }) | null;
      cur?.hit?.(slot, side, strength);
    },
    detach(slot, side = 'C', which = 1) {
      const cur = router.current as (typeof router.current & { detach?: (...x: unknown[]) => boolean }) | null;
      return cur?.detach?.(slot, side, which) ?? false;
    },
    setBuild(build) {
      const cur = router.current as (typeof router.current & { setBuildSpec?: (b: unknown) => void }) | null;
      cur?.setBuildSpec?.(build);
    },
    setTimeScale(x) {
      loop.timeScale = x;
      (router.current as Partial<FightScene> | null)?.setUserTimeScale?.(x);
    },
    lastResult: null,
    async quickMatch(playerBuild: string | QuickMatchArgs = 'kodiak', enemyBuild = 'zephyr', opts = {}) {
      api.ready = false;
      if (typeof playerBuild === 'object') {
        const q = playerBuild;
        playerBuild = q.a ?? 'kodiak';
        enemyBuild = q.b ?? 'zephyr';
        opts = {
          ...(q.styleA && isStyleId(q.styleA) ? { playerStyle: q.styleA } : {}),
          ...(q.styleB && isStyleId(q.styleB) ? { enemyStyle: q.styleB } : {}),
          ...(q.difficulty ? { difficulty: Math.max(1, Math.min(5, Math.round(q.difficulty))) as 1 | 2 | 3 | 4 | 5 } : {}),
          ...(q.seed !== undefined ? { seed: q.seed } : {}),
          ...(q.theme ? { theme: q.theme } : {}),
          ...opts,
        };
      }
      const container = document.getElementById('app')!;
      const p = startMatch(
        { gl, loop, container, router, onPause: () => window.__bb?.app?.openPause?.() },
        {
          player: parseBuild(playerBuild, 'kodiak'),
          enemy: parseBuild(enemyBuild, 'zephyr'),
          playerName: 'PLAYER',
          enemyName: 'RIVAL',
          difficulty: 3,
          theme: 'rustbelt',
          ...opts,
        },
      );
      void api.frames(3).then(() => (api.ready = true));
      const r = await p;
      api.lastResult = r;
      return r;
    },
    setSpeed(x) {
      const cur = router.current as Partial<FightScene> | null;
      if (cur?.speed !== undefined && cur.cycleSpeed && cur.speed !== x) cur.cycleSpeed();
    },
    skipResult() {
      (router.current as Partial<FightScene> | null)?.skipToResult?.();
    },
    forceDetach(fighter, part) {
      (router.current as Partial<FightScene> | null)?.forceDetach?.(fighter, part as never);
    },
    damage(fighter, part, amount) {
      (router.current as Partial<FightScene> | null)?.debugDamage?.(fighter, part as never, amount);
    },
    skipTo(stage) {
      const cur = router.current as Partial<FightScene> | null;
      if (stage === 'fight') cur?.skipIntro?.();
      else cur?.skipTo?.(stage);
    },
    setQuality(tier) {
      gl.setTier(tier);
    },
    setResolution(mode) {
      gl.setResolutionMode(mode);
    },
    measureDrawCalls: () => gl.measureDrawCalls(),
    scene: () => router.current,
    step(n = 1) {
      loop.stepManual(n);
    },
    freeze(on = true) {
      if (on) loop.stop();
      else loop.start();
    },
    frames(n) {
      return new Promise((res) => frameWaiters.push({ n, res }));
    },
  };
  // resolve frame waiters from the render loop
  const orig = gl.render.bind(gl);
  gl.render = (dt: number): void => {
    orig(dt);
    if (frameWaiters.length) {
      for (const w of frameWaiters) w.n--;
      const done = frameWaiters.filter((w) => w.n <= 0);
      if (done.length) {
        frameWaiters = frameWaiters.filter((w) => w.n > 0);
        for (const w of done) w.res();
      }
    }
  };
  bus.on('sceneChange', () => (api.ready = false));
  return api;
}

declare global {
  interface Window {
    __bb?: BBApi;
  }
}
