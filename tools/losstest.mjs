// Forces each loss condition and walks the match flow to the end; prints method, phases and console errors.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.SHOTS_PORT ?? 5199);
const BASE = `http://localhost:${PORT}/`;
const serverUp = async () => { try { return (await fetch(BASE)).ok; } catch { return false; } };
let server = null;
if (!(await serverUp())) { server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); for (let i = 0; i < 80 && !(await serverUp()); i++) await new Promise((r) => setTimeout(r, 250)); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
const errors = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver/.test(t)) errors.push(m.type() + ': ' + t); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack ?? '')));
await page.goto(`${BASE}?scene=fight&quality=low&difficulty=3`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 90000 });
const cases = [
  ['KO_HEAD', "__bb.forceDetach(1,'head')"],
  ['KO_ARMS', "__bb.forceDetach(1,'armL'); __bb.forceDetach(1,'armR')"],
  ['KO_LEGS', "__bb.forceDetach(1,'legL'); __bb.forceDetach(1,'legR')"],
  ['CORE_COLLAPSE', "__bb.damage(1,'core',9999)"],
  ['CHEST_EXPLODED', "__bb.damage(1,'chest',9999)"],
  ['DECISION', "__bb.scene().world.time = 89.9"],
  ['PLAYER_LOSES', "__bb.forceDetach(0,'head')"],
];
for (const [name, js] of cases) {
  await page.evaluate(async () => { await window.__bb.goto('fight', { a: 'kodiak', b: 'zephyr', seed: '4', difficulty: '3', theme: 'neon' }); window.__bb.setTimeScale(0); window.__bb.skipTo('fight'); });
  await page.evaluate((j) => { window.__bb.step(30); eval(j); }, js);
  const phases = [];
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => window.__bb.step(60));
    const d = await page.evaluate(() => window.__bb.getState().details);
    if (!phases.includes(d.phase)) phases.push(d.phase);
    if (d.phase === 'done') { console.log(name, JSON.stringify(d.outcome), phases.join('>'), JSON.stringify(d.result)); break; }
    if (i === 39) console.log(name, 'DID NOT FINISH', phases.join('>'), JSON.stringify(d.outcome));
  }
}
if (errors.length) console.log('ERRORS:\n' + errors.slice(0, 12).join('\n')); else console.log('no console errors');
await browser.close();
if (server) server.kill();
