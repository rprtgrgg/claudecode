import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateShift, YawJudge } from '../js/flow.js';

// A bumpy "room" picture, and a camera window looking at part of it.
function room(W, H, seed = 3) {
  let s = seed; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const img = new Float32Array(W * H);
  for (let k = 0; k < 40; k++) {
    const cx = r() * W, cy = r() * H, rad = 3 + r() * 10, v = r() * 255;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x - cx) ** 2 + (y - cy) ** 2 < rad * rad) img[y * W + x] = v;
  }
  return { img, W, H };
}
function view(R, ox, oy, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = R.img[(y + oy) * R.W + x + ox];
  return out;
}

test('camera slide is measured with the right size and direction', () => {
  const R = room(200, 120);
  const w = 80, h = 45;
  const a = view(R, 50, 30, w, h);
  // turning right: the window moves right over the room, so the picture content slides left (dx < 0)
  const b = view(R, 55, 30, w, h);
  const s = estimateShift(a, b, w, h);
  assert.ok(s, 'got a reading');
  assert.ok(Math.abs(s.dx - -5) < 0.6, `dx ${s.dx}`);
  assert.ok(Math.abs(s.dy) < 0.6, `dy ${s.dy}`);
  const c = view(R, 47, 33, w, h); // turn left and tilt down
  const s2 = estimateShift(a, c, w, h);
  assert.ok(Math.abs(s2.dx - 3) < 0.6 && Math.abs(s2.dy - -3) < 0.6, JSON.stringify(s2));
});

test('a plain picture gives no reading', () => {
  const flat = new Uint8Array(80 * 45).fill(120);
  assert.equal(estimateShift(flat, flat, 80, 45), null);
});

test('a sensor that never turns left/right is caught out; a good one is kept', () => {
  const dead = new YawJudge();
  for (let i = 0; i < 60; i++) dead.add(0, 0.02);
  assert.equal(dead.source, 'camera');
  const mirrored = new YawJudge();
  for (let i = 0; i < 60; i++) mirrored.add(-0.02, 0.02);
  assert.equal(mirrored.source, 'camera');
  const good = new YawJudge();
  for (let i = 0; i < 200; i++) good.add(0.02 * 0.8 + (i % 3 ? 0.001 : -0.001), 0.02);
  assert.equal(good.source, 'sensor');
  const still = new YawJudge();
  for (let i = 0; i < 500; i++) still.add(0, 0);
  assert.equal(still.source, 'sensor');
});
