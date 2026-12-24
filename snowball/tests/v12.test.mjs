import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { load, VERSION } from './version.mjs';
const { Match, SNOW, GEAR, SUPERS, POWERUPS, unpackLoadout, packLoadout } = await load('rules');
const { OBSTACLES, setMap, extrasKey, bodyShape, flyBall, insideObstacle } = await load('world');
const { Bot } = await load('bots');

const js = new URL('../js/', import.meta.url);
test('every file asks for the same version, so no file is ever loaded twice', () => {
  for (const f of readdirSync(js)) {
    const src = readFileSync(new URL(f, js), 'utf8');
    for (const m of src.matchAll(/from '(\.\/[^']+)'/g)) assert.ok(m[1].endsWith(`.js?v=${VERSION}`), `${f} asks for ${m[1]}, but this is version ${VERSION}`);
  }
  assert.match(readFileSync(new URL('main.js', js), 'utf8'), new RegExp(`const VERSION = ${VERSION};`));
});

// ---------- helpers ----------
const quiet = { publish() { throw new Error('practice sends nothing'); }, onMessage() {} };
const LD = (o) => ({ ...unpackLoadout(''), ...o });
function practice({ mode = 'team', bots = 2, botTeams = [1, 1], ...extra } = {}) {
  const clock = { t: 5_000_000 };
  const m = new Match({ pid: 'me', name: 'Test Player 1', practice: true, bots, botTeams, transport: quiet, clock: () => clock.t, mode, map: 'lake', ...extra });
  m.startMatch();
  const run = (ms, step = 25, each) => { const ev = []; for (let t = 0; t < ms; t += step) { clock.t += step; if (extra.pus !== true) m.nextPu = Infinity; each && each(); ev.push(...m.update()); } return ev; };
  run(SNOW.countdownMs + 100);
  return { m, clock, run };
}
const put = (m, pid, x, z) => { const p = m.players.get(pid); p.x = x; p.z = z; p.safeUntil = 0; return p; };
const toward = (a, b, s, y = 0) => { const d = Math.hypot(b.x - a.x, b.z - a.z); return { x: ((b.x - a.x) / d) * s, y, z: ((b.z - a.z) / d) * s, fl: 1 }; };
const from = (p) => ({ x: p.x, y: 1.0, z: p.z });
const splat = (m, victim, by) => { const v = m.players.get(victim); m.send({ type: 'hit', ball: 'x' + Math.random(), victim, by, dmg: 34, hp: 0, ko: true, respawnAt: m.mode === 'defense' && v.bot ? 0 : m.now() + 3000, at: { x: v.x, y: 1, z: v.z } }); };
function bus() {
  const subs = [];
  return { make() { const s = { cb: () => {}, on: true }; subs.push(s); return { s, publish: (m) => s.on && subs.forEach((x) => x !== s && x.on && x.cb(JSON.parse(JSON.stringify(m)))), onMessage: (f) => (s.cb = f) }; } };
}
function online(n, mode = 'team') {
  const clock = { t: 1_000_000 }, b = bus(), nets = [], all = [];
  for (let i = 0; i < n; i++) { nets.push(b.make()); clock.t += 7; all.push(new Match({ pid: 'zabcdef'[i], name: `Test Player ${i + 1}`, host: i === 0, transport: nets[i], clock: () => clock.t + i * 40000, mode, map: 'lake' })); }
  const run = (ms, who = all, step = 50) => { const ev = who.map(() => []); for (let t = 0; t < ms; t += step) { clock.t += step; who.forEach((m, i) => ev[i].push(...m.update())); } return ev; };
  run(1500); all[0].startMatch(); run(SNOW.countdownMs + 300);
  for (const m of all) assert.equal(m.state, 'play');
  return { clock, nets, all, run };
}

// ---------- the two bugs from version 11 ----------
test('the snowman to defend is really on the map everyone sees', () => {
  const { m } = practice({ mode: 'defense', bots: 3, botTeams: [0, 1, 1] });
  assert.ok(OBSTACLES.some((o) => o.look === 'guard' && o.x === m.snowman.x), 'the shared map has the snowman');
  assert.match(extrasKey(), /guard/, 'and the screen knows it has to draw it');
});

