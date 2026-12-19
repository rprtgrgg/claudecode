import test from 'node:test';
import assert from 'node:assert/strict';
import { DUEL, DuelSession } from '../js/duel.js';
import { videoToScreen, underCrosshair } from '../js/detect.js';

function makeBus(clock, delay = 40) {
  const subs = [], queue = [];
  return {
    transport() { let cb = () => {}; subs.push((m) => cb(m)); return { publish: (m) => queue.push({ at: clock.t + delay, m: JSON.parse(JSON.stringify(m)) }), onMessage: (f) => (cb = f) }; },
    flush() { for (;;) { const i = queue.findIndex((q) => q.at <= clock.t); if (i < 0) break; const [{ m }] = queue.splice(i, 1); subs.forEach((s) => s(m)); } },
  };
}
const run = (clock, bus, ss, ms, step = 50, each) => { const ev = ss.map(() => []); for (let x = 0; x < ms; x += step) { clock.t += step; bus.flush(); ss.forEach((s, i) => ev[i].push(...s.update())); if (each) each(); } return ev; };
function pair(t0 = 1_000_000) {
  const clock = { t: t0 }, bus = makeBus(clock);
  const a = new DuelSession({ pid: 'a', name: 'Test Player 1', host: true, transport: bus.transport(), clock: () => clock.t });
  const b = new DuelSession({ pid: 'b', name: 'Test Player 2', host: false, transport: bus.transport(), clock: () => clock.t + 3000 });
  return { clock, bus, a, b };
}

test('a duel needs exactly two players; a third is turned away', () => {
  const { clock, bus, a, b } = pair();
  assert.equal(a.canStart(), false);
  run(clock, bus, [a, b], 1500);
  assert.ok(b.synced && a.canStart());
  const c = new DuelSession({ pid: 'c', name: 'Test Player 3', host: false, transport: bus.transport(), clock: () => clock.t });
  const [, , evc] = run(clock, bus, [a, b, c], 3000);
  assert.equal(c.state, 'full');
  assert.ok(evc.some((e) => e.type === 'full'));
  assert.equal(a.team().length, 2);
  assert.equal(b.team().length, 2);
});

test('no hits count before the match starts', () => {
  const { clock, bus, a, b } = pair(2_000_000);
  run(clock, bus, [a, b], 1500);
  assert.equal(a.fire(true).tagged, false);
  a.startMatch();
  run(clock, bus, [a, b], 500);
  assert.equal(a.state, 'countdown');
  clock.t += 400;
  const r = a.fire(true);
  assert.ok(r.shot && !r.tagged, 'shots fire in the countdown but do not count');
  run(clock, bus, [a, b], 500);
  assert.equal(b.me.hp, DUEL.hp);
});

test('hits take health off the rival, both screens see both bars, and an empty bar loses', () => {
  const { clock, bus, a, b } = pair(3_000_000);
  run(clock, bus, [a, b], 1500);
  a.startMatch();
  run(clock, bus, [a, b], DUEL.countdownMs + 200);
  assert.equal(a.state, 'play'); assert.equal(b.state, 'play');
  a.fire(true, 'body');
  const [ea, eb] = run(clock, bus, [a, b], 700);
  assert.ok(eb.some((e) => e.type === 'hurt' && e.by === 'Test Player 1' && e.dmg === DUEL.dmg));
  assert.ok(ea.some((e) => e.type === 'confirmed'));
  assert.equal(b.me.hp, DUEL.hp - DUEL.dmg);
  assert.equal(a.rival().hp, DUEL.hp - DUEL.dmg, 'shooter sees the rival bar drop');
  a.fire(true, 'head');
  run(clock, bus, [a, b], 700);
  assert.equal(b.me.hp, DUEL.hp - DUEL.dmg - DUEL.headDmg, 'head shots hurt more');
  b.fire(true, 'body');
  run(clock, bus, [a, b], 700);
  assert.equal(b.rival().hp, DUEL.hp - DUEL.dmg, 'the other screen sees my bar too');
  run(clock, bus, [a, b], 20000, 50, () => a.fire(true, 'body'));
  assert.equal(b.me.hp, 0);
  assert.equal(a.state, 'won'); assert.equal(b.state, 'lost');
});

test('a shot that misses people never hurts; being hit gives a short safe moment', () => {
  const { clock, bus, a, b } = pair(4_000_000);
  run(clock, bus, [a, b], 1500);
  a.startMatch();
  run(clock, bus, [a, b], DUEL.countdownMs + 200);
  run(clock, bus, [a, b], 3000, 50, () => a.fire(false));
  assert.equal(b.me.hp, DUEL.hp);
  // two quick tags inside the safe moment count once
  a.lastShot = 0; a.fire(true); a.lastShot = 0; a.ammo = 5;
  clock.t += 100; a.fire(true);
  run(clock, bus, [a, b], 400);
  assert.equal(b.me.hp, DUEL.hp - DUEL.dmg);
});

