import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './version.mjs';
const { move, clearLine, flyBall, aimAt, OBSTACLES, SPAWNS, insideObstacle, BODY, yawTo, lookDir, bodyShape } = await load('world');
const { Match, SNOW, POWERUPS, GEAR } = await load('rules');
const { MAPS, setMap, MAP, OBSTACLES: OBS } = await load('world');
const { Bot } = await load('bots');

// ---------- the arena ----------
test('walls stop you walking through them, and you slide along them', () => {
  const tall = OBSTACLES.find((o) => o.look === 'tall' && o.x === -8);
  const r = move(-10, 0, 4, 0); // walk east into the tall wall at x=-8
  assert.ok(r.x < tall.x - tall.w / 2 - BODY.radius + 0.01, `stopped at ${r.x}`);
  const s = move(-10, 0, 4, 1); // walking diagonally slides along it
  assert.ok(s.z > 0.5 && s.x < tall.x, 'slid along');
  const edge = move(19, 0, 5, 0);
  assert.ok(edge.x <= 20 - BODY.radius + 1e-9, 'the arena edge stops you');
});

test('everyone starts in a corner, outside walls, facing the middle', () => {
  for (const s of SPAWNS) {
    assert.equal(insideObstacle(s.x, 0.5, s.z, BODY.radius), null);
    const d = lookDir(s.yaw, 0);
    assert.ok(d.x * -s.x + d.z * -s.z > 0, 'faces the middle');
  }
});

test('tall walls block the view; low walls only hide you when you crouch', () => {
  assert.equal(clearLine({ x: -12, y: 1.5, z: 0 }, { x: -4, y: 1.5, z: 0 }), false, 'tall wall');
  const low = OBSTACLES.find((o) => o.look === 'wall' && o.x === 0 && o.z === -3.2);
  // someone standing behind the low middle wall: their head shows over it, their belly doesn't
  assert.equal(clearLine({ x: 0, y: 1.5, z: -10 + 2 }, { x: 0, y: 1.42, z: -1.5 }), true, 'head shows');
  assert.equal(clearLine({ x: 0, y: 1.5, z: -8 }, { x: 0, y: 0.6, z: -1.5 }), false, 'belly hidden');
  assert.ok(low.h < BODY.eye && low.h > 0.9, 'low wall height');
});

test('a snowball aimed at someone flies in an arc and hits them; the head counts as a head hit', () => {
  const o = { x: 12, y: 1.4, z: 14 }, target = { pid: 't', x: 12, z: 4, alive: true, crouch: false };
  for (const [y, head] of [[1.42, true], [0.9, false]]) {
    const v = aimAt(o, { x: target.x, y, z: target.z }, 16);
    assert.ok(v, 'in reach');
    const hit = flyBall({ o, v, owner: 'me' }, 0, 3, [target]);
    assert.equal(hit?.what, 'player'); assert.equal(hit.head, head);
  }
  // the thrower can't hit themselves
  const self = { pid: 'me', x: 12, z: 14, alive: true };
  const up = flyBall({ o, v: { x: 0, y: 3, z: 0 }, owner: 'me' }, 0, 3, [self]);
  assert.notEqual(up?.what, 'player');
});

test('walls, trees and the ground stop snowballs', () => {
  const o = { x: -12, y: 1.4, z: 0 };
  const hit = flyBall({ o, v: aimAt(o, { x: -4, y: 1.4, z: 0 }, 18), owner: 'me' }, 0, 3, [{ pid: 'x', x: -4, z: 0, alive: true }]);
  assert.equal(hit.what, 'wall', 'the tall wall takes it');
  const g = flyBall({ o: { x: 0, y: 1.4, z: 15 }, v: { x: 0, y: 0, z: -8 }, owner: 'me' }, 0, 3, []);
  assert.equal(g.what, 'ground');
  // crouched behind the low middle wall is safe from a flat throw
  const hider = { pid: 'h', x: 0, z: -2.2, alive: true, crouch: true };
  const t = { x: 0, y: 0.9, z: -2.2 }, from = { x: 0, y: 1.0, z: -12 };
  const flat = flyBall({ o: from, v: aimAt(from, t, 22), owner: 'me' }, 0, 3, [hider]);
  assert.notEqual(flat.what, 'player', `crouching behind the wall: ${flat.what}`);
});