test('the host leaves: another player takes over at once, and the game ends properly', () => {
  const { all: [host, g1, g2], nets, run } = online(3);
  splat(g2, 'b', 'a');
  host.leave(); nets[0].s.on = false;
  const ev = run(600, [g1, g2]);
  assert.ok(g1.host && !g2.host, 'the first of the others runs it now');
  assert.equal(g2.hostPid, 'a');
  assert.ok(ev[1].some((e) => e.type === 'left' && e.name === 'Test Player 1') && ev[0].some((e) => e.type === 'host' && e.me));
  run(SNOW.matchMs, [g1, g2]);
  assert.equal(g1.state, 'over'); assert.equal(g2.state, 'over');
  assert.deepEqual(g1.result.teamScores, g2.result.teamScores);
});

test('the host loses connection: someone takes over after a few seconds, and a returning host doesn\u2019t fight over it', () => {
  const { all, nets, run } = online(3);
  const [host, g1, g2] = all;
  nets[0].s.on = false;
  run(6000); assert.ok(!g1.host, 'a short hiccup changes nothing');
  run(6000, [g1, g2]); assert.ok(g1.host, 'took over');
  nets[0].s.on = true;
  run(4000);
  assert.deepEqual(all.map((m) => m.host), [false, true, false], 'one host, the new one');
  assert.equal(host.hostPid, 'a');
});

test('snowman defense goes on when the host leaves: the bots move to the new host', () => {
  const clock = { t: 1_000_000 }, b = bus(), nets = [b.make(), b.make(), b.make()];
  const all = nets.map((net, i) => new Match({ pid: 'zab'[i], name: `Test Player ${i + 1}`, host: i === 0, transport: net, clock: () => clock.t, mode: 'defense', map: 'park' }));
  const run = (ms, who) => { for (let t = 0; t < ms; t += 50) { clock.t += 50; who.forEach((m) => m.update()); } };
  run(1500, all); all[0].addBots(4, 1); all[0].startMatch(); run(SNOW.countdownMs + 3000, all);
  assert.equal(all[1].wave, 1);
  all[0].leave(); nets[0].s.on = false; run(500, all.slice(1));
  const g = all[1], bots = g.waveBots();
  assert.ok(g.host && bots.length === 4 && bots.every((p) => g.judge.has(p.pid)));
  for (const p of bots.filter((q) => q.alive && !q.gone)) splat(g, p.pid, 'a');
  run(8000, all.slice(1));
  assert.equal(g.wave, 2, 'the next wave comes'); assert.equal(all[2].wave, 2);
});

test('a flag carrier who leaves gives the flag back; alone in the game, it ends', () => {
  const { all: [host, g1, g2], nets, run } = online(3, 'ctf');
  const flag = 1 - g2.me.team;
  host.send({ type: 'flag', act: 'take', team: flag, pid: 'b' });
  g2.leave(); nets[2].s.on = false; run(200, [host, g1]);
  assert.ok(host.flags[flag].atHome && g1.flags[flag].atHome);
  g1.leave(); nets[1].s.on = false; run(200, [host]);
  assert.equal(host.state, 'over');
});

test('play again together: everyone goes back to the same room and can start another game', () => {
  const { all, run } = online(3);
  splat(all[1], 'a', 'b'); run(SNOW.matchMs + 500);
  assert.ok(all.every((m) => m.state === 'over'));
  assert.equal(all[1].rematch(), false, 'only the one running the game');
  assert.ok(all[0].rematch());
  const ev = run(200); assert.ok(ev.every((e) => e.some((x) => x.type === 'lobby')));
  assert.ok(all[0].startMatch()); run(SNOW.countdownMs + 300);
  assert.ok(all.every((m) => m.state === 'play' && m.me.kos === 0 && m.teamScores().join() === '0,0'));
  run(SNOW.matchMs + 500); assert.ok(all.every((m) => m.state === 'over'), 'the second game ends too');
});

