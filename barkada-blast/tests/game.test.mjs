// Run with: node --test tests/game.test.mjs tests/flow.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CFG, makeWave, enemyPos, reachTime, strikes, pickTarget, makeCode, cleanCode, defaultShrine } from '../js/core.js';
import { Session } from '../js/session.js';

function makeBus(clock, delay = 40) {
  const subs = [], queue = [];
  return {
    transport() {
      let cb = () => {};
      subs.push((m) => cb(m));
      return { publish: (m) => queue.push({ at: clock.t + delay, m: JSON.parse(JSON.stringify(m)) }), onMessage: (f) => (cb = f) };
    },
    flush() {
      for (;;) {
        const i = queue.findIndex((q) => q.at <= clock.t);
        if (i < 0) break;
        const [{ m }] = queue.splice(i, 1);
        subs.forEach((s) => s(m));
      }
    },
  };
}
function tick(clock, bus, sessions, ms, step = 50, onStep) {
  const evs = sessions.map(() => []);
  for (let x = 0; x < ms; x += step) {
    clock.t += step;
    bus.flush();
    sessions.forEach((s, i) => evs[i].push(...s.update()));
    if (onStep) onStep(clock.t);
    if (sessions.every((s) => s.state === 'won' || s.state === 'lost')) break;
  }
  return evs;
}
const aimAt = (s, e) => { const p = s.pos(e); const l = Math.hypot(p.x, p.y, p.z); return { x: p.x / l, y: p.y / l, z: p.z / l }; };
// A sharp player: always shoots the zombie closest to its target.
function sharp(s) {
  const list = s.aliveEnemies().map((e) => ({ e, left: s.reachTime(e) - s.now() })).sort((a, b) => a.left - b.left);
  if (list[0]) s.fire(aimAt(s, list[0].e), 0.15);
}
const solo = (t0, mode) => {
  const clock = { t: t0 }, bus = makeBus(clock, 0);
  const s = new Session({ pid: 'p1', name: 'Test Player 1', host: true, solo: true, mode, transport: bus.transport(), clock: () => clock.t });
  return { clock, bus, s };
};

test('zombie waves are the same on every phone; shrine mode mixes targets, portal mode hunts you', () => {
  assert.deepEqual(makeWave(2, 1234, 1000, 'shrine'), makeWave(2, 1234, 1000, 'shrine'));
  const sh = makeWave(3, 9, 0, 'shrine');
  assert.ok(sh.some((e) => e.target === 'shrine') && sh.some((e) => e.target === 'player'));
  assert.ok(makeWave(3, 9, 0, 'portal').every((e) => e.target === 'player'));
  assert.equal(makeWave(5, 1, 0).filter((e) => e.type === 'boss').length, 1);
  assert.ok(makeWave(5, 1, 0).length > makeWave(1, 1, 0).length);
  assert.ok(makeWave(1, 1, 0).every((e) => e.t0 < CFG.waveMs(1)));
});

test('zombies walk on the floor to their target and keep striking', () => {
  const S = defaultShrine();
  const e = makeWave(1, 7, 0, 'shrine').find((z) => z.target === 'shrine');
  const a = enemyPos(e, e.t0, S), b = enemyPos(e, e.t0 + 4000, S);
  assert.ok(Math.hypot(b.x - S.x, b.z - S.z) < Math.hypot(a.x - S.x, a.z - S.z), 'closer to the shrine');
  assert.ok(a.y < -0.3 && a.y > -0.7, 'body centre at standing height');
  const at = reachTime(e, S);
  assert.ok(enemyPos(e, at + 10, S).arrived);
  assert.equal(strikes(e, at - 1, S), 0);
  assert.equal(strikes(e, at + 1, S), 1);
  assert.equal(strikes(e, at + CFG.attackMs * 2 + 1, S), 3);
});