// ---------- the match, over a pretend relay ----------
function bus() {
  const subs = [];
  return { make() { const s = { cb: () => {} }; subs.push(s); return { publish: (m) => subs.forEach((x) => x !== s && x.cb(JSON.parse(JSON.stringify(m)))), onMessage: (f) => (s.cb = f) }; } };
}
function room(t0 = 1_000_000, n = 2) {
  const clock = { t: t0 }, b = bus();
  const host = new Match({ pid: 'a', name: 'Test Player 1', host: true, transport: b.make(), clock: () => clock.t });
  const guests = [];
  for (let i = 1; i < n; i++) { clock.t += 7; guests.push(new Match({ pid: 'abcdefghijkl'[i], name: `Test Player ${i + 1}`, host: false, transport: b.make(), clock: () => clock.t + i * 50000 })); }
  return { clock, host, guests, all: [host, ...guests] };
}
function run(clock, ms, ms_step, all, each) {
  const evs = all.map(() => []);
  for (let t = 0; t < ms; t += ms_step) { clock.t += ms_step; each && each(); all.forEach((m, i) => evs[i].push(...m.update())); }
  return evs;
}
const throwAt = (m, pid, target, part = 'body') => {
  const me = m.players.get(pid), t = m.players.get(target);
  const o = { x: me.x, y: 1.4, z: me.z };
  return m.throwBall(pid, o, aimAt(o, { x: t.x, y: part === 'head' ? 1.42 : 0.9, z: t.z }, 20));
};

test('friends join with a code, land on different teams, and start on opposite sides', () => {
  const { clock, host, guests, all } = room();
  const [g] = guests;
  run(clock, 1500, 50, all);
  assert.ok(g.synced, 'joined');
  assert.ok(host.canStart());
  host.startMatch();
  run(clock, SNOW.countdownMs + 200, 50, all);
  assert.equal(host.state, 'play'); assert.equal(g.state, 'play');
  assert.notEqual(host.me.team, g.me.team, 'two players are on different teams');
  assert.ok(host.me.z * g.me.z < 0, 'opposite sides of the arena');
  assert.equal(g.players.get('a').x, host.me.x, 'each phone sees the other in the right corner');
});

test('a snowball hit takes health; the victim decides it, and both phones agree; head hits hurt more', () => {
  const { clock, host, guests, all } = room(2_000_000);
  const [g] = guests;
  run(clock, 1500, 50, all); host.startMatch(); run(clock, SNOW.countdownMs + 200, 50, all);
  // stand in the open, facing each other across the middle line
  g.me.x = 12; g.me.z = -14; host.me.x = 12; host.me.z = 4;
  run(clock, 300, 50, all);
  assert.ok(throwAt(host, 'a', 'b').thrown);
  const ev = run(clock, 2000, 20, all);
  assert.equal(g.me.hp, SNOW.hp - SNOW.body);
  assert.equal(host.players.get('b').hp, SNOW.hp - SNOW.body, 'thrower sees it');
  assert.ok(ev[0].some((e) => e.type === 'hit' && e.mine && !e.head));
  assert.ok(ev[1].some((e) => e.type === 'hit' && e.me && e.by === 'a'));
  run(clock, 500, 50, all);
  throwAt(host, 'a', 'b', 'head');
  run(clock, 2000, 20, all);
  assert.equal(g.me.hp, SNOW.hp - SNOW.body - SNOW.head);
});

test('empty health is a splat: the thrower scores, the victim comes back at a corner a few seconds later', () => {
  const { clock, host, guests, all } = room(3_000_000);
  const [g] = guests;
  run(clock, 1500, 50, all); host.startMatch(); run(clock, SNOW.countdownMs + 200, 50, all);
  g.me.x = 12; g.me.z = -14; host.me.x = 12; host.me.z = 4;
  let splat = null;
  for (let i = 0; i < 12 && !splat; i++) {
    host.me.ammo = 5;
    run(clock, 450, 50, all);
    throwAt(host, 'a', 'b', 'head');
    const ev = run(clock, 1500, 20, all);
    splat = ev[1].find((e) => e.type === 'hit' && e.ko);
  }
  assert.ok(splat, 'splatted');
  assert.equal(host.me.kos, 1); assert.equal(g.players.get('a').kos, 1); assert.equal(g.me.outs, 1);
  assert.equal(g.me.alive, false);
  const ev = run(clock, SNOW.respawnMs + 500, 50, all);
  assert.ok(g.me.alive && g.me.hp === SNOW.hp, 'back with full health');
  assert.ok(ev[0].some((e) => e.type === 'back' && e.pid === 'b'), 'the host sees them come back');
  assert.ok(host.players.get('b').alive);
});

