// Sound, speech, face finding and the final file. Everything runs in this browser; only the voice goes out, and only with a Groq key.
import { clipAt, toOut, total, kept } from './crew.js';
import { draw, prep, SHAPES } from './draw.js';
const base = new URL('.', import.meta.url).href; let MB; export const mb = () => MB ||= import('./vendor/mediabunny.mjs');
let AC; export const ac = () => AC ||= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
const bufs = {}; export const load = f => bufs[f] ||= fetch(base + 'assets/' + f).then(r => { if (!r.ok) throw Error(f); return r.arrayBuffer() }).then(b => new OfflineAudioContext(2, 48000, 48000).decodeAudioData(b)).catch(e => { delete bufs[f]; throw e });

export async function voice(file) {                        // the take's sound: a buffer to play, and 16 kHz mono to listen to
  let buf; try { buf = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await file.arrayBuffer()) } catch { throw Error('This video has no sound that the browser can read. Try an MP4 or MOV from your phone.') }
  const o = new OfflineAudioContext(1, Math.ceil(buf.duration * 16000), 16000), s = o.createBufferSource(), h = o.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = 80; s.buffer = buf; s.connect(h).connect(o.destination); s.start(); return { buf, pcm: (await o.startRendering()).getChannelData(0) };
}
function wav(pcm) { const g = Math.min(12, .9 / Math.max(.01, pcm.reduce((m, v) => Math.max(m, Math.abs(v)), 0))), b = new DataView(new ArrayBuffer(44 + pcm.length * 2)), t = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt())); t(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, pcm.length * 2, true); for (let i = 0; i < pcm.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i] * g)) * 32767, true); return new Blob([b], { type: 'audio/wav' }) }

export async function hearGroq(pcm, key, lang, hint) {
  const f = new FormData(); f.append('file', wav(pcm), 'voice.wav'); f.append('model', 'whisper-large-v3-turbo'); f.append('response_format', 'verbose_json'); f.append('timestamp_granularities[]', 'word'); f.append('timestamp_granularities[]', 'segment'); f.append('temperature', '0'); if (lang) f.append('language', lang); if (hint) f.append('prompt', hint.slice(0, 600));
  let r; try { r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: f }) } catch { throw Error('Could not reach Groq. Check your internet and try again.') }
  if (r.status === 401) throw Error('Groq did not accept the key. Copy it again in Settings.'); if (r.status === 429) throw Error('Groq’s free limit is used up for now. Wait a minute and try again.'); if (r.status === 413) throw Error('This video is too long for Groq’s free plan. Try a shorter one.'); if (!r.ok) throw Error('Groq could not read the sound (error ' + r.status + ').');
  const j = await r.json(); return { words: j.words || [], text: (j.segments || []).map(s => s.text).join(' ') || j.text || '' };
}
let W; export function hearHere(pcm, lang, say) {          // free, no key: the speech model runs in a worker on this computer
  return new Promise((ok, no) => { W ||= new Worker(base + 'listen.js', { type: 'module' }); W.onmessage = e => { const m = e.data; m.say ? say(m.say, m.p) : m.error ? no(Error('The free listener could not run on this device (' + m.error + '). Add a Groq key in Settings.')) : ok(m) }; W.onerror = () => { W = null; no(Error('The free listener could not start. Add a Groq key in Settings.')) }; W.postMessage({ pcm, lang }) });
}

let net; export async function faceIn(canvasLike, w, h) {  // YuNet, 0-1 box
  const ort = await import('./vendor/ort.mjs'); if (!net) { ort.env.wasm.wasmPaths = base + 'vendor/'; ort.env.wasm.numThreads = 1; net = await ort.InferenceSession.create(base + 'assets/yunet.onnx') }
  const N = 640, k = N / Math.max(w, h), c = new OffscreenCanvas(N, N), x = c.getContext('2d', { willReadFrequently: true }); x.fillRect(0, 0, N, N); x.drawImage(canvasLike, 0, 0, w * k, h * k); const d = x.getImageData(0, 0, N, N).data, t = new Float32Array(3 * N * N); for (let i = 0; i < N * N; i++) { t[i] = d[i * 4 + 2]; t[i + N * N] = d[i * 4 + 1]; t[i + 2 * N * N] = d[i * 4] }
  const o = await net.run({ input: new ort.Tensor('float32', t, [1, 3, N, N]) }); let b = null, bs = .6; for (const s of [8, 16, 32]) { const q = N / s, C = o['cls_' + s].data, O = o['obj_' + s].data, B = o['bbox_' + s].data; for (let i = 0; i < q * q; i++) { const sc = Math.sqrt(Math.max(0, Math.min(1, C[i])) * Math.max(0, Math.min(1, O[i]))); if (sc > bs) { bs = sc; const cx = (i % q + B[i * 4]) * s, cy = (Math.floor(i / q) + B[i * 4 + 1]) * s, bw = Math.exp(B[i * 4 + 2]) * s, bh = Math.exp(B[i * 4 + 3]) * s; b = [(cx - bw / 2) / k / w, (cy - bh / 2) / k / h, (cx + bw / 2) / k / w, (cy + bh / 2) / k / h] } } } return b;
}

