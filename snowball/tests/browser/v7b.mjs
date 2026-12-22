import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.evaluate(() => { localStorage.setItem('bsnow_canes', '5000'); localStorage.setItem('bsnow_owned', JSON.stringify(['gear.blaster', 'hat.santa', 'gear.sling', 'hat.antlers', 'hat.crown'])); localStorage.setItem('bsnow_equip', JSON.stringify({ gear: 'blaster', hat: 'santa' })); });
await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.click('#storeBtn'); await sleep(2000);
await p.screenshot({ path: 'shots/v7b-store.png' });
for (const [h, g] of [['antlers', 'sling'], ['crown', 'blaster']]) {
  await p.evaluate(([h, g]) => { localStorage.setItem('bsnow_equip', JSON.stringify({ gear: g, hat: h })); }, [h, g]);
  await p.evaluate(() => [...document.querySelectorAll('#storeTabs button')].find((x) => x.textContent === 'Hats').click());
  await p.evaluate((h) => document.querySelector(`#storeItems [data-equip="${h}"]`)?.click(), h === 'antlers' ? 'crown' : 'antlers');
  await p.evaluate((h) => document.querySelector(`#storeItems [data-equip="${h}"]`)?.click(), h);
  await sleep(1500);
  await p.screenshot({ path: `shots/v7b-${h}.png` });
}
await b.close();
