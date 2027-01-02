// Watching the footage: stills, sharpness, sound and speech. Files are read a piece at a time, so 4K clips of several GB are fine.
let MB; export const mb = () => MB ||= import('../vendor/mediabunny.mjs');
const cl = (v, a, b) => Math.min(b, Math.max(a, v));
const wait = (p, ms) => Promise.race([p, new Promise((_, n) => setTimeout(() => n(Error('slow')), ms))]);

// DJI names carry the real time: DJI_20270102143205_0007_D.MP4. Phones often do too.
export function timeFromName(n) { const m = n.match(/(20\d\d)[-_]?([01]\d)[-_]?([0-3]\d)[-_ T]?([0-2]\d)[-_.:]?([0-5]\d)[-_.:]?([0-5]\d)/); if (!m) return 0; const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]); return isNaN(d) ? 0 : +d }

export async function open(file) {                          // -> item, or throws with a reason a person can read
  const it = { file, name: file.name, url: URL.createObjectURL(file), at: timeFromName(file.name), sure: false, key: file.name + '|' + file.size + '|' + file.lastModified }; it.sure = !!it.at; it.at ||= file.lastModified || 0;
  if (/^image\//.test(file.type) || /\.(jpe?g|png|webp|avif|heic|heif)$/i.test(file.name)) {
    try { const b = await createImageBitmap(file); const k = Math.min(1, 2160 / Math.max(b.width, b.height)); it.bmp = k < 1 ? await createImageBitmap(b, { resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'high' }) : b } catch { throw Error(/hei[cf]$/i.test(file.name) ? 'HEIC photos do not open in this browser. Save it as JPG first.' : 'This photo could not be opened.') }
    return { ...it, kind: 'photo', w: it.bmp.width, h: it.bmp.height, dur: 0 } }
  it.kind = 'video';
  try { const m = await mb(), inp = new m.Input({ source: new m.BlobSource(file), formats: m.ALL_FORMATS }), v = await inp.getPrimaryVideoTrack(), a = await inp.getPrimaryAudioTrack(); if (!v) throw Error('no picture');
    it.inp = inp; it.v = v; it.fast = await v.canDecode(); it.a = a && await a.canDecode() ? a : null; it.w = v.displayWidth; it.h = v.displayHeight; it.dur = await v.computeDuration();
    if (!it.sure) { try { const t = (await inp.getMetadataTags())?.date; if (t && +t > 1e12) it.at = +t } catch { } } }  // good for the order only: cameras disagree on the time zone, so it is never shown
  catch (e) { console.warn(file.name, e) }
  if (!it.fast) { const v = await player(it.url); it.w = v.videoWidth; it.h = v.videoHeight; it.dur = v.duration; v.removeAttribute('src') }
  if (!(it.dur > .3)) throw Error('This clip is too short to use.'); return it;
}
function player(url) { return wait(new Promise((ok, no) => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.onloadeddata = () => v.videoWidth ? ok(v) : no(Error('codec')); v.onerror = () => no(Error('codec')); v.src = url }), 20000).catch(() => { throw Error('this browser cannot read its H.265 picture. Use the latest Chrome or Safari, or set the camera to H.264.') }) }
export async function* framesAt(it, times, width = 480) {   // canvases at those times, oldest first
  if (it.fast) { const m = await mb(), s = new m.CanvasSink(it.v, { width, fit: 'contain', poolSize: 2 }); for await (const r of s.canvasesAtTimestamps(times)) yield r?.canvas || null; return }
  const v = await player(it.url), c = document.createElement('canvas'); c.width = width; c.height = Math.round(width * it.h / it.w); for (const t of times) { await wait(new Promise(r => { v.addEventListener('seeked', r, { once: true }); v.currentTime = t }), 8000).catch(() => { }); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); yield c } v.removeAttribute('src'); v.load();
}

const q = document.createElement('canvas'); q.width = 96; q.height = 54; const qx = q.getContext('2d', { willReadFrequently: true });
function measure(c, prev) { qx.drawImage(c, 0, 0, 96, 54); const d = qx.getImageData(0, 0, 96, 54).data, g = new Float32Array(96 * 54); let s = 0; for (let i = 0; i < g.length; i++) { g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; s += g[i] } const mean = s / g.length; let L = 0, V = 0, D = 0; for (let y = 1; y < 53; y++) for (let x = 1; x < 95; x++) { const i = y * 96 + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - 96] - g[i + 96]; L += l * l } for (let i = 0; i < g.length; i++) { V += (g[i] - mean) ** 2; if (prev) D += Math.abs(g[i] - prev[i]) } return { g, sharp: Math.sqrt(L / 5000) / (Math.sqrt(V / g.length) + 12), bright: mean / 255, diff: prev ? D / g.length / 255 : 0 } }

