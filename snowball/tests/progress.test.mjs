import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './version.mjs';
const { makeProgress, challengesFor, DAILY_GIFTS, xpForLevel } = await load('progress');

const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const at = (s) => () => new Date(s);

test('daily gift: once a day, grows with a streak, starts again after a missed day', () => {
  const st = mem();
  let p = makeProgress(st, at('2026-12-23T09:00:00'));
  assert.equal(p.gift().can, true); assert.equal(p.gift().day, 1);
  assert.equal(p.claimGift().canes, DAILY_GIFTS[0]);
  assert.equal(p.gift().can, false); assert.equal(p.claimGift().canes, 0);
  p = makeProgress(st, at('2026-12-24T07:00:00'));
  assert.equal(p.gift().day, 2); assert.equal(p.claimGift().reward, DAILY_GIFTS[1]);
  p = makeProgress(st, at('2026-12-25T23:30:00')); p.claimGift();
  assert.ok(p.state.ach.includes('streak3'), 'three days in a row earns On a Roll');
  p = makeProgress(st, at('2026-12-28T10:00:00')); // missed two days
  assert.equal(p.gift().day, 1);
});

test('daily challenges: three a day, different kinds, the same for everyone on a date', () => {
  const a = challengesFor('2026-12-23'), b = challengesFor('2026-12-23');
  assert.deepEqual(a.map((c) => c.id), b.map((c) => c.id));
  assert.equal(a.length, 3); assert.equal(new Set(a.map((c) => c.stat)).size, 3);
  assert.deepEqual(a.map((c) => c.tier), [0, 1, 2]);
  const days = new Set(); for (let d = 1; d <= 20; d++) days.add(challengesFor(`2027-01-${String(d).padStart(2, '0')}`).map((c) => c.id).join());
  assert.ok(days.size > 5, 'challenges change from day to day');
});

test('challenges count up, finish once, and start fresh the next day', () => {
  const st = mem();
  let p = makeProgress(st, at('2026-12-23T12:00:00'));
  const list = p.challenges();
  p.startGame('park');
  const got = [];
  for (let i = 0; i < 30; i++) { got.push(...p.count('splats')); got.push(...p.count('heads')); for (const k of ['powerUps', 'supers', 'doubles', 'stops', 'caps']) got.push(...p.count(k)); }
  p.endGame({ won: true, map: 'park' });
  for (let i = 0; i < 3; i++) { p.startGame('lake'); p.endGame({ won: true, map: 'lake' }); }
  const done = p.challenges();
  assert.ok(done.every((c) => c.done), 'all three done: ' + JSON.stringify(done));
  const chGot = got.filter((g) => g.kind === 'challenge');
  assert.equal(new Set(chGot.map((g) => g.id)).size, chGot.length, 'each challenge pays once');
  p = makeProgress(st, at('2026-12-24T12:00:00'));
  assert.ok(p.challenges().every((c) => !c.done && c.n === 0), 'a new day starts new challenges');
  assert.ok(list.length === 3);
});

test('levels: XP from a game, level-ups pay candy canes, achievements pay once', () => {
  const p = makeProgress(mem(), at('2026-12-23T12:00:00'));
  p.startGame('forest');
  const got = [];
  for (let i = 0; i < 6; i++) got.push(...p.count('splats'));
  const r = p.endGame({ won: true, map: 'forest' });
  assert.equal(r.xp, 20 + 60 + 30);
  assert.equal(r.after.level, 2); assert.equal(r.levels.length, 1); assert.ok(r.canes > 0);
  assert.equal(r.after.xp, 110 - xpForLevel(1));
  const ids = [...got, ...r.got].filter((g) => g.kind === 'achievement').map((g) => g.id);
  assert.ok(ids.includes('first_splat') && ids.includes('storm') && ids.includes('first_win'), ids.join());
  p.startGame('forest'); const r2 = p.endGame({ map: 'forest' });
  assert.ok(!r2.got.some((g) => g.id === 'first_win'));
  assert.ok(p.nextGoal(), 'there is always a next goal to show');
});

test('progress saves in the browser and survives a reload', () => {
  const st = mem();
  const p = makeProgress(st, at('2026-12-23T12:00:00'));
  p.count('bought');
  assert.ok(makeProgress(st, at('2026-12-23T13:00:00')).state.ach.includes('shopper'));
});

test('practice bots get better when you win and ease off when you lose; a new best is noticed', () => {
  const p = makeProgress(mem(), at('2026-12-25T12:00:00'));
  assert.equal(p.botLv, 2, 'new players start on level 2');
  const play = (o, splats = 0) => { p.startGame('park'); for (let i = 0; i < splats; i++) p.count('splats'); return p.endGame({ map: 'park', bots: true, ...o }); };
  assert.deepEqual(play({ won: true }, 3).botLv, { from: 2, to: 3 });
  assert.equal(play({ won: true }, 5).record, 5, 'more splats than ever before');
  assert.equal(play({ draw: true }, 5).record, 0, 'the same again is not a new best');
  assert.equal(p.botLv, 4);
  play({}); assert.equal(p.botLv, 3, 'a loss makes them easier');
  play({ won: true }); play({ won: true }); play({ won: true });
  assert.equal(p.botLv, 5, 'never above 5');
  assert.ok(p.achievements().find((a) => a.id === 'bots5').done);
  p.startGame('park'); assert.equal(p.endGame({ won: false, bots: false }).botLv, null, 'games with friends do not change it');
});