// ---------- weapons ----------
test('snow shovel: 4 snowballs for one, strong up close and weak far away', () => {
  const near = practice({ loadout: LD({ gear: 'shovel' }) });
  const me = put(near.m, 'me', 0, 0); put(near.m, 'bot1', 0, -2); put(near.m, 'bot2', 15, 15);
  near.m.throwBall('me', from(me), toward(me, near.m.players.get('bot1'), 20));
  assert.equal(near.m.balls.size, 4); assert.equal(near.m.ammo, 4, 'one snowball used');
  near.run(400);
  const close = 100 - near.m.players.get('bot1').hp;
  assert.ok(close >= 45 && close < 100, `up close it hurts (${close}) but never splats in one`);
  const far = practice({ loadout: LD({ gear: 'shovel' }) });
  const me2 = put(far.m, 'me', 0, 6); put(far.m, 'bot1', 0, -7); put(far.m, 'bot2', 15, 15);
  far.m.throwBall('me', from(me2), { ...toward(me2, far.m.players.get('bot1'), 20), fl: 9 / 20 });
  far.run(1500);
  assert.ok(100 - far.m.players.get('bot1').hp <= 15, 'far away at most one lands');
});

test('candy cannon: bursts where it lands, less the farther you are, never on your own team, and walls protect you', () => {
  const { m, run } = practice({ bots: 3, botTeams: [0, 1, 1], loadout: LD({ gear: 'cannon' }) });
  const me = put(m, 'me', 0, 5); put(m, 'bot1', 0.5, 0.6); const near = put(m, 'bot2', 1, 0), far = put(m, 'bot3', -2, 0);
  m.throwBall('me', from(me), { x: 0, y: -4, z: -20, fl: 1 }); // into the snow at about z = 0
  const ev = run(600);
  assert.ok(ev.some((e) => e.type === 'burst'));
  assert.equal(m.players.get('bot1').hp, 100, 'a teammate next to it is fine');
  assert.ok(near.hp < far.hp && far.hp < 100, `${near.hp} < ${far.hp}`);
  assert.equal(me.hp, 100);
  // behind a wall
  setMap('park');
  const w = practice({ map: 'park', loadout: LD({ gear: 'cannon' }) });
  const tall = OBSTACLES.find((o) => o.look === 'tall' && o.x === -8);
  const a = put(w.m, 'me', -12, 0); put(w.m, 'bot1', tall.x + 1, 0); put(w.m, 'bot2', 15, 15);
  w.m.throwBall('me', from(a), { x: 20, y: 0, z: 0, fl: 1 }); w.run(600);
  assert.equal(w.m.players.get('bot1').hp, 100, 'safe on the other side of a tall wall');
});

// ---------- power-ups ----------
test('triple throw, giant snowballs, deep freeze and the super star', () => {
  const { m, run } = practice();
  const me = put(m, 'me', 0, 4), b = put(m, 'bot1', 0, -3); put(m, 'bot2', 15, 15);
  m.applyPowerUp(me, 'triple'); m.throwBall('me', from(me), toward(me, b, 25));
  assert.equal(m.balls.size, 3); run(600); assert.equal(b.hp, 66, 'the middle one hits');
  me.boost = {}; m.applyPowerUp(me, 'giant');
  m.throwBall('me', { x: 0.55, y: 1, z: 4 }, { x: 0, y: 0, z: -25, fl: 1 }); run(600);
  assert.equal(b.hp, 32, 'a giant one hits where a normal one would just miss');
  me.boost = {}; b.hp = 100; m.applyPowerUp(me, 'freeze');
  assert.equal(m.speedMul('bot1'), 1); m.throwBall('me', from(me), toward(me, b, 25)); run(500);
  assert.equal(m.speedMul('bot1'), SNOW.freezeSlow, 'slowed'); run(SNOW.freezeMs); assert.equal(m.speedMul('bot1'), 1, 'and then not');
  assert.ok(!m.superReady(me)); m.applyPowerUp(me, 'star'); assert.ok(m.superReady(me));
  for (const k of Object.keys(POWERUPS)) assert.ok(POWERUPS[k].name && POWERUPS[k].text && POWERUPS[k].icon);
});