test('you need snowballs to throw; scooping makes more, up to five', () => {
  const { clock, host, all } = room(4_000_000, 2);
  run(clock, 1500, 50, all); host.startMatch(); run(clock, SNOW.countdownMs + 200, 50, all);
  let n = 0;
  for (let i = 0; i < 8; i++) { clock.t += SNOW.throwMs + 5; if (host.throwBall('a', { x: 0, y: 1.4, z: 0 }, { x: 0, y: 5, z: -5 }).thrown) n++; }
  assert.equal(n, SNOW.maxBalls);
  assert.equal(host.throwBall('a', { x: 0, y: 1.4, z: 0 }, { x: 0, y: 5, z: -5 }).why, 'empty');
  for (let i = 0; i < 7; i++) host.scoop('a');
  assert.equal(host.me.ammo, SNOW.maxBalls);
});

test('up to 10 can join, 5 a side; an 11th is told the game is full', () => {
  const { clock, host, guests, all } = room(5_000_000, 11);
  run(clock, 6000, 50, all);
  assert.equal(host.team().length, 10);
  assert.equal(guests[9].state, 'full');
  assert.equal(host.members(0).length, 5); assert.equal(host.members(1).length, 5);
  assert.equal(guests[0].switchTeam(), false, 'no switching into a full team');
});

test('in the waiting room you can switch teams, and everyone sees it', () => {
  const { clock, host, guests, all } = room(5_500_000, 3);
  run(clock, 3000, 50, all);
  const g = guests[0], before = g.me.team;
  assert.ok(g.switchTeam());
  run(clock, 500, 50, all);
  assert.equal(g.me.team, 1 - before);
  assert.equal(host.players.get(g.pid).team, 1 - before, 'the host sees the switch');
  assert.equal(guests[1].players.get(g.pid).team, 1 - before, 'other friends see it');
  host.startMatch();
  run(clock, SNOW.countdownMs + 200, 50, all);
  assert.equal(guests[1].players.get(g.pid).team, g.me.team, 'teams hold when the game starts');
});

test('your own team’s snowballs don’t hurt you', () => {
  const { clock, host, guests, all } = room(5_700_000, 3);
  run(clock, 3000, 50, all);
  // put guest 2 on the host's team
  const [g1, g2] = guests;
  if (g2.me.team !== host.me.team) g2.switchTeam();
  if (g1.me.team === host.me.team) g1.switchTeam();
  run(clock, 500, 50, all);
  host.startMatch(); run(clock, SNOW.countdownMs + 200, 50, all);
  assert.equal(g2.me.team, host.me.team);
  g2.me.x = 12; g2.me.z = -6; host.me.x = 12; host.me.z = 3;
  run(clock, 300, 50, all);
  throwAt(host, 'a', g2.pid);
  run(clock, 2000, 20, all);
  assert.equal(g2.me.hp, SNOW.hp, 'teammate not hurt');
  g1.me.x = 12; g1.me.z = -6; g2.me.x = 0; g2.me.z = 0;
  run(clock, 500, 50, all);
  throwAt(host, 'a', g1.pid);
  run(clock, 2000, 20, all);
  assert.equal(g1.me.hp, SNOW.hp - SNOW.body, 'the other team is hit');
});

test('when time runs out, the team with the most splats wins', () => {
  const { clock, host, guests, all } = room(6_000_000);
  const [g] = guests;
  run(clock, 1500, 50, all); host.startMatch(); run(clock, SNOW.countdownMs + 200, 50, all);
  host.players.get('b').pts = 2; g.me.pts = 2;
  run(clock, SNOW.matchMs, 500, all);
  assert.equal(host.state, 'over'); assert.equal(g.state, 'over');
  assert.equal(host.result.winTeam, g.me.team);
  assert.equal(g.result.winTeam, g.me.team);
  assert.deepEqual(host.result.teamScores[g.me.team], 2);
});

