import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.click('#practice'); await sleep(4200);
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.nextPu = Infinity; m.me.x = 12; m.me.z = 9; m.me.yaw = 0; m.me.pitch = -0.12; m.me.safeUntil = m.now() + 1e6;
  for (const q of m.players.values()) if (q.bot) { q.x = -18; q.z = 18; }
  [['ammo', 9, 3], ['power', 11, 2], ['speed', 13, 2], ['shield', 15, 3], ['heal', 12, -1]].forEach(([k, x, z], i) => m.send({ type: 'pu', id: 'test' + i, kind: k, x, z })); });
await sleep(2500);
check('five power-ups show on the field', await p.evaluate(() => __game.match.pus.size === 5));
await p.screenshot({ path: 'shots/v5-pus.png' });
// walk onto double damage and the shield
await p.evaluate(() => { const m = __game.match; m.me.x = 11; m.me.z = 2.3; });
await sleep(1200);
await p.evaluate(() => { const m = __game.match; m.me.x = 15; m.me.z = 3.3; });
await sleep(1200);
const st = await p.evaluate(() => { const m = __game.match; return { power: m.boosted(m.me, 'power'), shield: m.boosted(m.me, 'shield'), left: m.pus.size, chips: document.querySelectorAll('#boosts li').length }; });
check('walking over power-ups gives them, with a timer on screen for each', st.power && st.shield && st.left === 3 && st.chips === 2, JSON.stringify(st));
await p.evaluate(() => { const m = __game.match; m.me.x = 12; m.me.z = 8; m.me.yaw = 0; });
await sleep(800);
await p.screenshot({ path: 'shots/v5-boosted.png' });
const errs = [...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED')), ...(await p.evaluate(() => __game.errors))];
check('no errors on the page', errs.length === 0, errs.slice(0, 3).join(' || '));
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
