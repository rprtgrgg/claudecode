import { launch, open, sleep } from './lib.mjs';
const b = await launch();
for (const char of (process.env.CHARS || 'knight,pip').split(',')) {
const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
await p.evaluate(([c, v]) => { localStorage.setItem('bsnow_owner', 'true'); localStorage.setItem('bsnow_char', c); localStorage.setItem('bsnow_equip', JSON.stringify({ gear: 'sling' })); localStorage.setItem('bsnow_view', v); }, [char, process.env.VIEW || '3']);
await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.setViewport({ width: 915, height: 412, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await p.click('#practice'); await sleep(4500);
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.nextPu = Infinity; m.me.safeUntil = m.now() + 1e6; m.me.x = 12; m.me.z = 8; m.me.yaw = 0.5; m.me.pitch = -0.05; });
await sleep(800);
await p.screenshot({ path: `shots/tp-${char}-rest.png`, clip: process.env.VIEW === '1' ? { x: 200, y: 60, width: 500, height: 352 } : { x: 230, y: 110, width: 420, height: 300 } });
await p.evaluate(() => __game.startThrow()); await sleep(1500);
await p.screenshot({ path: `shots/tp-${char}-hold.png`, clip: process.env.VIEW === '1' ? { x: 200, y: 60, width: 500, height: 352 } : { x: 230, y: 110, width: 420, height: 300 } });
await p.evaluate(() => __game.releaseThrow()); await sleep(150);
await p.screenshot({ path: `shots/tp-${char}-rel.png`, clip: process.env.VIEW === '1' ? { x: 200, y: 60, width: 500, height: 352 } : { x: 230, y: 110, width: 420, height: 300 } });
await p.close();
}
await b.close();
