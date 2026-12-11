#!/usr/bin/env node
// Contact-sheet capture: steps the sim deterministically and tiles N frames into one PNG (tools/shots/<name>.png).
//
//   node tools/sheet.mjs <name> "<query>" [--pre "js"] [--each "js run before every capture"] [--n 12] [--step 2]
//        [--w 560] [--h 315] [--cols 4] [--cam side|close|a|b|front|top|feet] [--crop x,y,w,h]
//
// The page is frozen with setTimeScale(0) and advanced with __bb.step(); `--pre` runs once after load (e.g.
// "__bb.scene().play(0,'jab')"); `--each` runs before each capture with `i` in scope.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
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

const args = process.argv.slice(2);
const name = args[0];
const query = args[1] ?? 'scene=lab';
const opt = (k, d) => {
  const i = args.indexOf('--' + k);
  return i >= 0 ? args[i + 1] : d;
};
const N = Number(opt('n', 12));
const STEP = Number(opt('step', 2));
const W = Number(opt('w', 560));
const H = Number(opt('h', 315));
const COLS = Number(opt('cols', 4));
const PRE = opt('pre', '');
const EACH = opt('each', '');
const CAM = opt('cam', '');
const CROP = opt('crop', '');
const QUALITY = opt('quality', 'low');

async function serverUp() {
  try {
    return (await fetch(BASE)).ok;
  } catch {
    return false;
  }
}
let server = null;
async function ensureServer() {
  if (await serverUp()) return;
  server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    if (await serverUp()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('vite did not start');
}

(async () => {
  await ensureServer();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const logs = [];
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    page.on('console', (m) => {
      if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text()))) logs.push(`${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => logs.push('pageerror: ' + e.message + '\n' + (e.stack ?? '')));
    await page.goto(`${BASE}?${query}&dynres=0&dpr=1&quality=${QUALITY}&preserve=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 180000 });
    await page.evaluate(() => window.__bb.setTimeScale(0));
    if (CAM) await page.evaluate((c) => window.__bb.scene().setCam(c), CAM);
    if (PRE) await page.evaluate(PRE);
    const dir = join(out, `_${name}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (let i = 0; i < N; i++) {
      if (i > 0 || opt('first', '') === 'step') await page.evaluate((n) => window.__bb.step(n), STEP);
      else await page.evaluate(() => window.__bb.step(0));
      if (EACH) await page.evaluate(`(async()=>{const i=${i};${EACH}})()`);
      await page.evaluate(() => window.__bb.frames(2));
      const f = join(dir, `f${String(i).padStart(3, '0')}.png`);
      await page.screenshot({ path: f });
    }
    const py = spawnSync('python3', ['-I', join(root, 'tools', 'montage.py'), dir, join(out, `${name}.png`), String(COLS), CROP, String(STEP)], { stdio: 'inherit' });
    if (py.status !== 0) throw new Error('montage failed');
    console.log('wrote', join(out, `${name}.png`));
  } finally {
    await browser.close();
    if (server) server.kill();
    if (logs.length) console.log('console issues:\n' + logs.join('\n'));
  }
})().catch((e) => {
  console.error(e);
  if (server) server.kill();
  process.exit(1);
});
