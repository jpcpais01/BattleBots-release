// Shared Playwright helpers for the probe scripts. Dev server port: SHOTS_PORT (default 5199).
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PORT = Number(process.env.SHOTS_PORT ?? 5199);
export const BASE = `http://localhost:${PORT}/`;
export async function open(query = '', w = 480, h = 270, opts = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: !!opts.touch, isMobile: !!opts.mobile, deviceScaleFactor: opts.dpr ?? 1 });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver|swiftshader|SwiftShader/i.test(t)) logs.push(m.type() + ': ' + t); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message + '\n' + (e.stack ?? '').split('\n').slice(0, 4).join('\n')));
  await page.goto(BASE + (query ? '?' + query : ''));
  return { browser, page, logs };
}
export async function ready(page, t = 120000) { await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: t }); }
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
