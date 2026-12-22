import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.click('#practice'); await sleep(4200);
await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.me.x = 12; m.me.z = 8; m.me.yaw = 0; m.me.pitch = -0.05; m.me.safeUntil = m.now() + 1e6;
  const bs = [...m.players.values()].filter((q) => q.bot); const al = bs.filter((q) => q.team === m.me.team), en = bs.filter((q) => q.team !== m.me.team);
  window.__pin = setInterval(() => { al.forEach((q, i) => { q.x = 10.5 + i * 3.2; q.z = 3.5; q.yaw = 0.3; q.alive = true; }); en.forEach((q, i) => { q.x = 9.5 + i * 2.2; q.z = -1 - i; q.yaw = Math.PI; q.alive = true; }); }, 5);
  window.__en = en[0].pid; });
await sleep(2500);
await p.screenshot({ path: 'shots/v4-teams.png' });
// I get hit from my left side
await p.evaluate(() => { const m = __game.match, en = m.players.get(window.__en); clearInterval(window.__pin); en.x = 4; en.z = 8;
  for (let i = 0; i < 2; i++) m.events.push({ type: 'hit', victim: m.pid, by: en.pid, dmg: 20, head: i === 1, hp: 60, ko: false, at: { x: 12, y: 1.4, z: 8 }, mine: false, me: true }); });
await sleep(150);
await p.evaluate(() => { document.getAnimations().forEach((a) => a.pause()); window.__keep = [...document.querySelectorAll('.hitfrom')]; });
console.log('arrows', await p.evaluate(() => [...document.querySelectorAll('.hitfrom')].map((e) => e.style.left + ',' + e.style.top + ' ' + getComputedStyle(e).opacity).join(' | ')));
await p.screenshot({ path: 'shots/v4-hurt.png' });
await b.close();
