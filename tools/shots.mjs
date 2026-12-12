#!/usr/bin/env node
// Visual review tool: starts the Vite dev server (unless one is already up), drives the game
// through window.__bb with headless Chromium and writes screenshots to tools/shots/.
//
//   node tools/shots.mjs                 # everything
//   node tools/shots.mjs garage arena    # subsets: garage | arena | damage | all
//   node tools/shots.mjs one <name> "<query>" [w h]     # single shot, e.g. "scene=arena&theme=neon&a=talon&b=volta"
//   PRE="window.__bb.detach('arms','L',1)" FRAMES=40 node tools/shots.mjs one x "scene=arena"   # run JS first, then N frames
//   SHOTS_PORT=5199 node tools/shots.mjs
//   Software GL (SwiftShader) is slow (2-4 fps): FPS in the JSON is not representative, draw calls / triangles are.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
const PORT = Number(process.env.SHOTS_PORT ?? 5199);
const BASE = `http://localhost:${PORT}/`;
const W = Number(process.env.SHOTS_W ?? 1280);
const H = Number(process.env.SHOTS_H ?? 720);
const argv = process.argv.slice(2);
const want = new Set(argv[0] === 'one' ? [] : argv);
const all = want.size === 0 || want.has('all');
const sel = (k) => all || want.has(k);

const MAKERS = ['kodiak', 'zephyr', 'talon', 'volta', 'aegis', 'scrapyard'];

async function serverUp() {
  try {
    const r = await fetch(BASE);
    return r.ok;
  } catch {
    return false;
  }
}

let server = null;
async function ensureServer() {
  if (await serverUp()) return;
  server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore', detached: false });
  for (let i = 0; i < 80; i++) {
    if (await serverUp()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('vite did not start');
}

const logs = [];
async function shot(browser, name, query, opts = {}) {
  const page = await browser.newPage({ viewport: { width: opts.w ?? W, height: opts.h ?? H }, deviceScaleFactor: 1 });
  page.on('console', (m) => {
    const t = m.type();
    if (t === 'error' || t === 'warning') logs.push(`[${name}] ${t}: ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[${name}] pageerror: ${e.message}`));
  const url = `${BASE}?${query}&dynres=0&dpr=1`;
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 120000 });
  if (opts.pre) await page.evaluate(opts.pre);
  await page.evaluate((n) => window.__bb.frames(n), opts.frames ?? 6);
  await new Promise((r) => setTimeout(r, opts.wait ?? 300));
  const file = join(out, `${name}.png`);
  await page.screenshot({ path: file });
  const st = await page.evaluate(() => {
    const s = window.__bb.getState();
    s.measured = window.__bb.measureDrawCalls();
    return s;
  });
  console.log(`${name}: ${Date.now() - t0} ms  calls ${JSON.stringify(st.measured)} tris ${JSON.stringify(st.triangles)} fps ${st.fps} ${JSON.stringify(st.details ?? {}).slice(0, 160)}`);
  writeFileSync(join(out, `${name}.json`), JSON.stringify(st, null, 2));
  await page.close();
}

(async () => {
  await ensureServer();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    if (argv[0] === 'one') {
      // node tools/shots.mjs one <name> "<query>" [w h]
      await shot(browser, argv[1], argv[2], { ...(argv[3] ? { w: Number(argv[3]), h: Number(argv[4]) } : {}), ...(process.env.PRE ? { pre: process.env.PRE, frames: Number(process.env.FRAMES || 30) } : {}) });
      return;
    }
    if (sel('garage')) for (const m of MAKERS) await shot(browser, `garage_${m}`, `scene=garage&build=${m}&quality=high`);
    if (sel('arena')) {
      const pairs = [['kodiak', 'zephyr'], ['talon', 'volta'], ['aegis', 'scrapyard']];
      for (const [a, b] of pairs) await shot(browser, `arena_${a}_${b}`, `scene=arena&a=${a}&b=${b}&quality=high`);
    }
    if (sel('damage')) {
      await shot(browser, 'damage_garage_kodiak_08', 'scene=garage&build=kodiak&damage=0.8&quality=high');
      await shot(browser, 'damage_garage_zephyr_05', 'scene=garage&build=zephyr&damage=0.5&quality=high');
      await shot(browser, 'damage_arena_08', 'scene=arena&a=talon&b=aegis&damage=0.8&quality=high');
    }
    if (sel('phone')) await shot(browser, 'phone_arena', 'scene=arena&quality=low', { w: 844, h: 390 });
  } finally {
    await browser.close();
    if (server) server.kill();
    writeFileSync(join(out, 'console.log'), logs.join('\n'));
    console.log(logs.length ? `\nconsole issues (${logs.length}):\n` + logs.join('\n') : '\nconsole clean');
  }
})().catch((e) => {
  console.error(e);
  if (server) server.kill();
  process.exit(1);
});