export async function look(it, seen) {                      // stills along the clip, with a score for each moment
  const keep = c => { const k = 240 / Math.max(c.width, c.height), o = document.createElement('canvas'); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k); const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o };
  if (it.kind === 'photo') { const m = measure(it.bmp); it.shots = [{ t: 0, c: keep(it.bmp), ...m, g: null }]; seen?.(it.shots[0].c); return }
  const n = Math.round(cl(it.dur / .8, 4, it.dur > 60 ? 48 : 28)), times = Array.from({ length: n }, (_, i) => +((i + .5) * it.dur / n).toFixed(3)); it.shots = []; let p = null, i = 0;
  for await (const c of framesAt(it, times, 480)) { const t = times[i++]; if (!c) continue; const m = measure(c, p); p = m.g; it.shots.push({ t, c: keep(c), sharp: m.sharp, bright: m.bright, diff: m.diff }); seen?.(it.shots.at(-1).c) }
  if (!it.shots.length) throw Error('No picture could be read from this clip.'); if (it.shots[1]) it.shots[0].diff = it.shots[1].diff;
}
// how good is a stretch: sharp, well lit, moving a little but not jerking
export function rate(it, s, e) { const S = it.shots.filter(x => x.t >= s - .3 && x.t <= e + .3), L = S.length ? S : [it.shots.reduce((a, b) => Math.abs(b.t - (s + e) / 2) < Math.abs(a.t - (s + e) / 2) ? b : a)]; const av = k => L.reduce((a, x) => a + x[k], 0) / L.length, b = av('bright'), d = av('diff'); return cl(av('sharp') / .9, 0, 1) * .5 + (1 - cl(Math.abs(b - .48) / .42, 0, 1)) * .3 + (1 - cl(Math.abs(d - .045) / .14, 0, 1)) * .2 }
export function bestWindow(it, len, from = 0, to = it.dur) { len = Math.min(len, to - from); if (it.kind === 'photo' || to - from <= len + .2) return [from, from + len]; let b = [from, -1]; const st = Math.max(.25, (to - from) / 60); for (let s = from; s <= to - len + .01; s += st) { const edge = s < .4 || s + len > it.dur - .4 ? .06 : 0, r = rate(it, s, s + len) - edge; if (r > b[1]) b = [s, r] } return [+b[0].toFixed(2), +(b[0] + len).toFixed(2)] }

// ---- sound ----
export async function sound(it, s, e) { if (!it.a) return null; const m = await mb(), sink = new m.AudioBufferSink(it.a), sr = it.a.sampleRate, ch = Math.min(2, it.a.numberOfChannels), n = Math.max(1, Math.ceil((e - s) * sr)), out = new AudioBuffer({ length: n, numberOfChannels: ch, sampleRate: sr }); for await (const { buffer: b, timestamp: t } of sink.buffers(s, e)) { const o = Math.round((t - s) * sr); for (let c = 0; c < ch; c++) { const d = b.getChannelData(Math.min(c, b.numberOfChannels - 1)), a = Math.max(0, -o), z = Math.min(d.length, n - o); if (z > a) out.getChannelData(c).set(d.subarray(a, z), o + a) } } return out }
export async function hear16(it, max = 900) {                // 16 kHz mono of the whole clip, for listening to speech
  if (!it.a) return; const m = await mb(), sink = new m.AudioBufferSink(it.a), D = Math.min(it.dur, max), N = Math.ceil(D * 16000), o = new Int16Array(N); for await (const { buffer: b, timestamp: t } of sink.buffers(0, D)) { const r = b.sampleRate / 16000, L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L, z = Math.floor(b.length / r), o0 = Math.round(t * 16000); for (let i = 0; i < z; i++) { const a = Math.floor(i * r), e = Math.min(b.length, Math.max(a + 1, Math.floor((i + 1) * r))); let s = 0; for (let k = a; k < e; k++) s += L[k] + R[k]; if (o0 + i >= 0 && o0 + i < N) o[o0 + i] = cl(s / 2 / (e - a), -1, 1) * 32767 } }
  it.pcm = o; it.loud = []; for (let i = 0; i < N; i += 8000) { let s = 0; const e = Math.min(N, i + 8000); for (let k = i; k < e; k++) s += o[k] * o[k]; it.loud.push(Math.sqrt(s / (e - i)) / 32768) }
}
export function wav(pcm) { let pk = 650; for (let i = 0; i < pcm.length; i++) { const v = Math.abs(pcm[i]); if (v > pk) pk = v } const g = Math.min(8, 29500 / pk), b = new DataView(new ArrayBuffer(44 + pcm.length * 2)), t = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt())); t(0, 'RIFF'); b.setUint32(4, 36 + pcm.length * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, pcm.length * 2, true); for (let i = 0; i < pcm.length; i++) b.setInt16(44 + i * 2, cl(pcm[i] * g, -32767, 32767), true); return new Blob([b], { type: 'audio/wav' }) }

