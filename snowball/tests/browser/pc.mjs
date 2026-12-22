// A computer: mouse and keyboard, no touch screen.
import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 1024, h: 576, touch: false });
check('the page knows it is on a computer', await p.evaluate(() => document.body.classList.contains('pc')));
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.click('#practice');
await sleep(4200);
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.me.x = 12; m.me.z = 8; m.me.yaw = 0; m.me.pitch = 0; m.me.safeUntil = m.now() + 1e6; });
const lockedNow = await p.evaluate(() => document.pointerLockElement === document.querySelector('canvas'));
console.log('pointer locked after Play click:', lockedNow);
await p.screenshot({ path: 'shots/pc-start.png' });
if (!lockedNow) { // click the note to grab the mouse
  const noteShown = await p.$eval('#lockNote', (e) => !e.hidden);
  check('a note asks to click to aim with the mouse', noteShown);
  await p.mouse.click(640, 300);
  await sleep(500);
}
const lk = await p.evaluate(() => document.pointerLockElement === document.querySelector('canvas'));
check('clicking grabs the mouse', lk);
check('the note goes away once the mouse is grabbed', await p.$eval('#lockNote', (e) => e.hidden));
const get = () => p.evaluate(() => { const m = __game.match.me; return { yaw: m.yaw, pitch: m.pitch, x: m.x, z: m.z, y: m.y, ammo: m.ammo, crouch: m.crouch, slide: m.slide, scoop: __game.input.scoopDown > 0, throwing: __game.input.throwDown > 0 }; });
// moving the mouse turns the view (no button held)
const s0 = await get();
// (the test browser can't send real mouse motion while the mouse is grabbed, so send what a real mouse sends)
await p.evaluate(() => { const c = document.querySelector('canvas'); for (let i = 0; i < 8; i++) c.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', pointerId: 1, movementX: -12, movementY: -4 })); });
await sleep(1200);
const s1 = await get();
check('moving the mouse left turns you left and up looks up', s1.yaw - s0.yaw > 0.1 && s1.pitch > s0.pitch, `yaw ${s0.yaw.toFixed(2)} -> ${s1.yaw.toFixed(2)}, pitch ${s0.pitch.toFixed(2)} -> ${s1.pitch.toFixed(2)}`);
// hold left click to throw
await p.mouse.down({ button: 'left' }); await sleep(400);
const h = await get();
await p.mouse.up({ button: 'left' }); await sleep(200);
const t = await get();
check('holding left click aims, letting go throws', h.throwing && t.ammo === s0.ammo - 1, `ammo ${s0.ammo} -> ${t.ammo}`);
// keys
await p.keyboard.down('KeyW'); await sleep(900); await p.keyboard.up('KeyW');
const w = await get();
check('W walks forward', Math.hypot(w.x - t.x, w.z - t.z) > 1, `${Math.hypot(w.x - t.x, w.z - t.z).toFixed(2)} m`);
await p.keyboard.press('Space');
let top = 0; for (let i = 0; i < 30; i++) { top = Math.max(top, (await get()).y); await sleep(60); }
check('Space jumps', top > 0.3, `highest ${top.toFixed(2)} m`);
await p.waitForFunction(() => __game.match.me.y === 0 && !__game.match.me.slide, { timeout: 15000 }); await sleep(1300); // landed, and the slide is ready again
await p.keyboard.down('KeyW'); await p.keyboard.press('ShiftLeft'); await sleep(120);
const sl = await get(); await sleep(900); await p.keyboard.up('KeyW');
check('Shift slides', sl.slide, JSON.stringify({ slide: sl.slide }));
await p.keyboard.press('KeyC'); await sleep(900);
const c1 = await get();
await p.keyboard.press('KeyC'); await sleep(900);
const c2 = await get();
check('C ducks and stands up again', c1.crouch && !c2.crouch);
await p.evaluate(() => { __game.match.me.ammo = 1; });
await p.keyboard.down('KeyE'); await sleep(1800);
const e1 = await get(); await p.keyboard.up('KeyE'); await sleep(100);
const e2 = await get();
check('holding E makes snowballs', e1.scoop && e2.ammo > 1 && !e2.scoop, `ammo 1 -> ${e2.ammo}`);
await p.evaluate(() => { __game.match.me.ammo = 1; });
await p.mouse.down({ button: 'right' }); await sleep(1800);
const r1 = await get(); await p.mouse.up({ button: 'right' }); await sleep(100);
check('holding right click makes snowballs too', r1.scoop && (await get()).ammo > 1);
const a0 = (await get()).ammo;
await p.keyboard.down('KeyF'); await sleep(200); await p.keyboard.up('KeyF'); await sleep(200);
check('F throws', (await get()).ammo === a0 - 1);
const v0 = await p.$eval('#view', (e) => e.textContent);
await p.keyboard.press('KeyV'); await sleep(200);
check('V changes the view', (await p.$eval('#view', (e) => e.textContent)) !== v0);
await p.keyboard.press('KeyV'); await sleep(300);
check('the key list shows at the bottom', (await p.$eval('#help .pcOnly', (e) => getComputedStyle(e).display)) !== 'none');
await p.screenshot({ path: 'shots/pc-game.png' });
// Esc lets the mouse go, the note comes back
await p.evaluate(() => document.exitPointerLock()); await sleep(300);
check('after letting the mouse go, the click-to-aim note shows', await p.$eval('#lockNote', (e) => !e.hidden));
await p.screenshot({ path: 'shots/pc-unlocked.png' });
const errs = [...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED')), ...(await p.evaluate(() => __game.errors))];
check('no errors on the page', errs.length === 0, errs.slice(0, 3).join(' || '));
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