// one sound graph for playing and for the file
export function mix(ctx, P, V, B, from, when, dest) {
  const T = total(P.clips), nodes = [], at = t => when + t - from, lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .1; const mg = ctx.createGain(); mg.gain.value = .82; lim.connect(mg).connect(dest);
  const hp = ctx.createBiquadFilter(), cp = ctx.createDynamicsCompressor(), vg = ctx.createGain(); hp.type = 'highpass'; hp.frequency.value = 80; cp.threshold.value = -20; cp.ratio.value = 3; cp.attack.value = .005; cp.release.value = .15; vg.gain.value = V.gain * (P.voiceVol ?? 1); hp.connect(vg).connect(cp).connect(lim); let o = 0;
  for (const c of P.clips) { const d = c.e - c.s; if (o + d > from) { const skip = Math.max(0, from - o), s = ctx.createBufferSource(), g = ctx.createGain(), a = at(o + skip); s.buffer = V.buf; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(1, a + .012); g.gain.setValueAtTime(1, Math.max(a + .012, at(o + d) - .012)); g.gain.linearRampToValueAtTime(0, at(o + d)); s.connect(g).connect(hp); s.start(a, c.s + skip, d - skip); nodes.push(s) } o += d }
  const m = P.music, mb = m.on && B[m.track]; if (mb) { const s = ctx.createBufferSource(), g = ctx.createGain(), v = .3 * m.vol; s.buffer = mb; s.loop = true; const lo = m.duck ? v * .42 : v; g.gain.setValueAtTime(from < .1 ? 0 : lo, at(from)); g.gain.linearRampToValueAtTime(lo, at(from) + .25); if (m.duck) { const K = P.words.filter(w => kept(P.clips, w)); for (let i = 0; i < K.length; i++) { const a = toOut(P.clips, K[i].e), b = K[i + 1] ? toOut(P.clips, K[i + 1].s) : T; if (b - a > .7 && a > from) { g.gain.setTargetAtTime(v, at(a), .12); g.gain.setTargetAtTime(lo, at(Math.max(a, b - .25)), .08) } } } const f = Math.max(from, T - 1.2); g.gain.setTargetAtTime(0, at(f), .4); s.connect(g).connect(lim); s.start(at(from), from % mb.duration); s.stop(at(T)); nodes.push(s) }
  for (const i of P.items) if (i.lane === 'sfx' && i.o0 >= from - .02 && B['fx:' + i.name]) { const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = B['fx:' + i.name]; g.gain.value = .5 * i.vol; s.connect(g).connect(lim); s.start(Math.max(ctx.currentTime, at(i.o0))); nodes.push(s) }
  return { stop() { nodes.forEach(n => { try { n.stop() } catch { } }); lim.disconnect() } };
}

export async function exportFile(p, file, V, B, tick, stopped) {
  const m = await mb(), P = prep(p), T = total(P.clips), [W, H] = SHAPES[P.shape], FPS = 30, N = Math.floor(T * FPS), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { alpha: false });
  const oc = new OfflineAudioContext(2, Math.ceil(T * 48000), 48000); mix(oc, P, V, B, 0, 0, oc.destination); const snd = await oc.startRendering();
  if (!await m.canEncodeVideo('avc', { width: W, height: H, bitrate: 9e6 })) throw Error('This browser cannot save MP4 video. Use the latest Chrome, Edge or Safari.');
  let ac = 'aac'; if (!await m.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000 })) { try { (await import('./vendor/aac.mjs')).registerAacEncoder() } catch { ac = 'opus' } }
  const out = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new m.BufferTarget() }), vs = new m.CanvasSource(c, { codec: 'avc', bitrate: 9e6, keyFrameInterval: 2 }), as = new m.AudioBufferSource({ codec: ac, bitrate: 192e3 }); out.addVideoTrack(vs, { frameRate: FPS }); out.addAudioTrack(as); await out.start(); await as.add(snd);
  const times = Array.from({ length: N }, (_, i) => clipAt(P.clips, (i + .5) / FPS).src), inp = new m.Input({ source: new m.BlobSource(file), formats: m.ALL_FORMATS }); let it = null, slow = null, tr = null; try { tr = await inp.getPrimaryVideoTrack(); if (tr && await tr.canDecode()) it = new m.VideoSampleSink(tr).samplesAtTimestamps(times) } catch { }
  if (!it) { slow = document.createElement('video'); slow.muted = true; slow.playsInline = true; slow.src = URL.createObjectURL(file); await new Promise((r, n) => { slow.onloadeddata = r; slow.onerror = () => n(Error('The browser cannot open this video.')) }) }
  let last = null; try { for (let i = 0; i < N; i++) { if (stopped()) { await out.cancel(); return null } let src; if (it) { const s = (await it.next()).value; if (s) { last?.close(); last = s } src = last && ((g, a, b, w, h) => last.draw(g, a, b, w, h)) } else { slow.currentTime = times[i]; await new Promise(r => slow.requestVideoFrameCallback && !slow.seeking ? r() : slow.addEventListener('seeked', r, { once: true })); src = (g, a, b, w, h) => g.drawImage(slow, a, b, w, h) }
    draw(x, P, i / FPS, src); await vs.add(i / FPS, 1 / FPS); if (i % 5 === 0) { tick(i / N); await new Promise(r => setTimeout(r)) } } } finally { last?.close(); inp.dispose?.() }
  tick(1); await out.finalize(); return new Blob([out.target.buffer], { type: 'video/mp4' });
}
