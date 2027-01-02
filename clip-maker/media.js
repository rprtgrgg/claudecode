// Reading the video, listening, and talking to Groq. The picture never leaves this browser.
import { splits, tidy, loudness, SCHEMA } from './find.js';
const base = new URL('.', import.meta.url).href, sleep = ms => new Promise(r => setTimeout(r, ms));
// a short rest so the page stays alive; unlike a timer, this is not slowed down when the tab is in the background
export const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r() }; c.port2.postMessage(0) });
let MB; export const mb = () => MB ||= import('./vendor/mediabunny.mjs');

export async function openFile(file) {
  const m = await mb(), input = new m.Input({ source: new m.BlobSource(file), formats: m.ALL_FORMATS }); let v, a, dur;
  try { v = await input.getPrimaryVideoTrack(); a = await input.getPrimaryAudioTrack(); dur = await input.computeDuration() } catch { throw Error('This file could not be read. Use an MP4, MOV or WebM video.') }
  if (!v) throw Error('This file has no picture. Choose a video, not a sound file.'); if (!a) throw Error('This video has no sound, so there is nothing to listen to.');
  if (!await v.canDecode()) throw Error('This browser cannot open this kind of video (often HEVC, from a phone). Use the latest Chrome, or save the video as a normal MP4 (H.264) first.');
  if (!await a.canDecode()) throw Error('This browser cannot read the sound in this video. Save it as a normal MP4 (H.264 and AAC) first.');
  return { file, input, v, a, dur, w: v.displayWidth, h: v.displayHeight };
}
// 16 kHz mono of one part of the video, read piece by piece so a long video does not fill the memory
export async function sound(src, from, to, tick, stopped) {
  const m = await mb(), out = new Float32Array(Math.ceil((to - from) * 16000)), sink = new m.AudioBufferSink(src.a); let last = 0;
  for await (const { buffer: b, timestamp: t } of sink.buffers(from, to)) { if (stopped()) throw 'stop'; const k = b.sampleRate / 16000, C = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), i0 = Math.max(0, Math.ceil((t - from) * 16000)), i1 = Math.min(out.length, Math.ceil((t - from + b.duration) * 16000));
    for (let i = i0; i < i1; i++) { const p = (i / 16000 + from - t) * b.sampleRate; let x = Math.max(0, Math.floor(p)), y = Math.min(b.length, Math.max(x + 1, Math.floor(p + k))), s = 0; for (let j = x; j < y; j++) for (const c of C) s += c[j]; out[i] = y > x ? s / (y - x) / C.length : 0 }
    if (performance.now() - last > 120) { last = performance.now(); tick((t - from) / (to - from)); await breathe() } }
  return out;
}
function wav(pcm) { let pk = .01; for (const v of pcm) if (Math.abs(v) > pk) pk = Math.abs(v); const g = Math.min(12, .9 / pk), b = new DataView(new ArrayBuffer(44 + pcm.length * 2)), t = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt())); t(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, pcm.length * 2, true); for (let i = 0; i < pcm.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i] * g)) * 32767, true); return new Blob([b], { type: 'audio/wav' }) }