test('aiming at a zombie body or head hits; aiming away misses', () => {
  const list = makeWave(1, 3, 0, 'portal');
  const t = list[0].t0 + 1000, S = defaultShrine();
  const p = enemyPos(list[0], t, S);
  const at = (q) => { const l = Math.hypot(q.x, q.y, q.z); return { x: q.x / l, y: q.y / l, z: q.z / l }; };
  assert.equal(pickTarget(list, t, at(p), 0, S).e.id, list[0].id);
  assert.equal(pickTarget(list, t, at({ x: p.x, y: p.y + 0.55, z: p.z }), 0, S)?.e.id, list[0].id, 'head shot');
  assert.equal(pickTarget(list, t, at({ x: -p.x, y: p.y, z: -p.z }), 0, S), null);
});

test('FIRE always shoots, even with nothing in the crosshair and during the countdown', () => {
  const { clock, bus, s } = solo(9_000_000);
  s.startMatch();
  tick(clock, bus, [s], 500);
  assert.equal(s.state, 'countdown');
  const r1 = s.fire({ x: 0, y: 1, z: 0 });
  assert.ok(r1.shot && !r1.hit);
  assert.equal(s.ammo, CFG.mag - 1);
  tick(clock, bus, [s], 3000);
  clock.t += 200;
  const r2 = s.fire({ x: 0, y: -1, z: 0 }); // at the floor
  assert.ok(r2.shot && !r2.hit);
});

test('shrine: doing nothing loses the shrine or the player', () => {
  const { clock, bus, s } = solo(1_000_000, 'shrine');
  s.startMatch();
  const [ev] = tick(clock, bus, [s], 200_000);
  assert.equal(s.state, 'lost');
  assert.ok(ev.some((e) => e.type === 'shrineHit'));
  assert.ok(ev.some((e) => e.type === 'end' && (e.why === 'shrine' || e.why === 'down')));
});

test('shrine: a sharp player holds all 5 waves and wins', () => {
  const { clock, bus, s } = solo(2_000_000, 'shrine');
  s.startMatch();
  const [ev] = tick(clock, bus, [s], 600_000, 50, () => sharp(s));
  assert.equal(s.state, 'won', `ended at wave ${s.n}, shrine ${s.shrineHp}, hp ${s.me.hp}`);
  assert.equal(ev.filter((e) => e.type === 'cleared').length, 5);
  assert.ok(s.shrineHp > 0 && s.me.score > 3000);
});

test('portal: walking the steps opens the portal each wave', () => {
  const { clock, bus, s } = solo(3_000_000, 'portal');
  s.startMatch();
  let lastStep = 0;
  tick(clock, bus, [s], 600_000, 50, (t) => { sharp(s); if (t - lastStep > 600) { lastStep = t; s.addStep(); } });
  assert.equal(s.state, 'won', `ended at wave ${s.n}`);
  assert.ok(s.goal().p === 0 || s.state === 'won');
});

test('portal: if no phone can count steps, the portal opens on a timer', () => {
  const { clock, bus, s } = solo(4_000_000, 'portal');
  s.startMatch();
  tick(clock, bus, [s], 4000);
  assert.match(s.goal().label, /Portal in/);
  tick(clock, bus, [s], 600_000, 50, () => sharp(s));
  assert.equal(s.state, 'won');
});

