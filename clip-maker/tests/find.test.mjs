// Run with: node clip-maker/tests/find.test.mjs
import * as F from '../find.js';
import assert from 'node:assert/strict';
const text = 'I lost ten thousand dollars in one night. It was the worst mistake of my life. I cried for three hours. Then my mother called me. She said you can lose money but never what you learned. So I started again the next morning. Six months later I had my first client. Ang sikreto? Hindi ako tumigil kahit mahirap. Thank you for watching.';
let t = 0; const raw = text.split(/\s+/).map(w => { const d = .15 + w.length * .05, x = { word: w.replace(/[.,?!]+$/, ''), start: t, end: t + d }; t += d + (/[.?!]$/.test(w) ? 1.2 : .05); return x });
const W = F.tidy(raw, text, []), S = F.sentences(W), c = F.bounds(W, 0, W.length - 1), P = F.parts(W, c, true), L = F.length(P);
assert.equal(W.filter(w => /[.?!]$/.test(w.w)).length, 10, 'punctuation comes back');
assert.ok(L < c.e - c.s - 3, 'long pauses are cut');
assert.ok(W.every(w => P.some(p => w.s >= p.s - .001 && w.e <= p.e + .001)), 'no word is lost');
for (let q = 0; q < L; q += .3) assert.ok(Math.abs(F.toOut(P, F.toSrc(P, q)) - q) < .02, 'time maps both ways');
assert.equal(F.parts(W, c, true, () => false).length, 1, 'pauses with sound in them stay');
const far = [{ s: 0, e: 1, w: 'Three.' }, { s: 15, e: 16, w: 'Alive.' }]; assert.equal(F.parts(far, { i: 0, j: 1, s: 0, e: 16 }, true).length, 1, 'very long silences stay');
assert.equal(F.tidy([{ word: 'you', start: 10, end: 11 }], '', [[0, 30]]).length, 0, 'made-up words in silence go');
assert.ok(F.groups(W, c, P).every((g, i, G) => g.b >= g.a && (!G[i + 1] || g.b <= G[i + 1].a + 1e-6)), 'captions are in order');
const bad = F.settle([{ start: -5, end: 999, hook: 'x'.repeat(900), score: 900 }, { start: 'a', end: 2 }, { start: 9, end: 3, score: 5 }], S, W, { len: 'mid' }); assert.ok(bad.length && bad.every(q => q.e > q.s && q.hook.length <= 220), 'bad AI answers are survived');
assert.ok(F.splits(1750, [[560, 561], [1120, 1123]]).every(([a, b]) => b - a <= 581), 'long sound is split');
const R = F.settle(F.simple(S, W, [], { len: 'short', topic: '', from: 0 }), S, W, { len: 'short' }); assert.ok(R.length, 'the simple rules find something');
console.log('All good');
