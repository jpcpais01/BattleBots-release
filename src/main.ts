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
import type { ScreenId } from './ui/screen';

const $ = (id: string): HTMLElement | null => document.getElementById(id);

function progress(frac: number, text: string): void {
  const bar = $('loading-bar');
  if (bar) bar.style.width = `${Math.round(frac * 100)}%`;
  const pct = $('loading-pct');
  if (pct) pct.textContent = `${Math.round(frac * 100)}%`;
  const t = $('loading-text');
  if (t) t.textContent = text;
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
  progress(0.04, 'STARTING ENGINE');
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
      Promise.all([document.fonts.load('800 40px Oxanium'), document.fonts.load('600 24px Oxanium'), document.fonts.load('700 14px "Chakra Petch"')]),
      new Promise((r) => setTimeout(r, 1500)),
    ]).catch(() => undefined);
  }
  progress(0.15, 'FORGING MATERIALS');
  await nextFrame();
  initBotMaterials();

  progress(0.25, 'LOADING SAVE');
  const game = new Game(Capacitor.isNativePlatform() ? new PreferencesStore() : new LocalStorageStore());
  await game.init();
  if (param('reset') === '1') await game.reset();

  progress(0.32, 'BUILDING SCENE');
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
    progress(0.6, 'COMPILING SHADERS');
    await nextFrame();
    await router.goto(devScene, opts);
    loop.timeScale = paramNum('timescale', 1);
    progress(0.9, 'WARMING UP');
    loop.start();
    await api.frames(3);
    api.ready = true;
  } else {
    app = new App(game, gl, loop, router, appEl);
    const api = installBB(router, gl, loop, app);
    window.__bb = api;
    loop.timeScale = paramNum('timescale', 1);
    progress(0.45, 'COMPILING SHADERS · STUDIO');
    await nextFrame();
    await app.stage.use('garage');
    loop.start();
    progress(0.7, 'COMPILING SHADERS · WORLD MAP');
    await nextFrame();
    await app.stage.use('globe');
    progress(0.9, 'WARMING UP');
    const first = param('screen');
    const target = (first && (SCREEN_IDS as string[]).includes(first) ? first : 'title') as ScreenId;
    if (target === 'title') await app.goNoWipeFirst('title', {});
    else await api.goto(target, opts);
    await api.frames(3);
    api.ready = true;
  }
  progress(1, 'READY');
  $('loading')?.classList.add('done');
  setTimeout(() => $('loading')?.remove(), 800);
  void botGlobals;
  // fetch the fight chunk while the menu is idle so the first match starts without a network / parse hitch
  if (!devScene) setTimeout(() => void loadMatchModule().catch(() => undefined), 1500);
}

boot().catch((e) => {
  console.error('BATTLEBOTS boot failed', e);
  const t = $('loading-text');
  if (t) t.textContent = 'FAILED TO START: ' + String(e);
});