test('squad: two phones share zombies, the host keeps the shrine health, and they win together', () => {
  const clock = { t: 5_000_000 };
  const bus = makeBus(clock, 60);
  const host = new Session({ pid: 'h', name: 'Test Player 1', host: true, mode: 'shrine', transport: bus.transport(), clock: () => clock.t });
  const guest = new Session({ pid: 'g', name: 'Test Player 2', host: false, transport: bus.transport(), clock: () => clock.t + 4321 });
  tick(clock, bus, [host, guest], 2000);
  assert.ok(guest.synced && Math.abs(guest.now() - host.now()) < 200);
  host.startMatch();
  let turn = 0, sawShrineDrop = false;
  tick(clock, bus, [host, guest], 600_000, 50, () => {
    const s = turn++ % 2 ? host : guest;
    if (host.n === 1 && host.shrineHp > 70) {
      // in wave 1, let some zombies reach the shrine so both phones see its health drop
      const z = s.aliveEnemies().find((e) => e.target === 'player');
      if (z) s.fire(aimAt(s, z), 0.15);
    } else if (turn % 3) sharp(s);
    if (guest.shrineHp < CFG.shrineHp) sawShrineDrop = true;
  });
  assert.equal(host.state, 'won', `host ended at wave ${host.n}, shrine ${host.shrineHp}`);
  assert.equal(guest.state, 'won');
  assert.equal(guest.mode, 'shrine');
  assert.deepEqual(host.enemies.map((e) => e.id), guest.enemies.map((e) => e.id));
  assert.ok(host.me.kills > 0 && guest.me.kills > 0);
  assert.ok(sawShrineDrop, 'guest saw the host’s shrine health');
});

test('squad portal: steps from both phones add up', () => {
  const clock = { t: 6_000_000 };
  const bus = makeBus(clock, 40);
  const host = new Session({ pid: 'h', name: 'Test Player 1', host: true, mode: 'portal', transport: bus.transport(), clock: () => clock.t });
  const guest = new Session({ pid: 'g', name: 'Test Player 2', host: false, transport: bus.transport(), clock: () => clock.t });
  tick(clock, bus, [host, guest], 1500);
  host.startMatch();
  tick(clock, bus, [host, guest], 4000);
  for (let i = 0; i < 7; i++) { host.addStep(); guest.addStep(); }
  tick(clock, bus, [host, guest], 800);
  assert.equal(host.goal().label, `Steps 14/${CFG.stepsNeeded(1)}`);
  for (let i = 0; i < 2; i++) guest.addStep();
  tick(clock, bus, [host, guest], 800);
  assert.equal(host.n, 2, 'portal opened, wave 2 next');
});

test('squad: a downed player is revived at the next wave', () => {
  const clock = { t: 7_000_000 };
  const bus = makeBus(clock, 30);
  const host = new Session({ pid: 'h', name: 'Test Player 1', host: true, mode: 'portal', transport: bus.transport(), clock: () => clock.t });
  const guest = new Session({ pid: 'g', name: 'Test Player 2', host: false, transport: bus.transport(), clock: () => clock.t });
  tick(clock, bus, [host, guest], 1000);
  host.startMatch();
  guest.me.hp = 10; // the guest is nearly out
  let revived = false, wentDown = false;
  tick(clock, bus, [host, guest], 300_000, 50, () => {
    if (wentDown) sharp(host); // the host only starts shooting once the guest is down; the portal opens on its timer
    if (guest.me.down) wentDown = true;
    if (wentDown && !guest.me.down && guest.me.hp === CFG.reviveHp) revived = true;
  });
  assert.ok(wentDown && revived);
});

test('reload, room codes, and a friend who opens the code early', () => {
  const { clock, bus, s } = solo(8_000_000);
  s.state = 'play';
  for (let i = 0; i < CFG.mag; i++) { clock.t += CFG.fireMs; s.fire({ x: 0, y: 0, z: -1 }); }
  assert.equal(s.ammo, 0);
  clock.t += CFG.reloadMs + 1;
  assert.ok(!s.reloading() && s.ammo === CFG.mag);
  assert.match(makeCode(), /^[A-Z]{4}$/);
  assert.equal(cleanCode(' ab-c1d9x '), 'ABCD');
  const c2 = { t: 8_500_000 }, bus2 = makeBus(c2, 50);
  const guest = new Session({ pid: 'g', name: 'Test Player 2', host: false, transport: bus2.transport(), clock: () => c2.t });
  tick(c2, bus2, [guest], 3000);
  const host = new Session({ pid: 'h', name: 'Test Player 1', host: true, transport: bus2.transport(), clock: () => c2.t });
  tick(c2, bus2, [host, guest], 3000);
  assert.ok(guest.synced && host.team().length === 2);
});
