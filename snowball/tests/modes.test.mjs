import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './version.mjs';
const { Match, SNOW } = await load('rules');
const { aimStraight, flyBall, ballAt, OBSTACLES, setMap, clearLine } = await load('world');

const quiet = { publish() { throw new Error('practice sends nothing'); }, onMessage() {} };
function practice(mode, bots, botTeams, extra = {}) {
  const clock = { t: 3_000_000 };
  const m = new Match({ pid: 'me', name: 'Test Player 1', practice: true, bots, botTeams, transport: quiet, clock: () => clock.t, mode, map: 'park', ...extra });
  m.nextPu = Infinity;
  m.startMatch();
  const run = (ms, step = 50) => { const ev = []; for (let t = 0; t < ms; t += step) { clock.t += step; m.nextPu = Infinity; ev.push(...m.update()); } return ev; };
  run(SNOW.countdownMs + 200);
  return { m, clock, run };
}
const splat = (m, victim, by, back = 3000) => { const v = m.players.get(victim); m.send({ type: 'hit', ball: 'x' + Math.random(), victim, by, dmg: 20, head: false, hp: 0, ko: true, respawnAt: back ? m.now() + back : 0, at: { x: v.x, y: 1, z: v.z } }); };

test('snowballs fly straight where you aim, then drop after their range', () => {
  setMap('lake');
  let lane = 0; for (let x = -18; x <= 18; x += 0.5) if (clearLine({ x, y: 1.4, z: 10 }, { x, y: 1.4, z: -10 })) { lane = x; break; }
  const o = { x: lane, y: 1.4, z: 10 }, target = { x: lane, y: 1.4, z: -10 };
  const v = aimStraight(o, target, 25, 30);
  const mid = ballAt(o, v, 0.4);
  assert.ok(Math.abs(mid.y - 1.4) < 1e-9, 'no drop inside the range');
  const far = ballAt(o, v, 30 / 25 + 0.5);
  assert.ok(far.y < 1.4 - 0.5, 'it falls once past the range');
  const hit = flyBall({ o, v, owner: 'me' }, 0, 3, [{ pid: 't', x: lane, z: -10, alive: true }]);
  assert.equal(hit?.what, 'player', 'it hits where you aimed');
});

test('splatting someone fills your health and snowballs', () => {
  const { m, run } = practice('team', 1, [1]);
  m.me.hp = 40; m.me.ammo = 1;
  splat(m, 'bot1', 'me');
  const ev = run(100);
  assert.equal(m.me.hp, SNOW.hp); assert.equal(m.me.ammo, SNOW.maxBalls);
  assert.ok(ev.some((e) => e.type === 'hit' && e.refill));
});

test('free for all: teammates can hit each other, and the first to the target wins', () => {
  const { m, run } = practice('ffa', 3, [0, 1, 1], { target: 5 });
  const mate = m.players.get('bot1');
  assert.equal(mate.team, m.me.team);
  assert.ok(m.foes(m.me, mate), 'same colour team, still a foe');
  assert.notEqual(mate.color, m.me.color, 'everyone has their own colour');
  for (let i = 0; i < 4; i++) { splat(m, 'bot1', 'me'); run(3500); }
  assert.equal(m.state, 'play');
  splat(m, 'bot2', 'me'); run(100);
  assert.equal(m.state, 'over'); assert.equal(m.result.winner, 'me');
});

test('capture the flag: take theirs, bring it home, drop it when splatted, and their team returns it', () => {
  const { m, run } = practice('ctf', 1, [1]);
  const [red, blue] = m.flags;
  assert.ok(red.atHome && blue.atHome && red.home.z < 0 && blue.home.z > 0);
  m.me.x = blue.x; m.me.z = blue.z; run(600);
  assert.equal(blue.carrier, 'me', 'I have their flag');
  m.me.x = red.home.x; m.me.z = red.home.z; run(600);
  assert.deepEqual(m.caps, [1, 0], 'scored'); assert.ok(blue.atHome);
  // take it again, get splatted on the way: it drops, and their player sends it home
  m.me.x = blue.x; m.me.z = blue.z; run(600);
  m.me.x = 0; m.me.z = 4; run(60);
  splat(m, 'me', 'bot1'); run(100);
  assert.ok(!blue.carrier && !blue.atHome && Math.abs(blue.z - 4) < 1.5, 'dropped where I fell');
  const bot = m.players.get('bot1'); bot.x = blue.x; bot.z = blue.z; run(100);
  assert.ok(blue.atHome, 'returned');
  // two more captures win it
  run(3500);
  for (let i = 0; i < 2; i++) { m.me.x = blue.x; m.me.z = blue.z; run(600); m.me.x = red.home.x; m.me.z = red.home.z; run(600); }
  assert.equal(m.state, 'over'); assert.equal(m.result.winTeam, 0);
});