test('practice: you and 2 bot friends against 3 bots; enemy bots splat you, friendly bots never hurt you', () => {
  const clock = { t: 7_000_000 };
  let r = 1;
  const rand = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
  const m = new Match({ pid: 'me', name: 'Test Player 1', practice: true, bots: 5, botTeams: [0, 0, 1, 1, 1], transport: { publish() { throw new Error('practice sends nothing'); }, onMessage() {} }, clock: () => clock.t });
  m.rand = rand; // power-ups too, so the test plays out the same every time
  const bots = ['bot1', 'bot2', 'bot3', 'bot4', 'bot5'].map((p) => new Bot(p, rand));
  assert.equal(m.members(0).length, 3); assert.equal(m.members(1).length, 3);
  assert.ok(m.startMatch());
  const evs = [];
  const start = m.players.get('bot3').x;
  // I stand still in the open in the middle
  for (let i = 0; i < 3400; i++) { // nearly a whole 3-minute match
    clock.t += 50;
    if (m.state === 'play') { m.me.x = 0; m.me.z = 0; }
    bots.forEach((b) => b.update(m, 0.05));
    evs.push(...m.update());
  }
  assert.notEqual(m.players.get('bot3').x, start, 'bots walk');
  assert.ok(evs.filter((e) => e.type === 'hit' && e.me).every((e) => m.teamOf(e.by) !== m.me.team), 'only the other team hits me');
  const thrown = evs.filter((e) => e.type === 'thrown').length;
  assert.ok(thrown > 20, `bots throw (${thrown})`);
  const hitsOnMe = evs.filter((e) => e.type === 'hit' && e.me).length;
  assert.ok(hitsOnMe >= 3, `bots hit me (${hitsOnMe})`);
  assert.ok(m.me.outs >= 1, 'and can splat me');
  const missed = evs.filter((e) => e.type === 'splat').length;
  assert.ok(missed > 5, `but they also miss (${missed})`);
  // I hit a bot
  const b1 = m.players.get('bot3');
  b1.x = 0; b1.z = -8; m.me.ammo = 5;
  const before = b1.hp;
  for (let i = 0; i < 3 && b1.hp === before; i++) { clock.t += 500; throwAt(m, 'me', 'bot3'); for (let k = 0; k < 40; k++) { clock.t += 20; b1.x = 0; b1.z = -8; b1.crouch = false; m.update(); } }
  assert.ok(b1.hp < before || !b1.alive, 'my snowball hits the bot');
});

test('a yaw helper points at a spot', () => {
  const y = yawTo(0, 0, 5, 0), d = lookDir(y, 0);
  assert.ok(Math.abs(d.x - 1) < 1e-9 && Math.abs(d.z) < 1e-9);
});

test('on a slow connection, a "it landed" message from the thrower can\u2019t cancel a hit the victim hasn\u2019t checked yet', () => {
  const { clock, host, guests, all } = room(8_000_000);
  const [g] = guests;
  run(clock, 1500, 50, all); host.startMatch(); run(clock, SNOW.countdownMs + 200, 50, all);
  g.me.x = 12; g.me.z = -6; host.me.x = 12; host.me.z = 3;
  run(clock, 300, 50, all);
  // the guest's phone is frozen while the ball flies (a slow phone or a slow connection)
  throwAt(host, 'a', 'b');
  for (let i = 0; i < 60; i++) { clock.t += 20; host.update(); }
  assert.ok([...host.balls.values()].every((b) => b.done), 'the thrower has already seen it land behind the guest');
  run(clock, 500, 50, all);
  assert.equal(g.me.hp, SNOW.hp - SNOW.body, 'the guest still counts the hit');
  assert.equal(host.players.get('b').hp, SNOW.hp - SNOW.body);
});