test('when time runs out, more health wins, and equal health is a draw', () => {
  const { clock, bus, a, b } = pair(5_000_000);
  run(clock, bus, [a, b], 1500);
  a.startMatch();
  run(clock, bus, [a, b], DUEL.countdownMs + 200);
  for (let i = 0; i < 3; i++) { b.lastShot = 0; b.fire(true); run(clock, bus, [a, b], 700); }
  run(clock, bus, [a, b], DUEL.matchMs);
  assert.equal(b.state, 'won', 'more health left wins'); assert.equal(a.state, 'lost');
  const p = pair(6_000_000);
  run(p.clock, p.bus, [p.a, p.b], 1500);
  p.a.startMatch();
  run(p.clock, p.bus, [p.a, p.b], DUEL.countdownMs + DUEL.matchMs + 500);
  assert.equal(p.a.state, 'draw'); assert.equal(p.b.state, 'draw');
});

test('practice: shooting any person in view empties the practice bar, alone', () => {
  const clock = { t: 7_000_000 };
  const s = new DuelSession({ pid: 'p', name: 'Test Player 1', practice: true, transport: { publish() { throw new Error('practice sends nothing'); }, onMessage() {} }, clock: () => clock.t });
  assert.ok(s.startMatch());
  clock.t += DUEL.countdownMs + 10; s.update();
  assert.equal(s.state, 'play');
  for (let i = 0; i < 5; i++) { clock.t += DUEL.fireMs; s.fire(i % 2 === 0); }
  assert.equal(s.me.hits, 3);
  assert.equal(s.target.hp, DUEL.hp - 3 * DUEL.dmg);
  let downs = 0;
  for (let i = 0; i < 10; i++) { clock.t += DUEL.reloadMs + DUEL.fireMs; s.fire(true, 'head'); downs += s.update().filter((e) => e.type === 'targetDown').length; }
  assert.ok(downs >= 1 && s.target.downs >= 1, 'the practice target goes down and comes back full');
});

test('reload, rate limit and empty clip report why a press did not shoot', () => {
  const clock = { t: 8_000_000 };
  const s = new DuelSession({ pid: 'p', name: 'Test Player 1', practice: true, transport: { publish() {}, onMessage() {} }, clock: () => clock.t });
  s.startMatch(); clock.t += DUEL.countdownMs + 10; s.update();
  assert.equal(s.fire(false).shot, true);
  assert.equal(s.fire(false).why, 'cooldown');
  for (let i = 0; i < DUEL.mag; i++) { clock.t += DUEL.fireMs; s.fire(false); }
  assert.equal(s.fire(false).why, 'reloading');
  clock.t += DUEL.reloadMs + 1;
  assert.equal(s.fire(false).shot, true);
});

test('person boxes map from the camera picture to the screen, and the crosshair test works', () => {
  // 1280x720 camera on a 900x420 screen (cover: scaled to 900 wide, cropped top and bottom)
  const b = videoToScreen({ x: 600, y: 200, w: 100, h: 300 }, 1280, 720, 900, 420);
  const s = 900 / 1280;
  assert.ok(Math.abs(b.x - 600 * s) < 1e-6 && Math.abs(b.w - 100 * s) < 1e-6);
  assert.ok(Math.abs(b.y - (200 * s + (420 - 720 * s) / 2)) < 1e-6);
  assert.equal(underCrosshair([b], 900, 420), 0, 'centre of screen is on the person');
  assert.equal(underCrosshair([{ x: 0, y: 0, w: 100, h: 100 }], 900, 420), -1);
  assert.equal(underCrosshair([{ x: 300, y: 100, w: 300, h: 300 }, { x: 420, y: 150, w: 60, h: 200 }], 900, 420), 1, 'picks the tighter box');
});

test('a hit carries the shooter’s compass direction so the rival can see where it came from', () => {
  const { clock, bus, a, b } = pair(9_000_000);
  run(clock, bus, [a, b], 1500);
  a.startMatch();
  run(clock, bus, [a, b], DUEL.countdownMs + 200);
  a.fire(true, 'body', 135);
  const [, eb] = run(clock, bus, [a, b], 500);
  assert.equal(eb.find((e) => e.type === 'hurt').hd, 135);
  a.lastShot = 0; clock.t += 600;
  a.fire(true, 'body', null);
  const [, eb2] = run(clock, bus, [a, b], 500);
  assert.equal(eb2.find((e) => e.type === 'hurt').hd, null);
});

test('players start at 1000 health and each body part takes its own damage, head most and feet least', () => {
  assert.equal(DUEL.hp, 1000);
  const p = DUEL.parts;
  assert.ok(p.head > p.body && p.body > p.leg && p.leg >= p.arm && p.arm > p.foot, 'head > body > legs/arms > feet');
  const { clock, bus, a, b } = pair(9_000_000);
  run(clock, bus, [a, b], 1500);
  a.startMatch();
  run(clock, bus, [a, b], DUEL.countdownMs + 200);
  let hp = DUEL.hp;
  for (const zone of ['head', 'body', 'arm', 'leg', 'foot', 'nonsense']) {
    a.lastShot = 0; a.fire(true, zone);
    const [ea, eb] = run(clock, bus, [a, b], 700);
    const want = zone === 'nonsense' ? p.body : p[zone];
    hp -= want;
    assert.equal(b.me.hp, hp, `${zone} takes ${want}`);
    assert.ok(eb.some((e) => e.type === 'hurt' && e.dmg === want), 'the victim is told the damage');
    assert.ok(ea.some((e) => e.type === 'confirmed' && e.dmg === want && e.zone === (zone === 'nonsense' ? 'body' : zone)), 'the shooter learns the part and damage');
  }
  assert.equal(a.rival().hp, hp, 'the shooter bar matches');
});
