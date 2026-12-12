import './ui/fonts.css';
import { Capacitor } from '@capacitor/core';
import { Scene, PerspectiveCamera } from 'three';
import { allParams, param, paramNum } from './core/params';
import { gameRng } from './core/rng';
import { GameLoop } from './core/loop';
import { loadMatchModule } from './combat/matchApi';
import { installBB } from './debug/bb';
import { LocalStorageStore, PreferencesStore } from './meta/save';
import { Game } from './meta/game';
import { GameRenderer } from './render/renderer';
import { botGlobals, initBotMaterials, setBotTime } from './render/materials/botMaterial';
import { SceneRouter } from './scenes/router';
import { App, SCREEN_IDS } from './ui/app';
import { dropLoader } from './ui/dom';
import type { ScreenId } from './ui/screen';

let bootReady = false;
const $ = (id: string): HTMLElement | null => document.getElementById(id);

/** boot progress: the bar eases toward the latest target so uneven loading steps still read as one smooth fill */
const bootBar = { target: 0, shown: 0, raf: 0, last: 0 };

function paintBoot(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - bootBar.last) / 1000));
  bootBar.last = now;
  bootBar.shown += (bootBar.target - bootBar.shown) * Math.min(1, dt * 7);
  if (bootBar.target - bootBar.shown < 0.002) bootBar.shown = bootBar.target;
  const bar = $('loading-bar');
  if (bar) bar.style.transform = `scaleX(${bootBar.shown.toFixed(4)})`;
  const pct = $('loading-pct');
  if (pct) pct.textContent = `${Math.round(bootBar.shown * 100)}%`;
  bootBar.raf = bootBar.shown < bootBar.target || bootBar.target < 1 ? requestAnimationFrame(paintBoot) : 0;
}

function progress(frac: number, text: string): void {
  bootBar.target = Math.max(bootBar.target, frac);
  const t = $('loading-text');
  if (t) t.textContent = text;
  if (!bootBar.raf) {
    bootBar.last = performance.now();
    bootBar.raf = requestAnimationFrame(paintBoot);
  }
}

/** resolves once the bar has visibly reached 100% (or after a short cap) */
async function bootDone(): Promise<void> {
  progress(1, 'Ready');
  const t0 = performance.now();
  while (bootBar.shown < 0.995 && performance.now() - t0 < 700) await new Promise((r) => setTimeout(r, 30));
  await new Promise((r) => setTimeout(r, 120));
}

const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

/** native shell setup: landscape lock, hidden status bar (no-ops on the web) */
async function nativeSetup(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const [{ ScreenOrientation }, { StatusBar }] = await Promise.all([import('@capacitor/screen-orientation'), import('@capacitor/status-bar')]);
    await ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => undefined);
    await StatusBar.hide().catch(() => undefined);
    await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => undefined);
  } catch (e) {
    console.warn('native setup', e);
  }
  try {
    const { App: CapApp } = await import('@capacitor/app');
    void CapApp.addListener('backButton', () => window.__bb?.app?.back());
  } catch {
    /* plugin not installed */
  }
}

async function boot(): Promise<void> {
  progress(0.04, 'Starting engine');
  gameRng.state = paramNum('seed', 1);
  const appEl = $('app')!;
  const placeholderScene = new Scene();
  const placeholderCam = new PerspectiveCamera(40, 1, 0.1, 100);
  const gl = new GameRenderer(appEl, placeholderScene, placeholderCam);
  await nextFrame();
  void nativeSetup();

  // canvas-drawn text (arena screens) needs the UI font loaded up front
  if (document.fonts) {
    await Promise.race([
      Promise.all([
        document.fonts.load('800 40px Oxanium'),
        document.fonts.load('600 24px Oxanium'),
        document.fonts.load('italic 900 40px "Barlow Condensed"'),
        document.fonts.load('italic 800 24px "Barlow Condensed"'),
        document.fonts.load('700 24px "Barlow Condensed"'),
        document.fonts.load('600 16px Barlow'),
        document.fonts.load('500 16px Barlow'),
      ]),
      new Promise((r) => setTimeout(r, 1500)),
    ]).catch(() => undefined);
  }
  progress(0.15, 'Forging materials');
  await nextFrame();
  initBotMaterials();

  progress(0.25, 'Loading your garage');
  const game = new Game(Capacitor.isNativePlatform() ? new PreferencesStore() : new LocalStorageStore());
  await game.init();
  if (param('reset') === '1') await game.reset();

  progress(0.32, 'Building the arena');
  await nextFrame();
  const router = new SceneRouter(gl);
  let app: App | null = null;
  const loop = new GameLoop({
    update: (dt) => router.update(dt),
    render: (alpha, dt) => {
      setBotTime(loop.simTime + alpha / 60);
      app?.tick(dt);
      if (!app || app.shouldRender()) {
        router.render(alpha, dt);
        gl.render(dt);
      }
    },
  });
  router.loop = loop;
  const opts = allParams();
  const devScene = param('scene');

  if (devScene) {
    // developer entry points (?scene=arena|garage|lab|fight ...): the bare 3D scenes without the menu flow
    const api = installBB(router, gl, loop);
    window.__bb = api;
    progress(0.6, 'Warming up');
    await nextFrame();
    await router.goto(devScene, opts);
    loop.timeScale = paramNum('timescale', 1);
    progress(0.9, 'Warming up');
    loop.start();
    await api.frames(3);
    bootReady = true;
  } else {
    app = new App(game, gl, loop, router, appEl);
    const api = installBB(router, gl, loop, app);
    window.__bb = api;
    loop.timeScale = paramNum('timescale', 1);
    progress(0.45, 'Lighting the garage');
    await nextFrame();
    await app.stage.use('garage');
    loop.start();
    progress(0.7, 'Spinning up the globe');
    await nextFrame();
    await app.stage.use('globe');
    progress(0.9, 'Warming up');
    const first = param('screen');
    const target = (first && (SCREEN_IDS as string[]).includes(first) ? first : 'title') as ScreenId;
    if (target === 'title') await app.goNoWipeFirst('title', {});
    else await api.goto(target, opts);
    await api.frames(3);
    bootReady = true;
  }
  await bootDone();
  $('loading')?.classList.add('done');
  setTimeout(() => $('loading')?.remove(), 800);
  // `ready` (what capture tools wait on) is raised only once the boot overlay has finished fading, so it can never sit over a fight or a victory
  await new Promise((r) => setTimeout(r, 480));
  dropLoader();
  if (bootReady && window.__bb) window.__bb.ready = true;
  void botGlobals;
  // fetch the fight chunk while the menu is idle so the first match starts without a network / parse hitch
  if (!devScene) setTimeout(() => void loadMatchModule().catch(() => undefined), 1500);
}

boot().catch((e) => {
  console.error('BATTLEBOTS boot failed', e);
  const t = $('loading-text');
  if (t) t.textContent = 'Failed to start: ' + String(e);
});
