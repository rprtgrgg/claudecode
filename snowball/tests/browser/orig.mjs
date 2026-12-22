import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
for (const n of [5, 6]) {
  while ((await p.$eval('#charName', (e) => e.textContent)) !== ['', '', '', '', '', 'Pip the Snow Kid', 'Yuki the Yeti'][n]) await p.click('#nextChar');
  await sleep(2500);
  await p.screenshot({ path: `shots/orig${n}.png` });
}
console.log(JSON.stringify(await p.evaluate(() => __game.errors)));
await b.close();
