// Sanity check of the cup data: every opponent build is valid, not overloaded and respects `requires`. Prints a power table.
import { createServer } from 'vite';
const s = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { CUPS } = await s.ssrLoadModule('/src/meta/cups.ts');
const { deriveStats } = await s.ssrLoadModule('/src/bots/data/stats.ts');
const { buildFromMaker } = await s.ssrLoadModule('/src/bots/data/parts.ts');
const row = (n, b) => {
  const d = deriveStats(b);
  return `${n.padEnd(20)} HP ${String(Math.round(d.totalHP)).padStart(5)} mass ${String(Math.round(d.mass)).padStart(4)} armor ${d.armor.toFixed(2)} pow ${Math.round(d.power).toString().padStart(3)} spd ${d.speed.toFixed(2)} ${d.warnings.length ? 'WARN ' + d.warnings.join('; ') : ''}`;
};
console.log(row('PLAYER scrapyard', buildFromMaker('scrapyard')));
for (const c of CUPS) {
  console.log(`-- ${c.name} (base ${c.base})`);
  for (const o of c.fights) console.log(row(`${o.name} d${o.difficulty}`, o.build));
}
await s.close();