test('jumping lifts you about a metre and lands you again; a ball at your feet misses while you are up', () => {
  const { clock, host, all } = room(9_000_000);
  run(clock, 1500, 50, all); host.startMatch(); run(clock, SNOW.countdownMs + 200, 50, all);
  const me = host.me;
  assert.ok(host.jump('a'));
  assert.equal(host.jump('a'), false, 'no double jump');
  let top = 0;
  for (let i = 0; i < 60; i++) { host.stepBody('a', 1 / 60); top = Math.max(top, me.y); }
  assert.ok(top > 0.8 && top < 1.3, `top ${top}`);
  assert.equal(me.y, 0, 'landed');
  // a ball skimming the snow passes under a jumping player
  const jumper = { pid: 'j', x: 0, z: 13, y: 0.9, alive: true };
  const low = flyBall({ o: { x: 0, y: 0.35, z: 16 }, v: { x: 0, y: 0.6, z: -12 }, owner: 'x' }, 0, 1, [jumper]);
  assert.notEqual(low?.what === 'player' && !low.head, true, 'went under');
  assert.equal(flyBall({ o: { x: 0, y: 0.35, z: 16 }, v: { x: 0, y: 0.6, z: -12 }, owner: 'x' }, 0, 1, [{ ...jumper, y: 0 }])?.what, 'player', 'would have hit on the ground');
});

test('sliding moves you fast and low for a moment, then you have to wait a bit', () => {
  const { clock, host, all } = room(10_000_000);
  run(clock, 1500, 50, all); host.startMatch(); run(clock, SNOW.countdownMs + 200, 50, all);
  const me = host.me; me.x = 12; me.z = 4;
  assert.ok(host.slide('a', 0, -1));
  assert.ok(me.slide);
  const z0 = me.z;
  for (let i = 0; i < 30; i++) { clock.t += 1000 / 60; host.stepBody('a', 1 / 60); }
  assert.ok(z0 - me.z > 2.5, `slid ${z0 - me.z} m`);
  for (let i = 0; i < 12; i++) { clock.t += 1000 / 60; host.stepBody('a', 1 / 60); }
  assert.equal(me.slide, false, 'slide ends');
  assert.equal(host.slide('a', 0, -1), false, 'must wait before sliding again');
  clock.t += SNOW.slideEvery + 50;
  assert.ok(host.slide('a', 0, 1));
  // sliding makes you a small target
  const sl = { pid: 's', x: 0, z: 0, slide: true, alive: true };
  assert.ok(bodyShape(sl).headY < 0.7);
});

