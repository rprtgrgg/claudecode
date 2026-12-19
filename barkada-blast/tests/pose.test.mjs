import test from 'node:test';
import assert from 'node:assert/strict';
import { partAt, partFromBox, partUnder } from '../js/pose.js';

// A test person facing the camera, about 400 pixels tall (landmark numbers as MediaPipe gives them).
function person(dx = 0, dy = 0) {
  const pts = [];
  const set = (i, x, y) => (pts[i] = { x: x + dx, y: y + dy, v: 0.95 });
  set(0, 200, 60); set(1, 195, 52); set(2, 190, 52); set(3, 186, 52); set(4, 205, 52); set(5, 210, 52); set(6, 214, 52);
  set(7, 220, 58); set(8, 180, 58); set(9, 207, 72); set(10, 193, 72);
  set(11, 240, 110); set(12, 160, 110); set(13, 255, 170); set(14, 145, 170); set(15, 260, 225); set(16, 140, 225);
  set(17, 264, 238); set(18, 136, 238); set(19, 262, 242); set(20, 138, 242); set(21, 258, 236); set(22, 142, 236);
  set(23, 225, 215); set(24, 175, 215); set(25, 222, 300); set(26, 178, 300); set(27, 220, 380); set(28, 180, 380);
  set(29, 216, 392); set(30, 184, 392); set(31, 232, 398); set(32, 168, 398);
  return pts;
}

test('the crosshair on each body part names that part', () => {
  const lm = person();
  const at = (x, y) => partAt(lm, { x, y })?.part ?? null;
  assert.equal(at(200, 40), 'head', 'top of the head');
  assert.equal(at(205, 62), 'head', 'face');
  assert.equal(at(200, 150), 'body', 'chest');
  assert.equal(at(200, 200), 'body', 'belly');
  assert.equal(at(200, 92), 'body', 'neck');
  assert.equal(at(255, 170), 'arm', 'elbow');
  assert.equal(at(142, 200), 'arm', 'forearm');
  assert.equal(at(223, 260), 'leg', 'thigh');
  assert.equal(at(179, 340), 'leg', 'shin');
  assert.equal(at(226, 395), 'foot', 'foot');
  assert.equal(at(50, 50), null, 'empty space is no part');
  assert.equal(at(400, 300), null, 'far away is no part');
});

test('with two people, the part comes from whoever the crosshair is on', () => {
  const a = person(), b = person(300, 0);
  assert.equal(partUnder([a, b], { x: 500, y: 40 }), 'head');
  assert.equal(partUnder([a, b], { x: 200, y: 150 }), 'body');
  assert.equal(partUnder([a, b], { x: 350, y: 250 }), null, 'between the two people');
});

test('a half-seen person still works, and a person with no shoulders or face is skipped', () => {
  const lm = person();
  for (const i of [23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) lm[i].v = 0.05; // legs out of the picture
  assert.equal(partAt(lm, { x: 200, y: 150 })?.part, 'body');
  assert.equal(partAt(lm, { x: 200, y: 45 })?.part, 'head');
  const none = person(); none.forEach((q) => (q.v = 0.1));
  assert.equal(partAt(none, { x: 200, y: 150 }), null);
});

test('without a pose, the part is guessed from the person box', () => {
  const b = { x: 100, y: 0, w: 200, h: 400 };
  assert.equal(partFromBox(b, 200, 20), 'head');
  assert.equal(partFromBox(b, 200, 120), 'body');
  assert.equal(partFromBox(b, 290, 120), 'arm');
  assert.equal(partFromBox(b, 200, 300), 'leg');
  assert.equal(partFromBox(b, 200, 390), 'foot');
});
