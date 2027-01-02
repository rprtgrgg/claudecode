// Turning one clip into a tall MP4, on this device.
import { mb } from './media.js';
import { length, toSrc } from './find.js';
import { draw, W, H } from './draw.js';
export async function make(src, job, level, tick, stopped) {
  const m = await mb(), P = job.parts, len = length(P), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { alpha: false });
  if (!await m.canEncodeVideo('avc', { width: W, height: H, bitrate: 8e6 })) throw Error('This browser cannot save MP4 video. Use the latest Chrome, Edge or Safari on a computer.');
  // sound: the kept stretches joined, evened out
  const oc = new OfflineAudioContext(2, Math.ceil(len * 48000), 48000), cp = oc.createDynamicsCompressor(), vg = oc.createGain(), lim = oc.createDynamicsCompressor(), mg = oc.createGain(); vg.gain.value = Math.min(12, Math.max(.5, .2 / Math.max(.004, level))); cp.threshold.value = -20; cp.ratio.value = 2.5; lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .1; mg.gain.value = .85; vg.connect(cp).connect(lim).connect(mg).connect(oc.destination);
  const as0 = new m.AudioBufferSink(src.a); let o = 0; for (const p of P) { const g = oc.createGain(), d = p.e - p.s; g.gain.setValueAtTime(0, o); g.gain.linearRampToValueAtTime(1, o + .012); g.gain.setValueAtTime(1, o + d - .02); g.gain.linearRampToValueAtTime(0, o + d); g.connect(vg); for await (const { buffer, timestamp: t } of as0.buffers(p.s, p.e)) { const skip = Math.max(0, p.s - t), a = o + Math.max(0, t - p.s), left = Math.min(buffer.duration - skip, o + d - a); if (left <= 0) continue; const s = oc.createBufferSource(); s.buffer = buffer; s.connect(g); s.start(a, skip, left) } o += d }
  const snd = await oc.startRendering(); let codec = 'aac'; if (!await m.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000 })) { try { (await import('./vendor/aac.mjs')).registerAacEncoder() } catch { codec = 'opus' } }
  const out = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new m.BufferTarget() }), vs = new m.CanvasSource(c, { codec: 'avc', bitrate: 8e6, keyFrameInterval: 2 }), as = new m.AudioBufferSource({ codec, bitrate: 192e3 }), FPS = 30, N = Math.floor(len * FPS); out.addVideoTrack(vs, { frameRate: FPS }); out.addAudioTrack(as); await out.start(); await as.add(snd);
  const times = Array.from({ length: N }, (_, i) => toSrc(P, (i + .5) / FPS)), it = new m.VideoSampleSink(src.v).samplesAtTimestamps(times); let last = null, pause = performance.now();
  try { for (let i = 0; i < N; i++) { if (stopped()) { await out.cancel(); return null } const s = (await it.next()).value; if (s) { last?.close(); last = s } draw(x, { ...job, len }, i / FPS, last ? last.timestamp + 1e-4 : times[i], last && ((g, a, b, w, h) => last.draw(g, a, b, w, h))); await vs.add(i / FPS, 1 / FPS); if (performance.now() - pause > 100) { pause = performance.now(); tick(i / N); await new Promise(r => setTimeout(r)) } } } finally { last?.close(); it.return?.() }
  await out.finalize(); tick(1); return new Blob([out.target.buffer], { type: 'video/mp4' });
}