// ---- contact sheets: 16 stills on one picture, each marked with its clip number and time ----
export function sheets(items) {
  const cells = []; items.forEach(it => { const n = it.kind === 'photo' ? 1 : it.dur <= 5 ? 2 : it.dur <= 12 ? 3 : it.dur <= 30 ? 4 : Math.min(12, Math.ceil(it.dur / 8)), S = it.shots, step = S.length / n; cells.push(Array.from({ length: n }, (_, i) => ({ it, s: S[Math.min(S.length - 1, Math.floor((i + .5) * step))] }))) });
  const pages = []; let cur = []; for (const g of cells) { if (cur.length + g.length > 16) { pages.push(cur); cur = [] } cur.push(...g) } if (cur.length) pages.push(cur);
  return pages.map(P => { const c = document.createElement('canvas'), rows = Math.ceil(P.length / 4); c.width = 1280; c.height = rows * 240; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 1280, c.height); P.forEach(({ it, s }, i) => { const X = i % 4 * 320, Y = Math.floor(i / 4) * 240, k = Math.min(312 / s.c.width, 206 / s.c.height), w = s.c.width * k, h = s.c.height * k; x.drawImage(s.c, X + (320 - w) / 2, Y + 30, w, h); x.fillStyle = '#ffe14d'; x.font = '700 23px sans-serif'; x.fillText(`#${it.n}` + (it.kind === 'photo' ? ' photo' : '  ' + s.t.toFixed(1) + 's'), X + 8, Y + 23) }); return { url: c.toDataURL('image/jpeg', .82), items: [...new Set(P.map(q => q.it))] } });
}

// ---- where the people are, so a tall crop keeps them in ----
let net; export async function faces(c) { const base = new URL('..', import.meta.url).href, ort = await import('../vendor/ort.mjs'); if (!net) { ort.env.wasm.wasmPaths = base + 'vendor/'; ort.env.wasm.numThreads = 1; net = await ort.InferenceSession.create(base + 'assets/yunet.onnx') }
  const N = 640, w = c.width, h = c.height, k = N / Math.max(w, h), o = new OffscreenCanvas(N, N), x = o.getContext('2d', { willReadFrequently: true }); x.fillRect(0, 0, N, N); x.drawImage(c, 0, 0, w * k, h * k); const d = x.getImageData(0, 0, N, N).data, t = new Float32Array(3 * N * N); for (let i = 0; i < N * N; i++) { t[i] = d[i * 4 + 2]; t[i + N * N] = d[i * 4 + 1]; t[i + 2 * N * N] = d[i * 4] }
  const r = await net.run({ input: new ort.Tensor('float32', t, [1, 3, N, N]) }), B = []; for (const s of [8, 16, 32]) { const q = N / s, C = r['cls_' + s].data, O = r['obj_' + s].data, X = r['bbox_' + s].data; for (let i = 0; i < q * q; i++) { const sc = Math.sqrt(cl(C[i], 0, 1) * cl(O[i], 0, 1)); if (sc > .65) B.push({ sc, x: (i % q + X[i * 4]) * s / k / w, y: (Math.floor(i / q) + X[i * 4 + 1]) * s / k / h, a: Math.exp(X[i * 4 + 2] + X[i * 4 + 3]) * s * s / k / k / w / h }) } } return B.sort((a, b) => b.sc * Math.sqrt(b.a) - a.sc * Math.sqrt(a.a)) }
export async function findFaces(it) { it.face = []; if (it.kind === 'photo') { const f = (await faces(it.shots[0].c))[0]; if (f) it.face.push({ t: 0, x: f.x, y: f.y }); return } const S = it.shots, st = Math.max(1, Math.floor(S.length / 6)); for (let i = Math.floor(st / 2); i < S.length; i += st) { const f = (await faces(S[i].c))[0]; if (f) it.face.push({ t: S[i].t, x: f.x, y: f.y }) } }
export function focus(it, s, e) { const F = (it.face || []).filter(f => it.kind === 'photo' || f.t > s - 1.5 && f.t < e + 1.5); if (F.length) { const m = k => F.map(f => f[k]).sort((a, b) => a - b)[F.length >> 1]; return [+m('x').toFixed(3), +m('y').toFixed(3)] } const g = it.note?.at; return [typeof g === 'number' && g >= 0 && g <= 1 ? g : .5, .45] }