// ---------- the SUPER ----------
test('the SUPER fills by hitting and slowly by itself, and works once', () => {
  const { m, run } = practice();
  const me = put(m, 'me', 0, 4); const b = put(m, 'bot1', 0, -3); put(m, 'bot2', 15, 15);
  assert.equal(m.useSuper('me', from(me), toward(me, b, 17)).used, false, 'not ready');
  const s0 = me.super; run(10000); assert.ok(Math.abs(me.super - s0 - 6) < 0.5, 'slowly by itself');
  const s1 = me.super; m.throwBall('me', from(me), toward(me, b, 25)); run(500); assert.ok(me.super > s1 + 6, 'faster by hitting');
  me.super = 100; b.hp = 100; put(m, 'bot2', 2, -3); m.players.get('bot2').hp = 100;
  assert.ok(m.useSuper('me', from(me), { ...toward(me, b, 17), fl: 1 }).used);
  assert.equal(me.super, 0); assert.equal(m.useSuper('me', from(me), toward(me, b, 17)).used, false);
  run(900);
  assert.ok(!b.alive, 'a direct hit from the Mega Snowball splats'); assert.ok(m.players.get('bot2').hp < 100, 'and it gets the one next to them');
  assert.ok(me.super < 5, 'a SUPER does not refill itself');
});

test('blizzard ring throws 14 ways; snow angel heals you and teammates close by, nobody else', () => {
  const r = practice({ loadout: LD({ super: 'ring' }) });
  put(r.m, 'me', 0, 0).super = 100; r.m.useSuper('me', from(r.m.me), { x: 0, y: 0, z: -1 });
  assert.equal(r.m.balls.size, 14);
  const { m } = practice({ bots: 3, botTeams: [0, 0, 1], loadout: LD({ super: 'angel' }) });
  put(m, 'me', 0, 0).hp = 10; put(m, 'bot1', 3, 0).hp = 20; put(m, 'bot2', 12, 0).hp = 30; put(m, 'bot3', 0, 3).hp = 40;
  m.me.super = 100; assert.ok(m.useSuper('me', from(m.me), {}).used);
  assert.deepEqual(['me', 'bot1', 'bot2', 'bot3'].map((k) => m.players.get(k).hp), [100, 100, 30, 40]);
  assert.ok(m.boosted(m.me, 'shield'));
  assert.equal(unpackLoadout(packLoadout(LD({ super: 'ring' }))).super, 'ring');
  assert.equal(unpackLoadout('hands.classic').super, 'mega', 'an older look still works');
});

// ---------- rules ----------
test('streaks and double splats are counted, and end when you are splatted', () => {
  const { m, run } = practice({ bots: 3, botTeams: [1, 1, 1] });
  splat(m, 'bot1', 'me'); run(1000); splat(m, 'bot2', 'me'); splat(m, 'bot3', 'me');
  let hits = m.update().filter((e) => e.type === 'hit');
  assert.deepEqual(hits.map((e) => [e.streak, e.multi]), [[2, 2], [3, 3]]);
  run(6000); splat(m, 'bot1', 'me'); assert.equal(m.update().find((e) => e.type === 'hit').multi, 1, 'too long after for a double');
  splat(m, 'me', 'bot2'); assert.equal(m.update().find((e) => e.type === 'hit').ended, 4);
  assert.equal(m.me.streak, 0); assert.equal(m.me.bestStreak, 4);
});

test('team splat: splats count double in the last 30 seconds, for everyone', () => {
  const { all, run } = online(2);
  const land = (m, victim, by) => { const p = m.players.get(victim); p.hp = 1; p.safeUntil = 0; m.landHit({ id: 'q' + Math.random(), owner: by, lo: { gear: 'hands' } }, p, false, { x: 0, y: 1, z: 0 }); };
  land(all[1], 'a', 'z'); run(4500);
  assert.deepEqual(all[0].teamScores(), [1, 0]);
  const ev = run(all[0].timeLeft() - 25000); assert.ok(ev.every((e) => e.filter((x) => x.type === 'frenzy').length === 1));
  land(all[0], 'z', 'a'); run(100);
  for (const m of all) assert.deepEqual(m.teamScores(), [1, 2]);
  run(26000); assert.equal(all[0].result.winTeam, 1, 'one late splat beats one early one');
});

