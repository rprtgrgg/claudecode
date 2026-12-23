import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 915, h: 412 });
await p.setViewport({ width: 915, height: 412, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
await p.evaluate(() => { localStorage.setItem('bsnow_char', 'migs'); localStorage.removeItem('bsnow_wallet'); });
await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden && window.__game.showcase.ch, { timeout: 60000 });
await sleep(800);
await p.click('#storeBtn'); await sleep(800);
const canesBefore = await p.$eval('#storeCanes', (e) => e.textContent);
const tab = (c) => p.evaluate((c) => document.querySelector(`#storeTabs button[data-cat="${c}"]`).click(), c);
const tryIt = (id) => p.evaluate((id) => document.querySelector(`#storeItems button[data-try="${id}"]`).click(), id);
const shot = (n) => p.screenshot({ path: `shots/try-${n}.png` });
// a cape: shows on the character, turns, not bought
await tab('cape'); await tryIt('red'); await sleep(1500);
let st = await p.evaluate(() => ({ t: __game.tryOn, cape: __game.showcase.ch.capeRoot?.visible, y: __game.showcase.ch.holder.rotation.y }));
check('trying the red cape puts it on', st.t?.id === 'red' && st.cape === true, JSON.stringify(st));
await sleep(1500);
const y2 = await p.evaluate(() => __game.showcase.ch.holder.rotation.y);
check('the character turns while you look', Math.abs(y2 - st.y) > 0.2, `${st.y.toFixed(2)} -> ${y2.toFixed(2)}`);
await shot('cape');
check('the button says Trying', await p.evaluate(() => document.querySelector('#storeItems button[data-try="red"]').textContent === 'Trying'));
// a hat
await tab('hat'); const hatId = await p.evaluate(() => document.querySelector('#storeItems button[data-try]').dataset.try);
await tryIt(hatId); await sleep(2000);
st = await p.evaluate(() => ({ hat: __game.showcase.ch.hatId, cape: __game.showcase.ch.capeRoot?.visible }));
check('trying a hat swaps from the cape to the hat', st.hat === hatId && st.cape === false, JSON.stringify(st));
await shot('hat');
// gear: the slingshot does a throw and a ball flies
await tab('gear'); await tryIt('sling');
let flew = false;
for (let i = 0; i < 12 && !flew; i++) { await sleep(500); flew = await p.evaluate(() => __game.demoBalls.length > 0); if (flew) await shot('sling'); }
check('trying the slingshot shows a throw with a flying snowball', flew);
st = await p.evaluate(() => __game.showcase.ch.gearId); check('the slingshot is in hand', st === 'sling', st);
// a splat: the ball lands and splats
await tab('splat'); await tryIt('confetti'); flew = false;
for (let i = 0; i < 12 && !flew; i++) { await sleep(500); flew = await p.evaluate(() => __game.demoBalls.length > 0); }
await sleep(1200); await shot('confetti');
check('trying confetti throws a ball', flew);
// buying stays separate: nothing was bought
check('trying costs nothing', canesBefore === await p.$eval('#storeCanes', (e) => e.textContent));
// leaving the store puts your own look back
await p.click('#storeBack'); await sleep(1200);
st = await p.evaluate(() => ({ t: __game.tryOn, gear: __game.showcase.ch.gearId, hat: __game.showcase.ch.hatId, cape: __game.showcase.ch.capeRoot?.visible, y: __game.showcase.ch.holder.rotation.y }));
check('leaving the Store puts your own look back', !st.t && st.gear === 'hands' && st.hat === 'none' && st.cape === false && st.y === 0, JSON.stringify(st));
const errs = p.errorsSeen.filter((e) => !e.includes('ERR_FAILED') && !e.includes('blob:'));
check('no page errors', errs.length === 0, errs.join(' | '));
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