test('3 hits splat you; in Capture the Flag 2 do', () => {
  for (const [mode, n] of [['team', 3], ['ffa', 3], ['defense', 3], ['ctf', 2]]) {
    const { m } = practice(mode, 1, [1]);
    const dmg = m.hit().body;
    assert.ok(dmg * (n - 1) < SNOW.hp && dmg * n >= SNOW.hp, `${mode}: ${dmg} a hit`);
    assert.ok(m.hit().head * 2 >= SNOW.hp, 'two head hits always splat');
  }
});

test('snowman defense: waves of bots, a snowman that takes hits, and losing it ends the game', () => {
  const { m, run } = practice('defense', 5, [1, 1, 1, 1, 1]);
  assert.ok(m.snowman && OBSTACLES.some((o) => o.look === 'guard'));
  run(2000);
  assert.equal(m.wave, 1);
  const alive = () => m.waveBots().filter((p) => p.alive && !p.gone);
  assert.equal(alive().length, 2, 'wave 1 has 2 bots: ' + [...m.players.values()].map((p) => [p.pid, p.team, p.alive, p.gone].join(':')).join(' '));
  for (const b of alive()) splat(m, b.pid, 'me', 0); // wave bots stay down
  run(200);
  assert.equal(alive().length, 0);
  run(1000);
  assert.equal(alive().length, 0, 'a short break between waves');
  run(SNOW.waveBreakMs);
  assert.equal(m.wave, 2); assert.equal(alive().length, 3, 'wave 2 has 3 bots');
  // a bot throws at the snowman
  const b = alive()[0];
  let o = null;
  for (let a = 0; a < 24 && !o; a++) { const c = { x: m.snowman.x + Math.cos(a / 24 * 6.283) * 3.5, y: 1.3, z: m.snowman.z + Math.sin(a / 24 * 6.283) * 3.5 }; if (clearLine(c, { x: m.snowman.x + Math.cos(a / 24 * 6.283) * 1.3, y: 1.2, z: m.snowman.z + Math.sin(a / 24 * 6.283) * 1.3 })) o = c; }
  b.x = o.x; b.z = o.z;
  assert.ok(m.throwBall(b.pid, o, aimStraight(o, { x: m.snowman.x, y: 1.2, z: m.snowman.z }, 20, 20)).thrown);
  run(1000);
  assert.equal(m.snowman.hp, SNOW.snowmanHp - SNOW.snowmanHit, 'the snowman lost health');
  m.snowman.hp = 0; run(100);
  assert.equal(m.state, 'over'); assert.equal(m.result.winTeam, 1);
});

const { Bot } = await load('bots');
function sim(mode, bots, botTeams, secs) {
  const { m, run, clock } = practice(mode, bots, botTeams);
  const ais = botTeams.map((_, i) => new Bot(`bot${i + 1}`, ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(i + 7)));
  m.rand = ((s) => () => (s = (s * 48271) % 2147483647) / 2147483647)(3);
  m.me.safeUntil = Infinity; m.me.x = 19; m.me.z = 0; // I stand aside
  const ev = [];
  for (let t = 0; t < secs * 1000 && m.state !== 'over'; t += 50) { clock.t += 50; ais.forEach((b) => b.update(m, 0.05)); ev.push(...m.update()); }
  return { m, ev };
}
test('bots play capture the flag: they take flags, carry them and fight over them', () => {
  const { m, ev } = sim('ctf', 4, [0, 1, 1, 0], 180);
  const acts = ev.filter((e) => e.type === 'flag').map((e) => e.act);
  assert.ok(acts.includes('take'), 'someone took a flag');
  assert.ok(acts.includes('cap') || acts.includes('drop'), `a flag was scored or knocked loose: ${acts} ${m.caps}`);
});
test('bots in snowman defense go for the snowman', () => {
  const { m } = sim('defense', 4, [1, 1, 1, 1], 60);
  assert.ok(m.wave >= 1 && m.snowman.hp < SNOW.snowmanHp, `wave ${m.wave}, snowman ${m.snowman.hp}`);
});