test('snowman defense: a giant yeti leads wave 5, is hard to splat, and is itself again after', () => {
  const { m, run } = practice({ mode: 'defense', bots: 9, botTeams: [0, 1, 1, 1, 1, 1, 1, 1, 1], botChars: Array(9).fill('knight'), map: 'park' });
  m.snowman.hp = 300;
  const seen = [];
  for (let i = 0; i < 400 && m.wave < 6; i++) { for (const p of m.waveBots()) { if (p.alive && !p.gone && m.wave && !seen[m.wave]) { seen[m.wave] = m.waveBots().filter((q) => q.alive).map((q) => ({ hp: q.hp, big: q.big, ch: q.char })); } if (p.alive && !p.gone && m.wave < 6) splat(m, p.pid, 'me'); } run(500); }
  seen[6] = m.waveBots().filter((q) => q.alive).map((q) => ({ hp: q.hp, big: q.big, ch: q.char }));
  assert.deepEqual(seen[5][0], { hp: SNOW.bossHp, big: SNOW.bossBig, ch: 'yuki' });
  assert.ok(seen[5].slice(1).every((b) => b.hp === 100 && b.big === 1));
  assert.ok(seen[6].every((b) => b.big === 1 && b.ch === 'knight'));
  assert.ok(m.snowman.hp > 300, 'the snowman got some snow back between waves');
  assert.ok(bodyShape({ big: 1.55 }).headY > 2);
  setMap('lake'); assert.equal(flyBall({ o: { x: 0, y: 2.2, z: 4 }, v: { x: 0, y: 0, z: -20, fl: 1 }, owner: 'x' }, 0, 1, [{ pid: 'b', x: 0, z: 0, alive: true, big: 1.55 }])?.what, 'player');
});

// ---------- bots ----------
test('better bots win more, and every match has action without being one-sided', () => {
  let s = 7; const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const play = (lvA, lvB) => {
    const clock = { t: 9_000_000 };
    const m = new Match({ pid: 'me', name: 'Test Player 1', practice: true, bots: 6, botTeams: [0, 0, 0, 1, 1, 1], transport: quiet, clock: () => clock.t, map: 'park' });
    m.rand = rand; m.players.get('me').gone = true;
    const bots = [1, 2, 3, 4, 5, 6].map((i) => new Bot(`bot${i}`, rand, i <= 3 ? lvA : lvB));
    m.startMatch(); m.me.alive = false; m.me.respawnAt = 0;
    for (let i = 0; i < 6000 && m.state !== 'over'; i++) { clock.t += 33; bots.forEach((b) => b.update(m, 0.033)); m.update(); }
    assert.equal(m.state, 'over');
    return m.result.teamScores;
  };
  const sum = [0, 0]; for (let i = 0; i < 4; i++) { const r = play(1, 5); sum[0] += r[0]; sum[1] += r[1]; }
  assert.ok(sum[1] > sum[0] * 1.4, `level 5 beats level 1: ${sum}`);
  assert.ok(sum[0] > 0, 'but level 1 still gets some');
});

// ---------- level rewards ----------
test('levels unlock free items once; one you already bought pays half its price instead', async () => {
  const mem = new Map(); globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  const { claimLevelItems, nextLevelItem, wallet, LEVEL_ITEMS, item } = await load('store');
  for (const r of LEVEL_ITEMS) assert.ok(item(r.cat, r.id), `${r.cat}.${r.id} exists`);
  assert.equal(nextLevelItem(1).item.id, 'sparkle');
  wallet.add(1000); assert.ok(wallet.buy('gear', 'shovel'));
  const got = claimLevelItems(5);
  assert.deepEqual(got.map((g) => [g.item.id, g.canes]), [['sparkle', 0], ['beanie', 0], ['confetti', 0], ['shovel', 225]]);
  assert.ok(wallet.owned('hat', 'beanie')); assert.deepEqual(claimLevelItems(5), []);
  assert.equal(claimLevelItems(7)[0].item.id, 'ring');
});
