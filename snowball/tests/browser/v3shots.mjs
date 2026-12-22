import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await sleep(2500);
await p.screenshot({ path: 'shots/v3-home.png' });
console.log('menu draw calls', await p.evaluate(() => __game.renderer.info.render.calls));
await p.click('#practice');
await sleep(4000);
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.me.x = 12; m.me.z = 8; m.me.yaw = 0; m.me.pitch = 0;
  const ps = [...m.players.values()].filter((q) => q.bot); ps.forEach((q, i) => { q.x = 9 + i * 1.6; q.z = 1 - (i % 2) * 1.5; q.yaw = Math.PI; q.alive = true; }); });
await sleep(2500);
await p.screenshot({ path: 'shots/v3-game.png' });
console.log('game draw calls', await p.evaluate(() => __game.renderer.info.render.calls), 'tris', await p.evaluate(() => __game.renderer.info.render.triangles));
// a head hit right in front, to see the effects
await p.evaluate(() => { const m = __game.match; const v = [...m.players.values()].find((q) => q.bot && q.team !== m.me.team); window.__v = v.pid; m.events.push({ type: 'hit', victim: v.pid, by: m.pid, dmg: 35, head: true, hp: 65, ko: false, at: { x: v.x, y: 1.6, z: v.z }, mine: true, me: false }); });
await sleep(350);
await p.screenshot({ path: 'shots/v3-hit.png' });
await b.close();
