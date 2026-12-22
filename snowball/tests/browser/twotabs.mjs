// Two phones in one game (through the browser's own tab channel instead of the internet relay).
import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
const A = await open(b, '?tabs&lowgfx&view=1#debug');
const B = await open(b, '?tabs&lowgfx&view=1#debug');
// music off: two tabs of software 3D and music in one test browser are too slow for the timing checks (a real phone runs one)
await A.evaluate(() => localStorage.setItem('bsnow_music', '0')); await A.reload(); await B.reload(); await A.waitForFunction(() => window.__game); await B.waitForFunction(() => window.__game); A.errorsSeen.length = 0; B.errorsSeen.length = 0;
await A.$eval('#name', (e) => (e.value = 'Test Player 1'));
await A.click('#host');
await A.waitForFunction(() => !document.getElementById('lobby').hidden);
const code = await A.$eval('#lobbyCode', (e) => e.textContent);
check('starting a game shows a 4-letter code', /^[A-Z]{4}$/.test(code), code);
await B.$eval('#name', (e) => (e.value = 'Test Player 2'));
await B.type('#code', code);
await B.click('#join');
await sleep(4000);
const red = await A.$eval('#redList', (e) => e.textContent), blue = await A.$eval('#blueList', (e) => e.textContent);
const startTxt = await A.$eval('#startMatch', (e) => e.textContent);
check('the friend shows up on the other team and Start unlocks', red.includes('Test Player 1') && blue.includes('Test Player 2') && startTxt.includes('2 players'), `${red} | ${blue} | ${startTxt}`);
await A.screenshot({ path: '/home/user/chrome/shots/lobby.png' });
await B.click('#switchTeam'); await sleep(1500);
const red2 = await A.$eval('#redList', (e) => e.textContent);
check('switching team shows on the other phone', red2.includes('Test Player 2'), red2);
await B.click('#switchTeam'); await sleep(1500);
check('switching back works', (await A.$eval('#blueList', (e) => e.textContent)).includes('Test Player 2'));
check('the friend sees they are in', (await B.$eval('#lobbyHint', (e) => e.textContent)).includes('in!'));
await A.click('#startMatch');
await sleep(3500);
await Promise.all([A, B].map((p) => p.waitForFunction(() => __game.match.state === 'play', { timeout: 15000 }).catch(() => {})));
const st = await Promise.all([A, B].map((p) => p.evaluate(() => __game.match.state)));
check('both phones start the fight together', st.every((s) => s === 'play'), st.join(','));
// stand 9 m apart in the open; A turns to face B and aims so a quick tap lands on B's body
await B.evaluate(() => { const m = __game.match.me; m.x = 12; m.z = -6; });
await sleep(400);
await A.evaluate(() => { const m = __game.match.me; m.x = 12; m.z = 3; m.yaw = 0; });
await sleep(400);
const aim = await A.evaluate(() => { // point the crosshair at the friend's chest
  const m = __game.match, me = m.me, f = [...m.players.values()].find((p) => p.pid !== m.pid);
  me.yaw = Math.atan2(-(f.x - me.x), -(f.z - me.z)); me.pitch = Math.atan2(1.0 - 1.5, Math.hypot(f.x - me.x, f.z - me.z));
  return { yaw: me.yaw, pitch: me.pitch };
});
check('there is an aim that hits the friend', !!aim, JSON.stringify(aim));
const box = await A.$eval('#throw', (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
await A.screenshot({ path: '/home/user/chrome/shots/tabA-aim.png' });
await B.evaluate(() => { window.__arrows = 0; new MutationObserver(() => { window.__arrows = Math.max(window.__arrows, document.querySelectorAll('.hitfrom').length); }).observe(document.getElementById('hitDirs'), { childList: true }); });
await A.evaluate(() => { __game.startThrow(); __game.releaseThrow(); }); // a quick tap (the button itself is tested in the practice test)
await sleep(1500);
if (process.env.DBG) {
  console.log('A', JSON.stringify(await A.evaluate(() => ({ ammo: __game.match.me.ammo, me: [__game.match.me.x, __game.match.me.z, __game.match.me.yaw, __game.match.me.pitch], balls: [...__game.match.balls.values()].map((b) => ({ o: b.o, v: b.v, done: b.done, t0: b.t0 })), now: __game.match.now() }))));
  console.log('B', JSON.stringify(await B.evaluate(() => ({ me: [__game.match.me.x, __game.match.me.z, __game.match.me.alive, __game.match.me.safeUntil, __game.match.me.crouch], judge: [...__game.match.judge], balls: [...__game.match.balls.values()].map((b) => ({ owner: b.owner, done: b.done, last: b.last, t0: b.t0, splat: b.splat })), now: __game.match.now() }))));
}
const hpB = await B.evaluate(() => __game.match.me.hp);
const seenByA = await A.evaluate(() => [...__game.match.players.values()].find((p) => p.pid !== __game.match.pid).hp);
const pop = await A.$eval('#pop', (e) => e.textContent);
check('the friend gets hit, and both phones agree on the health', hpB === 66 && seenByA === 66, `B says ${hpB}, A sees ${seenByA}, A pop "${pop}"`);
await B.screenshot({ path: '/home/user/chrome/shots/tabB-hit.png' });
const frost = await B.$eval('#frost', (e) => Number(e.style.opacity));
const dirs = await B.evaluate(() => window.__arrows);
check('the friend\u2019s screen frosts over and shows where it came from', frost > 0.15 && dirs >= 1, `frost ${frost} arrows ${dirs}`);
// keep hitting until B is splatted, then B comes back
let ko = false;
const log = [];
for (let i = 0; i < 12 && !ko; i++) {
  await A.evaluate(() => { __game.match.me.ammo = 5; });
  await B.evaluate(() => { const m = __game.match.me; if (m.alive) { m.x = 12; m.z = -6; m.crouch = false; } });
  await sleep(450);
  await A.evaluate(() => { __game.startThrow(); __game.releaseThrow(); });
  await sleep(1300);
  ko = await B.evaluate(() => !__game.match.me.alive);
  log.push(await B.evaluate(() => { const m = __game.match; const last = [...m.balls.values()].pop(); return `${m.me.hp}:${last?.splat ? 'missed' : 'ok'}@${m.me.x},${m.me.z}`; }));
}
console.log('throws:', log.join(' '));
const outShown = await B.$eval('#out', (e) => !e.hidden);
check('enough hits splat the friend; they see the SPLAT screen', ko && outShown);
const kos = await A.evaluate(() => __game.match.me.kos);
check('the thrower scores a splat', kos === 1, `kos ${kos}`);
await B.screenshot({ path: '/home/user/chrome/shots/tabB-out.png' });
await sleep(3800);
const back = await B.evaluate(() => ({ alive: __game.match.me.alive, hp: __game.match.me.hp }));
const backA = await A.evaluate(() => [...__game.match.players.values()].find((p) => p.pid !== __game.match.pid).alive);
check('the friend comes back a few seconds later, on both screens', back.alive && back.hp === 100 && backA, JSON.stringify(back));
// end the game early by moving the clock
await A.evaluate(() => { __game.match.offset += 200000; });
await sleep(5000);
const endA = await A.$eval('#endTitle', (e) => e.textContent), endB = await B.$eval('#endTitle', (e) => e.textContent);
check('time up: both see the team result', endA === 'Your team wins!' && endB === 'Red team wins!', `${endA} | ${endB}`);
await A.screenshot({ path: '/home/user/chrome/shots/tabA-end.png' });
const errs = [...A.errorsSeen, ...B.errorsSeen].filter((e) => !e.includes('ERR_FAILED'));
check('no errors on either phone', errs.length === 0, errs.slice(0, 3).join(' || '));
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
