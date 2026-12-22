import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.click('#practice');
await sleep(4000);
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.me.x = 12; m.me.z = 8; m.me.yaw = 0; m.me.pitch = -0.05;
  const v = [...m.players.values()].find((q) => q.bot && q.team !== m.me.team); window.__v = v.pid;
  window.__pin = setInterval(() => { v.x = 12.6; v.z = 3.5; v.yaw = Math.PI; v.alive = true; }, 5); });
await sleep(2000);
await p.evaluate(() => { const m = __game.match, v = m.players.get(window.__v); const t0 = performance.now(); window.__hits = 0;
  m.events.push({ type: 'hit', victim: v.pid, by: m.pid, dmg: 35, head: true, hp: 65, ko: false, at: { x: v.x, y: 1.55, z: v.z }, mine: true, me: false }); });
for (let i = 0; i < 4; i++) { await sleep(150); await p.screenshot({ path: `shots/v3-hit${i}.png` }); }
await sleep(1500);
await p.screenshot({ path: 'shots/v3-stuck.png' });
await b.close();