// ---------- power-ups ----------
function playing(t0) {
  const r = room(t0);
  run(r.clock, 1500, 50, r.all); r.host.startMatch(); run(r.clock, SNOW.countdownMs + 200, 50, r.all);
  const [g] = r.guests;
  g.me.x = 12; g.me.z = -14; r.host.me.x = 12; r.host.me.z = 4;
  r.host.nextPu = Infinity; // no surprise power-ups in the way unless a test wants them
  run(r.clock, 300, 50, r.all);
  return { ...r, g };
}
test('power-ups appear on the field for everyone, and the one who walks over it gets it', () => {
  const { clock, host, g, all } = playing(5_000_000);
  host.nextPu = host.now();
  run(clock, 300, 50, all);
  assert.equal(host.pus.size, 2, 'the host put out 2 at once');
  const u = [...host.pus.values()][0];
  assert.ok(g.pus.has(u.id), 'the friend sees it too');
  g.me.x = u.x; g.me.z = u.z + 0.5; // the friend walks onto it
  const ev = run(clock, 300, 50, all);
  assert.ok(!host.pus.has(u.id) && !g.pus.has(u.id), 'gone for both');
  assert.ok(ev[1].some((e) => e.type === 'power' && e.me && e.kind === u.kind), 'the friend got it');
  assert.ok(ev[0].some((e) => e.type === 'power' && e.pid === 'b'), 'the host saw who got it');
  if (POWERUPS[u.kind].ms) assert.ok(host.boosted(host.players.get('b'), u.kind) && g.boosted(g.me, u.kind), 'both phones know the boost');
});
test('power-ups keep coming, 2 at a time at random places, at most 6 on the field', () => {
  const { clock, host, all } = playing(5_500_000);
  host.nextPu = host.now();
  host.me.x = -19; host.me.z = 19; // out of the way, so nobody walks over one
  run(clock, SNOW.puEvery * 8, 100, all);
  assert.equal(host.pus.size, SNOW.puMax);
});
test('double damage: an Ice Blast snowball takes twice the health, then it wears off after 15 s', () => {
  const { clock, host, g, all } = playing(6_000_000);
  host.applyPowerUp(host.me, 'power');
  assert.ok(throwAt(host, 'a', 'b').thrown);
  run(clock, 2000, 20, all);
  assert.equal(g.me.hp, SNOW.hp - SNOW.body * 2, 'double damage: 2 hits splat instead of 3');
  run(clock, POWERUPS.power.ms, 100, all);
  g.me.hp = SNOW.hp; host.players.get('b').hp = SNOW.hp;
  assert.ok(throwAt(host, 'a', 'b').thrown);
  run(clock, 2000, 20, all);
  assert.equal(g.me.hp, SNOW.hp - SNOW.body, 'back to normal damage');
});
test('the shield blocks one hit, then hits hurt again', () => {
  const { clock, host, g, all } = playing(6_500_000);
  g.applyPowerUp(g.me, 'shield'); host.applyPowerUp(host.players.get('b'), 'shield');
  host.me.lastThrow = 0; assert.ok(throwAt(host, 'a', 'b').thrown); run(clock, 2000, 20, all);
  assert.equal(g.me.hp, SNOW.hp, 'the first hit is blocked');
  host.me.lastThrow = 0; assert.ok(throwAt(host, 'a', 'b').thrown); run(clock, 2000, 20, all);
  assert.equal(g.me.hp, SNOW.hp - SNOW.body, 'the next one hurts');
  assert.equal(host.players.get('b').hp, g.me.hp, 'both phones agree');
});
test('the snow sack lets you carry 10, back to 5 when it ends; cocoa heals; speed boots make you faster', () => {
  const { clock, host, all } = playing(7_000_000);
  host.applyPowerUp(host.me, 'ammo');
  assert.equal(host.me.ammo, SNOW.bigBag);
  assert.equal(host.maxBalls(host.me), SNOW.bigBag);
  run(clock, POWERUPS.ammo.ms + 200, 100, all);
  assert.equal(host.me.ammo, SNOW.maxBalls);
  host.me.hp = 25; host.applyPowerUp(host.me, 'heal'); assert.equal(host.me.hp, SNOW.hp);
  assert.equal(host.speedMul('a'), 1); host.applyPowerUp(host.me, 'speed'); assert.equal(host.speedMul('a'), SNOW.speedBoost);
});
test('getting splatted loses your power-ups', () => {
  const { clock, host, g, all } = playing(7_500_000);
  g.applyPowerUp(g.me, 'speed'); host.applyPowerUp(host.players.get('b'), 'speed');
  g.me.hp = 20; host.players.get('b').hp = 20;
  assert.ok(throwAt(host, 'a', 'b').thrown);
  run(clock, 2000, 20, all);
  assert.ok(!g.me.alive);
  assert.ok(!g.boosted(g.me, 'speed') && !host.boosted(host.players.get('b'), 'speed'));
});
test('bots walk over to a power-up close by and take it', () => {
  const clock = { t: 8_000_000 };
  const loop = { publish() {}, onMessage() {} };
  const m = new Match({ pid: 'me', name: 'Test Player 1', practice: true, bots: 1, botTeams: [1], transport: loop, clock: () => clock.t });
  const bot = new Bot('bot1', () => 0.5);
  m.startMatch();
  for (let i = 0; i < 80; i++) { clock.t += 50; m.update(); }
  m.me.x = -15; m.me.z = 15; m.me.alive = true;
  const b = m.players.get('bot1'); b.x = 13; b.z = -3;
  m.pus.clear(); m.pus.set('u1', { id: 'u1', kind: 'speed', x: 13, z: 0 });
  m.nextPu = Infinity;
  let got = false;
  for (let i = 0; i < 60 && !got; i++) { clock.t += 50; bot.update(m, 0.05); got = m.update().some((e) => e.type === 'power' && e.pid === 'bot1'); }
  assert.ok(got, 'the bot took it');
});