export const API = 'https://api.groq.com/openai/v1/';
async function groq(path, key, body, json, wait, stopped) {     // waits by itself when Groq says to slow down
  for (let n = 0; ; n++) { let r; try { r = await fetch(API + path, { method: 'POST', headers: { Authorization: 'Bearer ' + key, ...(json ? { 'Content-Type': 'application/json' } : {}) }, body }) } catch { throw Error('Could not reach Groq. Check your internet, then try again.') }
    if (r.ok) return r.json(); const t = await r.text().catch(() => '');
    if (r.status === 401) throw Error('Groq did not accept the key. Copy it again in Settings.');
    if (r.status === 429) { const q = t.match(/try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?/i), s = Math.ceil(+r.headers.get('retry-after') || (q ? (+q[1] || 0) * 3600 + (+q[2] || 0) * 60 + (+q[3] || 0) : 0) || 30) + 1; if (s > 150 || n > 5) throw Object.assign(Error(`Groq’s free limit is used up. Try again in about ${Math.max(1, Math.ceil(s / 60))} minutes, or use a shorter part of the video.`), { limit: true }); for (let k = s; k > 0; k--) { if (stopped()) throw 'stop'; wait(k); await sleep(1000) } continue }
    throw Object.assign(Error(`Groq could not finish this (error ${r.status}).`), { status: r.status, text: t }) }
}
export async function listen(pcm, from, o, say, stopped) {      // -> words, in the video's own time
  const dur = pcm.length / 16000, L = loudness(pcm, 16000, from), P = splits(dur, L.sil.map(([a, b]) => [a - from, b - from])), words = []; if (L.mute) return { words, loud: L };
  for (let i = 0; i < P.length; i++) { const [a, b] = P[i], cut = pcm.subarray(Math.round(a * 16000), Math.round(b * 16000)), part = P.length > 1 ? `, part ${i + 1} of ${P.length}` : ''; let h; say('Listening' + part, i / P.length);
    if (o.key) { const f = new FormData(); f.append('file', wav(cut), 'voice.wav'); f.append('model', 'whisper-large-v3-turbo'); f.append('response_format', 'verbose_json'); f.append('timestamp_granularities[]', 'word'); f.append('timestamp_granularities[]', 'segment'); f.append('temperature', '0'); if (o.lang) f.append('language', o.lang); const j = await groq('audio/transcriptions', o.key, f, false, s => say(`Groq needs a short break: ${s} seconds`, i / P.length), stopped); const no = (j.segments || []).filter(s => s.no_speech_prob > .6 && s.avg_logprob < -.7); h = { words: (j.words || []).filter(w => !no.some(s => w.start >= s.start - .05 && w.end <= s.end + .05)), text: (j.segments || []).filter(s => !no.includes(s)).map(s => s.text).join(' ') || j.text || '' } }   // parts that Groq itself marks as not speech are left out
    else h = await hearHere(cut.slice(), o.lang, t => say(t + part, i / P.length));
    if (stopped()) throw 'stop'; words.push(...tidy(h.words, h.text, L.sil, from + a)) }
  return { words, loud: L };
}
let W; function hearHere(pcm, lang, say) { return new Promise((ok, no) => { W ||= new Worker(base + 'listen.js', { type: 'module' }); W.onmessage = e => { const m = e.data; m.say ? say(m.say) : m.error ? no(Error('The free listener could not run on this device. Add a free Groq key in Settings.')) : ok(m) }; W.onerror = () => { W = null; no(Error('The free listener could not start. Add a free Groq key in Settings.')) }; W.postMessage({ pcm, lang }, [pcm.buffer]) }) }

export async function choose(messages, key, wait, stopped, model = 'openai/gpt-oss-120b', again = true) {    // the AI reads one page of the transcript
  try { const j = await groq('chat/completions', key, JSON.stringify({ model, messages, temperature: .4, reasoning_effort: 'low', include_reasoning: false, max_completion_tokens: 2600, response_format: { type: 'json_schema', json_schema: { name: 'clips', strict: true, schema: SCHEMA } } }), true, wait, stopped); return JSON.parse(j.choices[0].message.content).clips || [] }
  catch (e) { if (e === 'stop' || e.limit || !again || /key|internet/.test(e.message)) throw e; console.warn('Second try', e, e.text); return choose(messages, key, wait, stopped, 'openai/gpt-oss-20b', false) }   // a broken answer, or the big model is busy
}

// ---- faces ----
let net; export async function faces(img, w, h) {               // YuNet: [{x,y,w,h,s}] in 0-1 of the picture, biggest first
  const ort = await import('./vendor/ort.mjs'); if (!net) { ort.env.wasm.wasmPaths = base + 'vendor/'; ort.env.wasm.numThreads = 1; net = await ort.InferenceSession.create(base + 'assets/yunet.onnx') }
  const N = 640, k = N / Math.max(w, h), c = faces.c ||= new OffscreenCanvas(N, N), x = c.getContext('2d', { willReadFrequently: true }); x.fillRect(0, 0, N, N); x.drawImage(img, 0, 0, w * k, h * k); const d = x.getImageData(0, 0, N, N).data, t = new Float32Array(3 * N * N); for (let i = 0; i < N * N; i++) { t[i] = d[i * 4 + 2]; t[i + N * N] = d[i * 4 + 1]; t[i + 2 * N * N] = d[i * 4] }
  const o = await net.run({ input: new ort.Tensor('float32', t, [1, 3, N, N]) }), F = []; for (const s of [8, 16, 32]) { const q = N / s, C = o['cls_' + s].data, O = o['obj_' + s].data, B = o['bbox_' + s].data; for (let i = 0; i < q * q; i++) { const sc = Math.sqrt(Math.max(0, Math.min(1, C[i])) * Math.max(0, Math.min(1, O[i]))); if (sc > .65) { const bw = Math.exp(B[i * 4 + 2]) * s, bh = Math.exp(B[i * 4 + 3]) * s; F.push({ x: ((i % q + B[i * 4]) * s - bw / 2) / k / w, y: ((Math.floor(i / q) + B[i * 4 + 1]) * s - bh / 2) / k / h, w: bw / k / w, h: bh / k / h, s: sc }) } } }
  const R = []; for (const f of F.sort((a, b) => b.s - a.s)) if (!R.some(r => { const ix = Math.min(r.x + r.w, f.x + f.w) - Math.max(r.x, f.x), iy = Math.min(r.y + r.h, f.y + f.h) - Math.max(r.y, f.y); return ix > 0 && iy > 0 && ix * iy > .3 * Math.min(r.w * r.h, f.w * f.h) })) R.push(f); return R.sort((a, b) => b.w * b.h - a.w * a.h);
}

