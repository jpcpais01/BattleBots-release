// Close-up contact sheet of one attack on a passive dummy: node tools/movesheet.mjs <name> "<query>" --btn heavy [--fwd 0.9] [--n 12] [--every 3] [--start 6] [--who 0]
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', 'shots');
mkdirSync(out, { recursive: true });
const PORT = Number(process.env.SHOTS_PORT ?? 5199);
const BASE = `http://localhost:${PORT}/`;
const args = process.argv.slice(2);
const name = args[0];
const query = args[1] ?? 'a=kodiak&b=zephyr';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const BTN = opt('btn', 'jab'), FWD = Number(opt('fwd', 0)), SIDE = Number(opt('side', 0)), N = Number(opt('n', 12)), EVERY = Number(opt('every', 3)), START = Number(opt('start', 4));
const WHO = Number(opt('who', 0)), COLS = Number(opt('cols', 4)), W = Number(opt('w', 1000)), H = Number(opt('h', 470));
const CROP = opt('crop', '180,90,640,330'), SCALE = opt('scale', '0.62'), BLOCK = opt('block', '0'), PREJS = opt('pre', '');
const serverUp = async () => { try { return (await fetch(BASE)).ok; } catch { return false; } };
let server = null;
if (!(await serverUp())) { server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: 'ignore' }); for (let i = 0; i < 80 && !(await serverUp()); i++) await new Promise((r) => setTimeout(r, 250)); }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|ReadPixels|GL Driver/.test(t)) errors.push(t); });
page.on('pageerror', (e) => errors.push(e.message + '\n' + (e.stack ?? '')));
await page.goto(`${BASE}?scene=fight&seed=2&quality=low&difficulty=1&${query}`);
await page.waitForFunction(() => window.__bb && window.__bb.ready, null, { timeout: 90000 });
await page.evaluate(() => window.__bb.setTimeScale(0));
await page.evaluate(() => { __bb.skipTo('fight'); const s = __bb.scene(); s.ai[1].paused = true; s.ai[0] && (s.ai[0].paused = true); s.hud.setPhaseVisible(false); s.controls.setVisible(false); });
if (PREJS) await page.evaluate(PREJS);
await page.evaluate((n) => __bb.step(n), 40);
const key = { jab: 'pressJab', heavy: 'pressHeavy', kick: 'pressKick', special: 'pressSpecial', dodge: 'pressDodge' }[BTN];
const files = [];
await page.evaluate(([who, key, fwd, side, block]) => { const s = __bb.scene(); const i = s.fighters[who].input; if (key) { i.fwd = fwd; i.side = side; i[key] = true; } if (block === '1') i.block = true; }, [WHO, key, FWD, SIDE, BLOCK]);
await page.evaluate(() => { const s = __bb.scene(); window.__keep = s.fighters; });
for (let k = 0; k < N; k++) {
  await page.evaluate((n) => __bb.step(n), k === 0 ? START : EVERY);
  await page.evaluate(([who, fwd, side]) => { const i = __bb.scene().fighters[who].input; i.fwd = fwd; i.side = side; }, [WHO, FWD, SIDE]);
  const f = join(out, `${name}_${String(k).padStart(2, '0')}.png`);
  await page.screenshot({ path: f });
  files.push(f);
}
if (errors.length) console.log('ERRORS:', errors.slice(0, 5).join('\n'));
await browser.close();
if (server) server.kill();
const [cx, cy, cw, ch] = CROP.split(',').map(Number);
spawnSync('python3', ['-c', `
import sys
from PIL import Image, ImageDraw
files = ${JSON.stringify(files)}
cx,cy,cw,ch=${cx},${cy},${cw},${ch}
imgs=[Image.open(f).convert('RGB').crop((cx,cy,cx+cw,cy+ch)) for f in files]
s=${SCALE}
imgs=[im.resize((int(im.width*s),int(im.height*s))) for im in imgs]
w,h=imgs[0].size; cols=${COLS}; rows=(len(imgs)+cols-1)//cols
sheet=Image.new('RGB',(cols*w,rows*h)); d=ImageDraw.Draw(sheet)
for i,im in enumerate(imgs):
    x,y=(i%cols)*w,(i//cols)*h; sheet.paste(im,(x,y)); d.text((x+4,y+3),'%d ms'%int((${START}+i*${EVERY}-${EVERY}*(1 if i>0 else 0))*1000/60) if False else 't+%d'%(i*${EVERY}+${START}),fill=(255,220,90))
sheet.save(${JSON.stringify(join(out, name + '_sheet.png'))})
`]);
