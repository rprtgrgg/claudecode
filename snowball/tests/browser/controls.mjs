// Two-finger aiming while holding THROW, thumb-drag aiming on THROW, JUMP, SLIDE and the camera views.
import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
const p = await open(b, '?#debug', { w: 915, h: 412 }); // a typical Android phone held sideways
await p.click('#practice');
await sleep(4000);
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.me.x = 12; m.me.z = 8; m.me.yaw = 0; m.me.pitch = 0; for (const id of ['bot1', 'bot2', 'bot3', 'bot4', 'bot5']) { const q = m.players.get(id); q.x = 10 + (id.at(-1) * 1.4); q.z = 2; q.yaw = Math.PI; } });
await sleep(800);
await p.screenshot({ path: '/home/user/chrome/shots/v2-third.png' });
const cdp = await p.target().createCDPSession();
const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
const at = async (sel) => p.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; });
const thr = await at('#throw');
const get = () => p.evaluate(() => ({ yaw: __game.match.me.yaw, pitch: __game.match.me.pitch, holding: __game.input.throwDown > 0, ammo: __game.match.me.ammo, y: __game.match.me.y, slide: __game.match.me.slide, x: __game.match.me.x, z: __game.match.me.z }));
// 1) hold THROW with one thumb, aim with the other thumb on the right side
let s0 = await get();
await T('touchStart', [{ x: thr.x, y: thr.y, id: 1 }]);
await sleep(150);
await T('touchStart', [{ x: thr.x, y: thr.y, id: 1 }, { x: 560, y: 200, id: 2 }]);
for (let i = 1; i <= 8; i++) { await T('touchMove', [{ x: thr.x, y: thr.y, id: 1 }, { x: 560 - i * 15, y: 200 + i * 3, id: 2 }]); await sleep(25); }
let s1 = await get();
check('two thumbs: holding THROW, the other thumb still turns your aim', s1.holding && Math.abs(s1.yaw - s0.yaw) > 0.4, `yaw ${s0.yaw.toFixed(2)} -> ${s1.yaw.toFixed(2)}, still holding ${s1.holding}`);
await p.screenshot({ path: '/home/user/chrome/shots/v2-aiming.png' });
await T('touchEnd', [{ x: thr.x, y: thr.y, id: 1 }]);
await T('touchEnd', []);
await sleep(200);
let s2 = await get();
check('letting go of THROW throws', s2.ammo === s0.ammo - 1 && !s2.holding, `ammo ${s0.ammo} -> ${s2.ammo}`);
// 2) one thumb: hold THROW and slide the thumb to aim
await sleep(500);
s0 = await get();
await T('touchStart', [{ x: thr.x, y: thr.y, id: 3 }]);
for (let i = 1; i <= 8; i++) { await T('touchMove', [{ x: thr.x - i * 6, y: thr.y - i * 3, id: 3 }]); await sleep(25); }
s1 = await get();
check('one thumb: sliding the thumb on THROW aims while holding', s1.holding && Math.abs(s1.yaw - s0.yaw) > 0.15 && s1.pitch > s0.pitch, `yaw ${s0.yaw.toFixed(2)} -> ${s1.yaw.toFixed(2)}, pitch ${s0.pitch.toFixed(2)} -> ${s1.pitch.toFixed(2)}`);
await T('touchEnd', []);
await sleep(200);
check('...and throws when you let go', (await get()).ammo === s0.ammo - 1);
// 3) JUMP
const j = await at('#jump');
await p.evaluate(() => { __game.match.me.pitch = 0; });
await T('touchStart', [{ x: j.x, y: j.y, id: 4 }]); await T('touchEnd', []);
let top = 0;
for (let i = 0; i < 30; i++) { await sleep(50); top = Math.max(top, (await get()).y); if (i === 2) await p.screenshot({ path: '/home/user/chrome/shots/v2-jump.png' }); }
await sleep(1200);
check('JUMP jumps and lands', top > 0.3 && (await get()).y === 0, `highest ${top.toFixed(2)} m`);
// 4) SLIDE (while pushing the stick forward)
s0 = await get();
const sl = await at('#slideBtn');
await T('touchStart', [{ x: 150, y: 300, id: 5 }]);
await T('touchMove', [{ x: 150, y: 250, id: 5 }]);
await sleep(100);
await T('touchStart', [{ x: 150, y: 250, id: 5 }, { x: sl.x, y: sl.y, id: 6 }]);
await T('touchEnd', [{ x: 150, y: 250, id: 5 }]);
let sliding = false;
for (let i = 0; i < 6; i++) { await sleep(60); sliding = sliding || (await get()).slide; if (i === 2) await p.screenshot({ path: '/home/user/chrome/shots/v2-slide.png' }); }
await T('touchEnd', []);
await sleep(900);
s1 = await get();
check('SLIDE dashes you forward, low', sliding && Math.hypot(s1.x - s0.x, s1.z - s0.z) > 2, `moved ${Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(2)} m`);
// 5) the view button switches to first person and back
const v = await at('#view');
await T('touchStart', [{ x: v.x, y: v.y, id: 7 }]); await T('touchEnd', []);
await sleep(300);
const first = await p.evaluate(() => ({ cam: __game.camera.position.toArray(), me: [__game.match.me.x, __game.match.me.z] }));
await p.screenshot({ path: '/home/user/chrome/shots/v2-first.png' });
await T('touchStart', [{ x: v.x, y: v.y, id: 8 }]); await T('touchEnd', []);
await sleep(300);
const third = await p.evaluate(() => ({ cam: __game.camera.position.toArray(), me: [__game.match.me.x, __game.match.me.z] }));
const dFirst = Math.hypot(first.cam[0] - first.me[0], first.cam[2] - first.me[1]), dThird = Math.hypot(third.cam[0] - third.me[0], third.cam[2] - third.me[1]);
check('the view button switches between your own eyes and behind your player', dFirst < 0.2 && dThird > 1.2, `camera ${dFirst.toFixed(2)} m / ${dThird.toFixed(2)} m from you`);
// 6) in the behind-the-player view, a quick throw at a player straight ahead under the crosshair hits them
await p.evaluate(() => { const m = __game.match; m.me.x = 12; m.me.z = 8; m.me.yaw = 0; m.me.pitch = 0; m.me.ammo = 5; const q = [...m.players.values()].find((x) => x.bot && x.team !== m.me.team); window.__tid = q.pid; window.__pin = setInterval(() => { q.x = 12; q.z = 0; q.y = 0; q.crouch = false; q.slide = false; q.alive = true; }, 5); });
await sleep(600);
for (let i = 0; i < 5; i++) { // point the crosshair at their chest (the camera sits above and behind me)
  await p.evaluate(() => { const c = __game.camera.position, me = __game.match.me; me.yaw = Math.atan2(-(12 - c.x), -(0 - c.z)); me.pitch = Math.atan2(1.0 - c.y, Math.hypot(12 - c.x, c.z)); });
  await sleep(250);
}
const hp0 = await p.evaluate(() => __game.match.players.get(window.__tid).hp);
await p.evaluate(() => { __game.startThrow(); __game.releaseThrow(); });
await sleep(1500);
const hp1 = await p.evaluate(() => __game.match.players.get(window.__tid).hp);
check('behind-the-player view: a quick throw at the crosshair hits a player 8 m ahead', hp1 < hp0, `${hp0} -> ${hp1}`);
// a picture of the wind-up
await p.evaluate(() => { __game.match.me.ammo = 5; __game.startThrow(); });
await sleep(700);
await p.screenshot({ path: '/home/user/chrome/shots/v2-windup.png' });
await p.evaluate(() => { __game.releaseThrow(); clearInterval(window.__pin); });
const errs = [...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED')), ...(await p.evaluate(() => __game.errors))];
check('no errors on the page', errs.length === 0, errs.slice(0, 3).join(' || '));
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
