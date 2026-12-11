// node tools/evalpage.mjs "query" "js expression (async ok)" [--steps N]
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
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver/.test(t)) errors.push(t); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${BASE}?${process.argv[2]}&quality=low`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 90000 });
const r = await page.evaluate(`(async () => { ${process.argv[3]} })()`);
console.log(typeof r === 'string' ? r : JSON.stringify(r, null, 1));
if (errors.length) console.log('ERRORS', errors.slice(0, 4));
await browser.close();
if (server) server.kill();
