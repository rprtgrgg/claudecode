// Version 12 in a real browser: the snowman, the SUPER, new weapons and power-ups, streaks, the last 30 seconds, the end screen.
import { launch, open, sleep, check, results, SHOTS } from './lib.mjs';
const only = (process.env.ONLY || 'snowman,weapons,super,frenzy,pc').split(',');
const b = await launch();
async function game(mode, { w = 915, h = 412, touch = true, equip = {}, map = 'park' } = {}) {
  const p = await open(b, '?lowgfx&noLockNote', { w, h, touch });
  await p.evaluate((mode, map, equip) => {
    localStorage.clear(); localStorage.setItem('bsnow_mode', mode); localStorage.setItem('bsnow_map', map); localStorage.setItem('bsnow_name', 'Test Player 1'); localStorage.setItem('bsnow_mute', '1'); localStorage.setItem('bsnow_music', '0');
    localStorage.setItem('bsnow_owned', JSON.stringify(Object.entries(equip).map(([k, v]) => `${k}.${v}`))); localStorage.setItem('bsnow_equip', JSON.stringify(equip));
  }, mode, map, equip);
  await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden, { timeout: 90000, polling: 200 });
  await p.evaluate(() => document.getElementById('practice').click());
  await p.waitForFunction(() => __game.match?.state === 'play', { timeout: 90000, polling: 100 });
  // the bots stand still and can't hurt anyone while we look around
  await p.evaluate(() => { for (const x of __game.bots) x.update = (m, dt) => m.stepBody(x.pid, dt); __game.match.nextPu = Infinity; });
  return p;
}
const place = (p, list) => p.evaluate((list) => { const m = __game.match; for (const [id, x, z, yaw] of list) { const q = id === 'me' ? m.me : m.players.get(id); q.x = x; q.z = z; q.safeUntil = 0; if (yaw !== undefined) { q.yaw = yaw; q.pitch = -0.05; } } }, list);
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/v12-${n}.png` });
const clean = (p, n) => check(`${n}: no page errors`, !p.errorsSeen.length, p.errorsSeen.slice(0, 2).join(' | '));

if (only.includes('snowman')) {
  const p = await game('defense');
  const s = await p.evaluate(() => { const s = __game.match.snowman; return [s.x, s.z]; });
  await place(p, [['me', s[0] + 1.6, s[1] + 5, 0.55]]); await sleep(1500); await shot(p, 'snowman');
  const n = await p.evaluate(async () => (await import(`./js/world.js?v=${__game.VERSION}`)).OBSTACLES.filter((o) => o.look === 'guard').length);
  check('the snowman is on the map the screen draws', n === 1);
  await p.evaluate(() => { const m = __game.match; m.send({ type: 'wave', n: 4 }); for (const q of m.waveBots()) { q.alive = false; q.gone = true; } m.waveAt = 0; m.waveCleared = true; });
  await p.waitForFunction(() => __game.match.wave === 5, { timeout: 20000, polling: 100 });
  const boss = await p.evaluate(() => { const m = __game.match, q = m.waveBots().find((x) => x.big > 1); return q && { id: q.pid, hp: q.hp, ch: q.char }; });
  check('wave 5 has the giant yeti', boss?.ch === 'yuki' && boss.hp === 300, JSON.stringify(boss));
  await place(p, [['me', s[0] + 3, s[1] + 6, 0.5], [boss.id, s[0] + 2.6, s[1] + 1, Math.PI], ['bot1', 16, 16]]); await sleep(2500); await shot(p, 'yeti'); clean(p, 'defense'); await p.close();
}
if (only.includes('weapons')) for (const [gear, n] of [['shovel', 4], ['cannon', 1]]) {
  const p = await game('team', { equip: { gear }, map: 'lake' });
  await place(p, [['me', 0, 4.5, 0], ['bot3', 0.3, -0.5, Math.PI], ['bot4', 1.6, -1, Math.PI], ['bot5', -1.7, -1, Math.PI], ['bot1', 16, 16], ['bot2', 14, 16]]); await sleep(1200); await shot(p, `${gear}-hold`);
  const got = await p.evaluate(() => { const g = __game, o = { x: g.match.me.x, y: 1.1, z: g.match.me.z }; const r = g.match.throwBall(g.match.pid, o, { x: 0.8, y: -0.6, z: -20, fl: 0.8 }); g.avatars.get(g.match.pid).throwAt = performance.now(); return { r, n: g.match.balls.size }; });
  check(`${gear}: one throw is ${n} snowball(s)`, got.r.thrown && got.n === n, JSON.stringify(got)); await sleep(280); await shot(p, `${gear}-throw`);
  await sleep(1500); const hp = await p.evaluate(() => ['bot3', 'bot4', 'bot5'].map((k) => __game.match.players.get(k).hp)); check(`${gear}: it hits`, hp.some((h) => h < 100), hp.join());
  await p.evaluate(() => __game.setView(1)); await sleep(900); await shot(p, `${gear}-eyes`); clean(p, gear); await p.close();
}
if (only.includes('super')) {
  const p = await game('team', { map: 'lake' });
  await place(p, [['me', 0, 5, 0], ['bot3', 0.4, -3, Math.PI], ['bot4', 1.8, -3.6, Math.PI], ['bot5', -1.6, -3.4, Math.PI], ['bot1', 3, 4, 0], ['bot2', 14, 16]]);
  await p.evaluate(() => { const m = __game.match; const kinds = ['triple', 'giant', 'freeze', 'star', 'heal']; kinds.forEach((kind, i) => m.send({ type: 'pu', id: 'q' + i, kind, x: -5 + i * 2.6, z: -7.5 })); m.me.super = 45; });
  await sleep(1500); await shot(p, 'powerups');
  await p.evaluate(() => { __game.match.me.super = 100; }); await sleep(700); await shot(p, 'super-ready');
  check('the SUPER button glows when full', await p.evaluate(() => document.getElementById('superBtn').classList.contains('ready')));
  await p.evaluate(() => { __game.match.me.pitch = -0.12; }); await sleep(300);
  // stop the game's clock just after the throw, to take a picture of the ball in the air
  await p.evaluate(() => { const m = __game.match, real = m.clock; let t = real(); m.clock = () => t; document.getElementById('superBtn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); t += 190; window.__go = () => { const lost = real() - t; m.clock = () => real() - lost; }; });
  await sleep(1300); await shot(p, 'super-fly'); await p.evaluate(() => __go());
  await p.waitForFunction(() => __game.match.me.kos >= 1 || ['bot3', 'bot4', 'bot5'].some((k) => __game.match.players.get(k).hp < 100), { timeout: 8000, polling: 30 }).catch(() => {});
  await sleep(60); await shot(p, 'super-boom');
  const after = await p.evaluate(() => ({ s: __game.match.me.super, hp: ['bot3', 'bot4', 'bot5'].map((k) => __game.match.players.get(k).hp), mate: __game.match.players.get('bot1').hp }));
  check('the Mega Snowball gets several at once, never a teammate', after.hp.filter((h) => h < 100).length >= 2 && after.mate === 100 && after.s < 10, JSON.stringify(after));
  await p.evaluate(() => { const m = __game.match; for (const v of ['bot3', 'bot4', 'bot5']) { const q = m.players.get(v); m.send({ type: 'hit', ball: 'x' + v, victim: v, by: m.pid, dmg: 34, hp: 0, ko: true, respawnAt: m.now() + 3000, at: { x: q.x, y: 1, z: q.z } }); } m.players.get('bot1').slowUntil = m.now() + 9000; });
  await sleep(500); await shot(p, 'streak'); clean(p, 'super'); await p.close();
}
if (only.includes('frenzy')) {
  const p = await game('team');
  await p.evaluate(() => { const m = __game.match; m.me.pts = 3; m.me.kos = 3; m.me.bestStreak = 3; m.startAt = m.now() - 152000; });
  await sleep(1500); await shot(p, 'frenzy'); check('the last 30 seconds count double', await p.evaluate(() => document.getElementById('hud').classList.contains('frenzy')));
  await p.evaluate(() => { const m = __game.match; m.startAt = m.now() - 181000; });
  await p.waitForFunction(() => !document.getElementById('end').hidden, { timeout: 15000, polling: 100 }); await sleep(2800); await shot(p, 'end');
  const t = await p.evaluate(() => document.getElementById('end').innerText); check('the end screen shows the bots getting better and the next free item', /level 3 of 5/.test(t) && /unlocks/.test(t), t.slice(0, 200).replace(/\n/g, ' '));
  await p.evaluate(() => document.getElementById('home2').click()); await sleep(500);
  await p.evaluate(() => document.getElementById('goalsBtn').click()); await sleep(700); await p.evaluate(() => { document.querySelector('.goalsL').scrollTop = 190; }); await sleep(300); await shot(p, 'goals');
  await p.evaluate(() => document.getElementById('goalsBack').click()); await p.evaluate(() => document.getElementById('storeBtn').click()); await sleep(900); await shot(p, 'store');
  await p.evaluate(() => document.querySelector('#storeTabs [data-cat=super]').click()); await sleep(500); await shot(p, 'store-super'); clean(p, 'end'); await p.close();
  const q = await open(b, '?lowgfx', { w: 412, h: 915 }); await q.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000, polling: 200 }); await sleep(1500); await shot(q, 'home-tall'); await q.close();
}
if (only.includes('pc')) {
  const p = await game('team', { w: 1366, h: 768, touch: false });
  await p.evaluate(() => { __game.match.me.super = 100; }); await sleep(2500); await shot(p, 'pc');
  await p.evaluate(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX', key: 'x', bubbles: true })); }); await sleep(600);
  check('X uses the SUPER on a computer', await p.evaluate(() => __game.match.me.super < 20)); clean(p, 'pc'); await p.close();
}
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED'); await b.close();
