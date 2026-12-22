import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.evaluate(() => { localStorage.setItem('bsnow_canes', '5000'); });
await p.click('#storeBtn'); await sleep(800);
for (const [cat, id] of [['Outfits', 'royal'], ['Scarves', 'candy'], ['Capes', 'gold'], ['Hats', 'santa']]) {
  await p.evaluate((c) => [...document.querySelectorAll('#storeTabs button')].find((x) => x.textContent === c).click(), cat);
  await sleep(150);
  await p.evaluate((i) => document.querySelector(`#storeItems [data-buy="${i}"]`).click(), id);
  await sleep(150);
}
await p.evaluate(() => [...document.querySelectorAll('#storeTabs button')].find((x) => x.textContent === 'Outfits').click());
await sleep(1500);
await p.screenshot({ path: 'shots/v7c-outfit.png' });
await p.click('#storeBack'); await sleep(300); await p.click('#nextChar'); await p.click('#nextChar'); await sleep(2000);
await p.screenshot({ path: 'shots/v7c-outfit2.png' });
console.log(JSON.stringify(await p.evaluate(() => [...__game.errors])));
await b.close();
