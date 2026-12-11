import { bus } from '../core/events';
import { audio } from '../audio/engine';
import type { GameLoop } from '../core/loop';
import type { Slot, Side } from '../bots/data/types';
import type { GameRenderer } from '../render/renderer';
import type { SceneRouter } from '../scenes/router';
import { startMatch, type MatchOptions, type MatchResult } from '../combat/matchApi';
import type { FightScene } from '../scenes/fight';
import { parseBuild } from '../bots/data/parts';
import { SCENE_NAMES } from '../scenes/router';
import type { App } from '../ui/app';
import { SCREEN_IDS } from '../ui/app';

/** Test hooks for automated review (DESIGN §13). Exposed as window.__bb. */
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
  measureDrawCalls(): ReturnType<GameRenderer['measureDrawCalls']>;
  /** wait for N rendered frames */
  frames(n: number): Promise<void>;
  /** current scene object (dev / tests) */
  scene(): unknown;
  /**
   * Start a complete match (intro .. stretcher) between two build specs (maker id, "slot:maker,..." or JSON). Resolves with the result.
   * `autoplay` hands the player's bot to the AI; `seed` makes it deterministic.
   */
  quickMatch(playerBuild?: string, enemyBuild?: string, opts?: Partial<Omit<MatchOptions, 'player' | 'enemy'>>): Promise<MatchResult>;
  /** drive the player's fighter with the AI */
  setAutoPlay(on: boolean): void;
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
        quality: { tier: gl.quality.tier, scale: +gl.governor.scale.toFixed(2), dpr: +gl.pixelRatio.toFixed(2), gpu: gl.gpu, detected: gl.detection },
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
    async quickMatch(playerBuild = 'kodiak', enemyBuild = 'zephyr', opts = {}) {
      api.ready = false;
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
    setAutoPlay(on) {
      (router.current as Partial<FightScene> | null)?.setPlayerAuto?.(on);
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
