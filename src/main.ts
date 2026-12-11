import '@fontsource/oxanium/600.css';
import '@fontsource/oxanium/800.css';
import { Scene, PerspectiveCamera } from 'three';
import { allParams, param, paramNum } from './core/params';
import { gameRng } from './core/rng';
import { GameLoop } from './core/loop';
import { installBB } from './debug/bb';
import { GameRenderer } from './render/renderer';
import { botGlobals, initBotMaterials, setBotTime } from './render/materials/botMaterial';
import { SceneRouter } from './scenes/router';

const $ = (id: string): HTMLElement | null => document.getElementById(id);

function progress(frac: number, text: string): void {
  const bar = $('loading-bar');
  if (bar) bar.style.width = `${Math.round(frac * 100)}%`;
  const t = $('loading-text');
  if (t) t.textContent = text;
}

const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

async function boot(): Promise<void> {
  progress(0.05, 'STARTING ENGINE');
  gameRng.state = paramNum('seed', 1);
  const app = $('app')!;
  const placeholderScene = new Scene();
  const placeholderCam = new PerspectiveCamera(40, 1, 0.1, 100);
  const gl = new GameRenderer(app, placeholderScene, placeholderCam);
  await nextFrame();

  // canvas-drawn text (arena screens) needs the UI font loaded up front
  if (document.fonts) {
    await Promise.race([
      Promise.all([document.fonts.load('800 40px Oxanium'), document.fonts.load('600 24px Oxanium')]),
      new Promise((r) => setTimeout(r, 1500)),
    ]).catch(() => undefined);
  }
  progress(0.2, 'FORGING MATERIALS');
  await nextFrame();
  initBotMaterials();

  progress(0.4, 'BUILDING SCENE');
  await nextFrame();
  const router = new SceneRouter(gl);
  const loop = new GameLoop({
    update: (dt) => router.update(dt),
    render: (alpha, dt) => {
      setBotTime(loop.simTime + alpha / 60);
      router.render(alpha, dt);
      gl.render(dt);
    },
  });
  router.loop = loop;
  const api = installBB(router, gl, loop);
  window.__bb = api;

  const opts = allParams();
  const start = param('scene') ?? 'arena';
  progress(0.6, 'COMPILING SHADERS');
  await nextFrame();
  await router.goto(start, opts);
  const tsc = paramNum('timescale', 1);
  loop.timeScale = tsc;

  progress(0.9, 'WARMING UP');
  // render a couple of frames behind the loading screen so the first visible frame is hitch-free
  loop.start();
  await api.frames(3);
  api.ready = true;
  progress(1, 'READY');
  $('loading')?.classList.add('done');
  setTimeout(() => $('loading')?.remove(), 700);
  void botGlobals;
}

boot().catch((e) => {
  console.error('BATTLEBOTS boot failed', e);
  const t = $('loading-text');
  if (t) t.textContent = 'FAILED TO START: ' + String(e);
});
