import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await sleep(1500);
await p.screenshot({ path: 'shots/v7-home.png' });
check('a new player starts with 100 candy canes', (await p.$eval('#canes', (e) => e.textContent)) === '100');
// the store: buy a Santa hat and wear it
await p.click('#storeBtn'); await sleep(800);
await p.screenshot({ path: 'shots/v7-store.png' });
await p.evaluate(() => [...document.querySelectorAll('#storeTabs button')].find((x) => x.textContent === 'Hats').click());
await sleep(300);
await p.evaluate(() => document.querySelector('#storeItems [data-buy="beanie"]').click());
await sleep(1800);
const after = await p.evaluate(() => ({ canes: document.getElementById('storeCanes').textContent, using: [...document.querySelectorAll('#storeItems .item.on b')].map((x) => x.textContent) }));
check('buying the Bobble Beanie costs 100 and puts it on (plus 20 for the Shopper badge)', after.canes === '20' && after.using.includes('Bobble Beanie'), JSON.stringify(after));
await p.screenshot({ path: 'shots/v7-store-hat.png' });
// get rich for testing, then buy the blaster
await p.evaluate(() => { localStorage.setItem('bsnow_canes', '5000'); });
await p.evaluate(() => [...document.querySelectorAll('#storeTabs button')].find((x) => x.textContent === 'Gear').click());
await sleep(200);
await p.evaluate(() => document.querySelector('#storeItems [data-buy="blaster"]').click());
await sleep(1500);
await p.screenshot({ path: 'shots/v7-store-blaster.png' });
for (const [cat, id] of [['Hats', 'santa'], ['Snowballs', 'fire'], ['Splats', 'lightning'], ['Trails', 'rainbow']]) {
  await p.evaluate((c) => [...document.querySelectorAll('#storeTabs button')].find((x) => x.textContent === c).click(), cat);
  await sleep(150);
  await p.evaluate((i) => document.querySelector(`#storeItems [data-buy="${i}"]`).click(), id);
  await sleep(150);
}
const ld = await p.evaluate(() => JSON.parse(localStorage.getItem('bsnow_equip')));
check('the gear and looks you buy are used', ld.gear === 'blaster' && ld.hat === 'santa' && ld.ball === 'fire' && ld.splat === 'lightning' && ld.trail === 'rainbow', JSON.stringify(ld));
await p.click('#storeBack'); await sleep(300);
// pick a map
await p.click('#mapBtn'); await sleep(400);
await p.screenshot({ path: 'shots/v7-maps.png' });
await p.evaluate(() => document.querySelector('#mapList [data-map="castle"]').click());
await sleep(1500);
await p.screenshot({ path: 'shots/v7-home-castle.png' });
check('the map picker sets the map', (await p.$eval('#mapName', (e) => e.textContent)) === 'Night Castle');
await p.click('#practice'); await sleep(4200);
check('the game is on the chosen map', await p.evaluate(() => __game.match.map === 'castle'));
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.nextPu = Infinity; m.me.x = 0; m.me.z = 12; m.me.yaw = 0; m.me.pitch = -0.05; m.me.safeUntil = m.now() + 1e6;
  const en = [...m.players.values()].filter((q) => q.bot && q.team !== m.me.team); en.forEach((q, i) => { q.x = -2 + i * 2; q.z = 7; q.yaw = Math.PI; q.hp = 15; }); });
await sleep(1500);
// fire the blaster at an enemy
const c0 = await p.evaluate(() => Number(document.getElementById('canes').textContent));
await p.evaluate(() => { const c = __game.camera.position, me = __game.match.me; me.yaw = Math.atan2(-(0 - c.x), -(7 - c.z)); me.pitch = Math.atan2(1.0 - c.y, Math.hypot(0 - c.x, 7 - c.z)); });
await sleep(400);
await p.evaluate(() => { __game.startThrow(); });
await sleep(150);
await p.screenshot({ path: 'shots/v7-blaster.png' });
await sleep(1200);
await p.evaluate(() => __game.releaseThrow());
await sleep(800);
const st = await p.evaluate(() => ({ ammo: __game.match.me.ammo, kos: __game.match.me.kos, canes: Number(document.getElementById('canes').textContent) }));
check('holding THROW with the blaster fires several shots and splats earn candy canes', st.ammo <= 3 && (st.kos === 0 || st.canes > c0), JSON.stringify({ ...st, c0 }));
await p.screenshot({ path: 'shots/v7-castle-game.png' });
const errs = [...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED')), ...(await p.evaluate(() => __game.errors))];
check('no errors on the page', errs.length === 0, errs.slice(0, 3).join(' || '));
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
