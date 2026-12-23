import assert from 'node:assert/strict';
import { test } from 'node:test';
import { transcribe, cleanWords, chunkRegions, spreadWords } from '../src/transcribe';
import { keepRanges, buildPlan, sourceAt } from '../src/edit';
import { DEFAULT_SETTINGS } from '../src/types';

const voiced = [{ s0: 1, s1: 3 }, { s0: 3.8, s1: 6 }, { s0: 30, s1: 31 }];

test('word-timed model output is offset by chunk start', async () => {
  const calls: any[] = [];
  const pipe = async (audio: Float32Array, args: any) => {
    calls.push({ n: audio.length, args });
    return { text: 'x', chunks: [{ text: ' Kumusta', timestamp: [0.3, 0.7] }, { text: ' kayo', timestamp: [0.75, 1.1] }, { text: ' everyone.', timestamp: [1.2, null] }] };
  };
  const r = await transcribe(new Float32Array(16000 * 40), voiced, { language: 'taglish', quality: 'balanced', base: '' },
    { pipe, choice: { id: 't', word: true, dtype: {}, device: 'wasm', label: 't' } });
  assert.equal(calls.length, 2, 'two chunks (0.75-6.25 and 29.75-31.25)');
  assert.equal(calls[0].args.language, 'tagalog'); assert.equal(calls[0].args.return_timestamps, 'word');
  assert.equal(r.words[0].text, 'Kumusta'); assert.ok(Math.abs(r.words[0].s0 - 1.05) < 1e-6);
  assert.ok(r.words[2].s1 > r.words[2].s0);
  assert.ok(Math.abs(r.words[3].s0 - (29.75 + 0.3)) < 1e-6);
});

test('segment-timed model output is spread over the voice', async () => {
  const pipe = async () => ({ text: 'x', chunks: [{ text: ' Hello world this is', timestamp: [0, 5.25] }] });
  const r = await transcribe(new Float32Array(16000 * 8), [{ s0: 1, s1: 3 }, { s0: 3.8, s1: 6 }], { language: 'english', quality: 'fast', base: '' },
    { pipe, choice: { id: 't', word: false, dtype: {}, device: 'wasm', label: 't' } });
  assert.equal(r.words.length, 4);
  for (const w of r.words) assert.ok((w.s0 >= 1 - 1e-6 && w.s1 <= 3 + 1e-6) || (w.s0 >= 3.8 - 1e-6 && w.s1 <= 6 + 1e-6), JSON.stringify(w));
});

test('hallucinated repeats are removed', () => {
  const ws = [] as any[];
  for (let i = 0; i < 4; i++) for (const t of ['thank', 'you', 'all']) ws.push({ text: t, s0: ws.length, s1: ws.length + 0.5 });
  assert.equal(cleanWords(ws).length, 6);
});

test('chunks stay under 30 s', () => {
  const c = chunkRegions([{ s0: 0, s1: 70 }]);
  for (const x of c) assert.ok(x.s1 - x.s0 <= 28.1);
});

test('um is cut out and pauses are tightened', () => {
  const words = [
    { text: 'Ito', s0: 1.0, s1: 1.3 }, { text: 'ang', s0: 1.35, s1: 1.5 }, { text: 'um', s0: 1.9, s1: 2.3 }, { text: 'tip', s0: 2.7, s1: 3.0 },
    { text: 'next', s0: 5.0, s1: 5.4 },
  ];
  const v = [{ s0: 0.98, s1: 3.05 }, { s0: 4.98, s1: 5.45 }];
  const r = keepRanges(words, v, { ...DEFAULT_SETTINGS }, 8);
  const keeps = (s: number) => r.some(x => s >= x.s0 && s <= x.s1);
  assert.ok(keeps(1.1) && keeps(2.8) && keeps(5.2), JSON.stringify(r));
  assert.ok(!keeps(2.1), 'um removed ' + JSON.stringify(r));
  assert.ok(!keeps(4.2), 'long pause removed');
});

test('end card starts after the last word and holds the last frame', () => {
  const words = [{ text: 'hello', s0: 1, s1: 1.5 }, { text: 'bye', s0: 2, s1: 2.6 }];
  const src = { width: 720, height: 1280, duration: 4, fps: 30, hasAudio: true, name: 'x' };
  const plan = buildPlan({ src, words, voiced: [{ s0: 1, s1: 2.6 }], face: [], settings: { ...DEFAULT_SETTINGS } });
  assert.ok(plan.endCard!.t0 >= plan.speechEnd + 0.25);
  const at = sourceAt(plan, plan.endCard!.t0 + 1)!;
  assert.ok(at.s > 2.6);
});
