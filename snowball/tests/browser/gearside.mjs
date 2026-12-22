import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 915, h: 412 });
await p.evaluate(() => { localStorage.setItem('bsnow_owner', 'true'); localStorage.setItem('bsnow_char', 'pip'); localStorage.setItem('bsnow_equip', JSON.stringify({ gear: 'blaster' })); });
await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden, { timeout: 60000 });
await sleep(1500);
const shots = [];
for (const [name, demo, eq] of [['blaster-aim', { charge: 0.5, sinceThrow: 0.3 }, 'blaster'], ['blaster-kick', { charge: 0.5, sinceThrow: 0.03 }, 'blaster'], ['sling-pull', { charge: 1, sinceThrow: 9 }, 'sling'], ['sling-rest', { charge: 0, sinceThrow: 9 }, 'sling']]) {
  await p.evaluate((eq) => { localStorage.setItem('bsnow_equip', JSON.stringify({ gear: eq })); }, eq);
  await p.click('#storeBtn'); await p.click('#storeBack');
  await p.evaluate((d) => { window.__demo = d; }, demo);
  await sleep(1500);
  await p.screenshot({ path: `shots/side-${name}.png`, clip: { x: 430, y: 60, width: 330, height: 300 } });
}
await b.close();