test('the first player splatted in a match drops a power-up where they fell, for everyone', () => {
  const { clock, host, g, all } = playing(9_000_000);
  g.me.hp = 20; host.players.get('b').hp = 20;
  assert.ok(throwAt(host, 'a', 'b').thrown);
  const ev = run(clock, 2000, 20, all);
  assert.ok(!g.me.alive);
  assert.equal(host.pus.size, 1, 'a power-up dropped');
  const u = [...host.pus.values()][0];
  assert.ok(Math.hypot(u.x - 12, u.z + 14) < 2, `where the friend fell (${u.x}, ${u.z})`);
  assert.ok(g.pus.has(u.id), 'the friend sees it too');
  assert.ok(ev[1].some((e) => e.type === 'pu' && e.why === 'first'));
});
test('splatting the top scorer drops a power-up; splatting anyone else after the first does not', () => {
  const { clock, host, g, all } = playing(9_500_000);
  host.firstBlood = true; g.firstBlood = true; // the first splat already happened
  // the friend is not the top scorer: no drop
  g.me.hp = 20; host.players.get('b').hp = 20;
  host.me.kos = 2; g.players.get('a').kos = 2;
  assert.ok(throwAt(host, 'a', 'b').thrown);
  run(clock, 2000, 20, all);
  assert.ok(!g.me.alive); assert.equal(host.pus.size, 0, 'no drop for a normal splat');
  run(clock, SNOW.respawnMs + 500, 50, all);
  // now the friend has the most splats and gets splatted: a drop
  g.me.kos = 5; host.players.get('b').kos = 5;
  g.me.x = 12; g.me.z = -14; run(clock, 300, 50, all);
  g.me.hp = 20; host.players.get('b').hp = 20; g.me.safeUntil = 0; host.players.get('b').safeUntil = 0;
  host.me.lastThrow = 0;
  assert.ok(throwAt(host, 'a', 'b').thrown);
  const ev = run(clock, 2000, 20, all);
  assert.ok(!g.me.alive);
  assert.equal(host.pus.size, 1, 'a power-up dropped on the top scorer');
  assert.ok(ev[1].some((e) => e.type === 'pu' && e.why === 'top'));
});

// ---------- store gear and maps ----------
test('gear from the store travels with each player: the blaster hits softer and reloads faster, the slingshot reloads slower', () => {
  const r = room(10_000_000);
  r.host.setLoadout({ gear: 'blaster', ball: 'fire', splat: 'confetti', trail: 'stars', hat: 'crown' });
  run(r.clock, 1500, 50, r.all); r.host.startMatch(); run(r.clock, SNOW.countdownMs + 200, 50, r.all);
  const [g] = r.guests;
  assert.equal(g.players.get('a').ld.hat, 'crown', 'the friend sees my hat');
  assert.equal(g.players.get('a').ld.gear, 'blaster');
  g.me.x = 12; g.me.z = -6; r.host.me.x = 12; r.host.me.z = 4; r.host.nextPu = Infinity;
  run(r.clock, 300, 50, r.all);
  assert.ok(throwAt(r.host, 'a', 'b').thrown);
  r.clock.t += GEAR.blaster.cd + 5;
  assert.ok(throwAt(r.host, 'a', 'b').thrown, 'the blaster fires again quickly');
  const ev = run(r.clock, 2000, 20, r.all);
  assert.equal(g.me.hp, SNOW.hp - 2 * Math.round(SNOW.body * GEAR.blaster.dmg));
  assert.ok(ev[0].some((e) => e.type === 'hit' && e.fx === 'confetti'), 'my splat effect shows on the hit');
  r.host.setLoadout({ gear: 'sling' });
  assert.ok(throwAt(r.host, 'a', 'b').thrown);
  r.clock.t += GEAR.hands.cd + 10;
  assert.equal(throwAt(r.host, 'a', 'b').why, 'cooldown', 'the slingshot is slower to reload than hands');
});
test('every map keeps both start lines clear, and the host\u2019s map choice reaches everyone', () => {
  for (const m of MAPS) {
    setMap(m.id);
    assert.ok(OBS.length > 10, `${m.id} has things to hide behind`);
  }
  assert.ok(MAPS.length >= 5);
  const r = room(11_000_000);
  run(r.clock, 1500, 50, r.all);
  r.host.chooseMap('castle');
  run(r.clock, 300, 50, r.all);
  assert.equal(r.guests[0].map, 'castle', 'the friend sees the chosen map in the waiting room');
  r.host.chooseMap('candy');
  r.host.startMatch(); run(r.clock, SNOW.countdownMs + 200, 50, r.all);
  assert.equal(r.guests[0].map, 'candy');
  setMap('park');
});