// Watch one clip: find the camera changes and who is in each shot, so the tall picture follows the right thing.
const med = A => [...A].sort((a, b) => a - b)[Math.floor(A.length / 2)];
export async function watch(src, s, e, tick, stopped) {
  const m = await mb(), W = Math.min(640, src.w), H = Math.round(W * src.h / src.w / 2) * 2, sink = new m.CanvasSink(src.v, { width: W, height: H, fit: 'fill', poolSize: 2 }), tiny = new OffscreenCanvas(32, 18), tx = tiny.getContext('2d', { willReadFrequently: true }), cuts = [s], seen = []; let prev = null, hist = [], next = s, lastY = performance.now();
  for await (const { canvas, timestamp: t } of sink.canvases(s, e)) { if (stopped()) throw 'stop'; tx.drawImage(canvas, 0, 0, 32, 18); const d = tx.getImageData(0, 0, 32, 18).data; if (prev) { let q = 0; for (let i = 0; i < d.length; i += 4) q += Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2]); q /= 32 * 18 * 3; const base = hist.length ? med(hist) : 0; if (q > 12 && q > base * 4 + 4 && t - cuts.at(-1) > .2) { cuts.push(t); next = t } hist.push(q); if (hist.length > 24) hist.shift() } prev = d;
    if (t >= next) { seen.push({ t, f: (await faces(canvas, W, H)).filter(f => f.h > .05) }); next = t + .6 } if (performance.now() - lastY > 80) { lastY = performance.now(); tick((t - s) / (e - s)); await breathe() } }
  return cuts.map((a, i) => shot(src, a, cuts[i + 1] ?? e + 1, seen.filter(q => q.t >= a && q.t < (cuts[i + 1] ?? 1e9))));
}
export function shot(src, s, e, seen) {
  const ar = src.w / src.h, cw = Math.min(1, 9 / 16 / ar), o = { s, e, kind: 'whole', x: .5, y: .4, fh: 0 }, big = seen.filter(q => q.f.length).map(q => ({ t: q.t, f: q.f[0] })); if (ar <= .62) o.kind = 'one';
  if (!big.length || big.length < seen.length * .34) return o;
  const two = seen.filter(q => q.f.length > 1 && q.f[1].h > q.f[0].h * .5), many = seen.filter(q => q.f.length > 2 && q.f[2].h > q.f[0].h * .6), mid = f => f.x + f.w / 2;
  if (many.length > seen.length * .5) return { ...o, kind: ar <= .62 ? 'one' : 'whole' };
  if (two.length >= seen.length * .5 && ar > .62) { const P = two.map(q => q.f.slice(0, 2).sort((a, b) => a.x - b.x)), A = [0, 1].map(k => ({ x: med(P.map(p => mid(p[k]))), y: med(P.map(p => p[k].y + p[k].h / 2)), fh: med(P.map(p => p[k].h)), fw: med(P.map(p => p[k].w)) })), gap = A[1].x - A[0].x;
    if (gap + (A[0].fw + A[1].fw) / 2 < cw * .9) return { ...o, kind: 'one', x: (A[0].x + A[1].x) / 2, y: (A[0].y + A[1].y) / 2, fh: .3 }; return { ...o, kind: 'two', x: A[0].x, y: A[0].y, fh: A[0].fh, pair: A } }
  const X = big.map(q => mid(q.f)), S = [...X].sort((a, b) => a - b), r = { ...o, kind: 'one', x: med(X), y: med(big.map(q => q.f.y + q.f.h / 2)), fh: med(big.map(q => q.f.h)) };
  if (S[Math.floor(S.length * .9)] - S[Math.floor(S.length * .1)] > cw * .2) r.path = big.map((q, i) => { let a = 0, n = 0; for (let k = i - 2; k <= i + 2; k++) if (big[k]) { const w = 3 - Math.abs(k - i); a += mid(big[k].f) * w; n += w } return [q.t, a / n] }); return r;
}
