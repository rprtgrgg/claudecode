import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
const p = await open(b, '?#debug');
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await sleep(1500);
await p.screenshot({ path: '/home/user/chrome/shots/home.png' });
await p.click('#nextChar'); await sleep(1500);
await p.screenshot({ path: '/home/user/chrome/shots/home2.png' });
check('the character picker changes the character', (await p.$eval('#charName', (e) => e.textContent)) === 'Viking');
await p.click('#prevChar'); await sleep(300);
await p.click('#practice');
await sleep(500);
check('practice starts with a countdown', await p.$eval('#hud', (e) => !e.hidden));
await sleep(3300);
const st = await p.evaluate(() => ({ state: __game.match.state, ammo: __game.match.me.ammo, hp: __game.match.me.hp, bots: [...__game.match.players.values()].filter((q) => q.bot).length, teams: __game.match.teamScores && [0, 1].map((t) => __game.match.members(t).length) }));
check('the fight is on with 5 bots (3 v 3) and 5 snowballs', st.state === 'play' && st.bots === 5 && st.ammo === 5, JSON.stringify(st));
await p.screenshot({ path: '/home/user/chrome/shots/start.png' });
// hold THROW with a finger for a long throw: the arc shows, then the ball flies
const box = await p.$eval('#throw', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await p.touchscreen.touchStart(box.x, box.y);
await sleep(600);
const arc = await p.evaluate(() => __game.input.throwDown > 0);
await p.screenshot({ path: '/home/user/chrome/shots/aiming.png' });
await p.touchscreen.touchEnd();
await sleep(120);
const after = await p.evaluate(() => ({ ammo: __game.match.me.ammo, balls: [...__game.match.balls.values()].filter((x) => x.owner === __game.match.pid).length }));
check('holding THROW shows the arc; letting go throws one snowball', arc && after.ammo === 4 && after.balls === 1, JSON.stringify(after));
await p.screenshot({ path: '/home/user/chrome/shots/thrown.png' });
// a quick tap throws too
await p.touchscreen.tap(box.x, box.y);
await sleep(450);
await p.touchscreen.tap(box.x, box.y);
await sleep(150);
check('quick taps throw', (await p.evaluate(() => __game.match.me.ammo)) === 2);
// walk with the left-side stick
const before = await p.evaluate(() => ({ x: __game.match.me.x, z: __game.match.me.z }));
const cdp = await p.target().createCDPSession();
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
await touch('touchStart', [{ x: 150, y: 300, id: 1 }]);
for (let i = 1; i <= 5; i++) { await touch('touchMove', [{ x: 150, y: 300 - i * 10, id: 1 }]); await sleep(30); }
await sleep(900);
await touch('touchEnd', []);
const moved = await p.evaluate(() => ({ x: __game.match.me.x, z: __game.match.me.z }));
check('the left-side stick walks you forward', Math.hypot(moved.x - before.x, moved.z - before.z) > 1.5, `${JSON.stringify(before)} -> ${JSON.stringify(moved)}`);
// drag on the right side to look around
const yaw0 = await p.evaluate(() => __game.match.me.yaw);
await touch('touchStart', [{ x: 600, y: 200, id: 2 }]);
for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: 600 - i * 20, y: 200, id: 2 }]); await sleep(20); }
await touch('touchEnd', []);
await sleep(50);
const yaw1 = await p.evaluate(() => __game.match.me.yaw);
check('dragging on the right turns you', Math.abs(yaw1 - yaw0) > 0.3, `${yaw0.toFixed(2)} -> ${yaw1.toFixed(2)}`);
// make snowballs: hold MAKE
const sc = await p.$eval('#scoop', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await p.evaluate(() => { __game.match.me.ammo = 2; });
await p.touchscreen.touchStart(sc.x, sc.y);
await sleep(2400);
const crouched = await p.evaluate(() => __game.match.me.crouch);
await p.touchscreen.touchEnd();
const ammo2 = await p.evaluate(() => __game.match.me.ammo);
check('holding MAKE crouches and makes snowballs', crouched && ammo2 >= 4, `ammo ${ammo2}`);
// let the bots play for a while, standing in the open
await p.evaluate(() => { const m = __game.match.me; m.x = 0; m.z = 0; });
let fr = 0;
const t0 = Date.now();
const frames0 = await p.evaluate(() => new Promise((r) => { let n = 0; const s = performance.now(); const f = () => { n++; if (performance.now() - s < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
await p.evaluate(() => { window.__botThrows = 0; const m = __game.match; const orig = m.throwBall.bind(m); m.throwBall = (...a) => { const r = orig(...a); if (r.thrown && a[0] !== m.pid) window.__botThrows++; return r; }; });
await sleep(20000);
const s2 = await p.evaluate(() => ({ throws: window.__botThrows, hp: __game.match.me.hp, outs: __game.match.me.outs, alive: __game.match.me.alive, botKos: [...__game.match.players.values()].filter((q) => q.bot).map((q) => q.kos + '/' + q.outs) }));
check('the bots walk around and throw snowballs', s2.throws > 5, JSON.stringify(s2));
await p.screenshot({ path: '/home/user/chrome/shots/bots.png' });
console.log('frames per second in this test browser (software 3D, no graphics chip):', frames0);
// throw at a bot standing in front of me
await p.evaluate(() => { const m = __game.match, me = m.me, b = [...m.players.values()].find((q) => q.bot && q.team !== me.team); window.__tid = b.pid; me.alive = true; me.hp = 100; me.x = 12; me.z = 6; b.x = 12; b.z = -2; b.alive = true; me.yaw = 0; me.pitch = 0; me.ammo = 5; me.safeUntil = m.now() + 4000; __game.botsFrozen = true; m.nextPu = Infinity; m.pus.clear(); for (const q of m.players.values()) q.boost = {}; });
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match, b = m.players.get(window.__tid); b.hp = 100; b.respawnAt = 0; window.__freeze = setInterval(() => { b.x = 12; b.z = -2; b.y = 0; b.slide = false; b.crouch = false; b.alive = true; }, 5); });
for (let i = 0; i < 5; i++) { // point the crosshair at the bot's chest
  await p.evaluate(() => { const c = __game.camera.position, me = __game.match.me; me.yaw = Math.atan2(-(12 - c.x), -(-2 - c.z)); me.pitch = Math.atan2(1.0 - c.y, Math.hypot(12 - c.x, -2 - c.z)); });
  await sleep(250);
}
const hp0 = await p.evaluate(() => __game.match.players.get(window.__tid).hp);
await p.touchscreen.tap(box.x, box.y);
await sleep(1200);
const hpB = await p.evaluate(() => __game.match.players.get(window.__tid).hp);
const pop = await p.$eval('#pop', (e) => e.textContent);
check('my snowball hits a bot 8 m away with a quick throw', hpB < hp0, `bot ${hp0} -> ${hpB}, pop "${pop}"`);
await p.evaluate(() => clearInterval(window.__freeze));
console.log('draw calls per frame:', await p.evaluate(() => __game.renderer.info.render.calls), '| triangles:', await p.evaluate(() => __game.renderer.info.render.triangles));
const errs = [...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED')), ...(await p.evaluate(() => __game.errors))];
check('no errors on the page', errs.length === 0, errs.slice(0, 3).join(' || '));
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
