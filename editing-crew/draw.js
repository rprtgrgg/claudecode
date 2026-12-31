// One function draws a frame: the preview and the exported file both use it, so they match.
import { clipAt, toOut, kept, norm, SMALL } from './crew.js';
export const SHAPES = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] };
export const LOOKS = {
  clean: { name: 'Clean', accent: '#ffc933', cap: { y: .735, size: 1, upper: true, hl: 'word' }, grade: null, zoom: .07 },
  cinematic: { name: 'Cinematic', accent: '#f2d7a0', cap: { y: .75, size: .85, upper: false, hl: 'word' }, grade: 'cine', bars: true, zoom: .04 },
  upbeat: { name: 'Upbeat', accent: '#3df07c', cap: { y: .72, size: 1.15, upper: true, hl: 'box' }, grade: 'vivid', zoom: .12 },
  story: { name: 'Story', accent: '#ffffff', cap: { y: .74, size: .9, upper: false, hl: 'fade' }, grade: 'warm', zoom: .05 } };
const D = '"Bricolage Grotesque",sans-serif', B = '"Hanken Grotesk",sans-serif', cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), out = t => 1 - Math.pow(1 - cl(t), 3), back = t => { t = cl(t); const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2) };
const rr = (x, a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, Math.max(0, Math.min(r, w / 2, h / 2))) };

let soft = null;
export function layout(P, W, H) {                          // where the picture goes for this shape
  const f = P.frame, sw = P.sw, sh = P.sh, c = Math.max(W / sw, H / sh), tall = H > W, chin = f.box ? f.box[3] * sh * c : H * .55, cx = f.box ? (f.box[0] + f.box[2]) / 2 * sw * c : sw * c / 2, cy = f.box ? (f.box[1] + f.box[3]) / 2 * sh * c : sh * c / 2;
  return { c, low: tall && f.auto && chin > .6 * H, chin, cx, cy };
}
function picture(x, P, W, H, src, i, bg) {
  if (P.sw / P.sh < W / H * .7) {                          // a tall video in a wider shape: whole picture, soft copy of it behind
    const z = (P.frame.zoom || 1) * (i % 2 ? 1 + P.look.zoom : 1), h = H * z, w = h * P.sw / P.sh, c = W / P.sw * 1.1; x.fillStyle = bg; x.fillRect(0, 0, W, H); if (!src) return;
    soft ||= document.createElement('canvas'); soft.width = 48; soft.height = Math.round(48 * H / W); const s = soft.getContext('2d'), bw = 52, bh = bw * P.sh / P.sw; s.imageSmoothingQuality = 'high'; src(s, -2, -(bh - soft.height) * .4, bw, bh); x.imageSmoothingQuality = 'high'; x.drawImage(soft, 0, 0, W, H); x.fillStyle = 'rgba(10,10,12,.5)'; x.fillRect(0, 0, W, H);
    const cy = P.frame.box ? (P.frame.box[1] + P.frame.box[3]) / 2 : .5; x.save(); x.beginPath(); x.rect((W - Math.min(W, H * P.sw / P.sh * Math.max(1, (P.frame.zoom || 1)))) / 2, 0, Math.min(W, H * P.sw / P.sh * Math.max(1, (P.frame.zoom || 1))), H); x.clip(); src(x, (W - w) / 2, cl(H * .5 - cy * h, H - h, 0) - (P.frame.dy || 0) * H, w, h); x.restore(); return }
  const L = layout(P, W, H), k = (L.low ? 1.03 : 1) * (P.frame.zoom || 1) * (i % 2 ? 1 + P.look.zoom : 1), w = P.sw * L.c * k, h = P.sh * L.c * k, tx = cl(L.cx * k - W / 2, 0, w - W);
  let ty = L.low ? L.chin * k - .578 * H : cl(L.cy * k - H * (H > W ? .4 : .45), 0, h - H); ty -= (P.frame.dy || 0) * H; x.fillStyle = bg; x.fillRect(0, 0, W, H); if (src) src(x, -tx, -ty, w, h);
  const gap = h - ty < H - 1 || L.low; if (gap) { const y1 = Math.min(H, h - ty), g = x.createLinearGradient(0, y1 - H * .2, 0, Math.min(H, y1)); g.addColorStop(0, 'rgba(21,18,15,0)'); g.addColorStop(1, bg); x.fillStyle = g; x.fillRect(0, y1 - H * .2, W, H) }
}
function grade(x, W, H, g) { if (!g) return; const p = (m, c, a) => { x.globalCompositeOperation = m; x.globalAlpha = a; x.fillStyle = c; x.fillRect(0, 0, W, H) }; x.save(); if (g === 'cine') { p('soft-light', '#0d3b4a', .35); p('soft-light', '#ffb36b', .22) } if (g === 'vivid') { p('overlay', '#8c7f78', .3); p('soft-light', '#ffffff', .14) } if (g === 'warm') { p('soft-light', '#ffbe85', .32) } x.restore() }
function lines(x, words, max, sp) { const L = [[]]; let w = 0; for (const q of words) { q.m = x.measureText(q.t).width; if (w + q.m > max && L.at(-1).length) { L.push([]); w = 0 } L.at(-1).push(q); w += q.m + sp } return L }

function caption(x, P, W, H, it, t, u) {
  const S = P.cap, wid = it.w ? it.w.map(i => P.byId[i]).filter(q => q && kept(P.clips, q)) : [], up = S.upper; let ws;
  if (it.text != null) { const p = it.text.split(/\s+/).filter(Boolean), d = (it.o1 - it.o0) / Math.max(1, p.length); ws = p.map((q, i) => ({ t: q, a: it.o0 + d * i, b: it.o0 + d * (i + 1) })) } else ws = wid.map(q => ({ t: q.w, a: toOut(P.clips, q.s), b: toOut(P.clips, q.e) }));
  ws = ws.map(q => ({ ...q, t: q.t.replace(/[.,;:]+$/, '') })).filter(q => q.t); if (!ws.length) return; if (up) ws.forEach(q => q.t = q.t.toUpperCase());
  let fs = 78 * S.size * u; const max = W * (W > H ? .7 : .86); x.font = `800 ${fs}px ${D}`; let L = lines(x, ws, max, fs * .24); if (L.length > 2) { fs *= .8; x.font = `800 ${fs}px ${D}`; L = lines(x, ws, max, fs * .24) }
  const lh = fs * 1.12, a = out((t - it.o0) / .14), y0 = H * (it.y ?? (H > W ? S.y : Math.max(S.y, .84))); x.save(); x.globalAlpha = a; x.translate(W / 2, y0); x.scale(.92 + .08 * back((t - it.o0) / .18), .92 + .08 * back((t - it.o0) / .18)); x.textBaseline = 'middle'; x.textAlign = 'left'; x.lineJoin = 'round';
  L.forEach((l, r) => { let X = -(l.reduce((s, q) => s + q.m, 0) + (l.length - 1) * fs * .24) / 2; for (const q of l) { const on = t >= q.a - .03 && t < Math.max(q.b, q.a + .12), Y = r * lh; if (S.hl === 'box' && on) { x.fillStyle = P.accent; rr(x, X - fs * .14, Y - lh * .5, q.m + fs * .28, lh, fs * .16); x.fill(); x.fillStyle = '#0c0d0e'; x.fillText(q.t, X, Y) } else { x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = fs * .13; x.strokeText(q.t, X, Y); x.fillStyle = S.hl === 'word' && on ? P.accent : S.hl === 'fade' && t < q.a - .03 ? 'rgba(255,255,255,.45)' : '#fff'; x.fillText(q.t, X, Y) } X += q.m + fs * .24 } }); x.restore();
}
function title(x, P, W, H, it, t, u) {
  const p = it.text.split(/\s+/).filter(Boolean); if (!p.length) return; const y = H * (it.y ?? (W > H ? .78 : .7)), a = cl((t - it.o0) / .28), z = cl((it.o1 - t) / .12), sc = it.size || 1; let b = 0; p.forEach((w, i) => { if ((SMALL.has(norm(w)) ? 0 : w.length) + (/\d/.test(w) ? 1 : 0) + (/[A-Z]{2}/.test(w) ? 6 : 0) > (SMALL.has(norm(p[b])) ? 0 : p[b].length + (/[A-Z]{2}/.test(p[b]) ? 6 : 0))) b = i });
  const num = p.findIndex(w => /^\d/.test(w)), R = num >= 0 ? [[p.join(' '), 1]] : [[p.slice(0, b).join(' '), 0], [p[b], 1], [p.slice(b + 1).join(' '), 0]].filter(r => r[0]); let hf = 190 * sc * u; const main = R.find(r => r[1])[0]; x.font = `800 ${hf}px ${D}`; hf *= Math.min(1, W * .84 / x.measureText(main).width); const sf = Math.max(hf * .36, 46 * u), hs = R.map(r => (r[1] ? hf * .98 : sf * 1.25)), h = hs.reduce((q, v) => q + v, 0); let Y = y - h / 2;
  x.save(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.globalAlpha = Math.min(out(a * 2), z); let dx = 0, dy = 0, s = 1; const an = it.an || 'pop'; if (an === 'pop') s = .6 + .4 * back(a); if (an === 'rise') dy = (1 - out(a)) * 90 * u; if (an === 'slide') dx = (1 - out(a)) * -W * .4; if (an === 'stamp') s = 1 + (1 - out(a)) * .9; x.translate(W / 2 + dx, y + dy); x.scale(s, s); x.translate(-W / 2, -y); if (an === 'wipe') { x.beginPath(); x.rect(0, 0, W * out(a * 1.1), H); x.clip() }
  x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 26 * u; R.forEach(([w, big], i) => { x.font = big ? `800 ${hf}px ${D}` : `700 ${sf}px ${B}`; x.fillStyle = big ? '#fff' : P.accent; x.fillText(w, W / 2, Y + hs[i] / 2); Y += hs[i] }); x.restore();
}
function card(x, P, W, H, it, t, u) {
  const a = (t - it.o0) / .35, z = cl((it.o1 - t) / .18), y = H * (it.y ?? (W > H ? .62 : .632)), sc = (it.size || 1) * u; x.save(); x.globalAlpha = z; x.textBaseline = 'middle'; x.textAlign = 'left';
  if (it.kind === 'name') { const f = 74 * sc, g = 33 * sc, X = W * .065 - (1 - out(a)) * 300 * u; x.globalAlpha = z * out(a); x.font = `800 ${f}px ${D}`; const w = x.measureText(it.text).width + f * .7; x.fillStyle = '#121315'; rr(x, X, y - f * .75, w, f * 1.4, f * .16); x.fill(); x.fillStyle = '#fff'; x.fillText(it.text, X + f * .35, y - f * .03); if (it.sub) { x.font = `700 ${g}px ${B}`; const w2 = (x.measureText(it.sub).width + g * 1.2) * out(a - .5); x.save(); rr(x, X, y + f * .72, Math.max(1, w2), g * 1.75, g * .3); x.fillStyle = P.accent; x.fill(); x.clip(); x.fillStyle = '#0c0d0e'; x.fillText(it.sub, X + g * .6, y + f * .72 + g * .9); x.restore() } }
  else if (it.kind === 'price') { const m = it.text.match(/^([^\d]*)([\d,.]+)(.*)$/), f = 170 * sc, k = out(a * .5), v = m ? parseFloat(m[2].replace(/,/g, '')) : 0, s = m ? m[1] + (m[2].includes('.') ? (v * k).toFixed(m[2].split('.')[1].length) : Math.round(v * k).toLocaleString('en-US')) + m[3] : it.text; x.font = `800 ${f}px ${D}`; const w = x.measureText(it.text).width + f * .6; x.translate(W / 2, y); x.scale(back(a), back(a)); x.fillStyle = P.accent; rr(x, -w / 2, -f * .62, w, f * 1.24, f * .2); x.fill(); x.fillStyle = '#0c0d0e'; x.textAlign = 'center'; x.fillText(s, 0, f * .03) }
  else if (it.kind === 'cta') { const f = 66 * sc; x.font = `800 ${f}px ${D}`; const w = x.measureText(it.text).width + f * 1.6, b = cl((t - it.o0 - .8) / .25), s = back(a) * (1 - .08 * Math.sin(b * Math.PI)); x.translate(W / 2, y); x.scale(s, s); x.fillStyle = b > .5 ? '#fff' : P.accent; rr(x, -w / 2, -f * .85, w, f * 1.7, f); x.fill(); x.fillStyle = '#0c0d0e'; x.textAlign = 'center'; x.fillText(it.text, 0, f * .04) }
  else { const T = it.text.split(/\s*,\s*/).filter(Boolean), list = it.kind === 'list', f = (list ? 54 : 50) * sc; x.font = `700 ${f}px ${B}`; const at = T.map((_, i) => it.at?.[i] != null ? toOut(P.clips, it.at[i]) : it.o0 + i * .3);
    if (list) { const w = Math.max(...T.map(q => x.measureText(q).width)) + f * 2.4, h = f * 1.7, y0 = y - (T.length - 1) * h * .55; T.forEach((q, i) => { const b = back((t - at[i]) / .3); if (t < at[i]) return; x.save(); x.translate(W / 2, y0 + i * h * 1.1); x.scale(b, b); x.fillStyle = '#121315'; rr(x, -w / 2, -h / 2, w, h, f * .3); x.fill(); x.fillStyle = P.accent; x.beginPath(); x.arc(-w / 2 + f * .95, 0, f * .5, 0, 7); x.fill(); x.fillStyle = '#0c0d0e'; x.textAlign = 'center'; x.fillText(i + 1, -w / 2 + f * .95, f * .04); x.textAlign = 'left'; x.fillStyle = '#fff'; x.fillText(q, -w / 2 + f * 1.8, f * .04); x.restore() }) }
    else { const M = T.map(q => x.measureText(q).width + f * 1.1), g = f * .35; let w = M.reduce((s, v) => s + v + g, -g), k = Math.min(1, W * .9 / w), X = -w / 2; x.translate(W / 2, y); x.scale(k, k); T.forEach((q, i) => { const b = back((t - at[i]) / .3); if (t >= at[i]) { x.save(); x.translate(X + M[i] / 2, 0); x.scale(b, b); x.fillStyle = '#fff'; rr(x, -M[i] / 2, -f * .85, M[i], f * 1.7, f * .4); x.fill(); x.fillStyle = '#0c0d0e'; x.textAlign = 'center'; x.fillText(q, 0, f * .04); x.restore() } X += M[i] + g }) } }
  x.restore();
}
export function prep(p) {                                  // the project, ready to draw: output times worked out once
  const P = { ...p, byId: Object.fromEntries(p.words.map(w => [w.id, w])) }; P.items = p.items.map(i => ({ ...i, o0: toOut(p.clips, i.s), o1: toOut(p.clips, i.e) })).filter(i => i.lane === 'sfx' ? kept(p.clips, { s: i.s, e: i.s }) : i.o1 - i.o0 > .06); return P;
}
export function draw(x, P, t, src) {
  const [W, H] = SHAPES[P.shape], u = Math.min(W, H) / 1080, a = clipAt(P.clips, t); x.setTransform(x.canvas.width / W, 0, 0, x.canvas.height / H, 0, 0); if (!a) { x.fillStyle = '#15120f'; x.fillRect(0, 0, W, H); return }
  picture(x, P, W, H, src, a.i, '#15120f'); grade(x, W, H, P.look.grade); if (P.look.bars && H > W) { x.fillStyle = '#000'; x.fillRect(0, 0, W, H * .055); x.fillRect(0, H * .945, W, H) }
  const on = P.items.filter(i => t >= i.o0 && t < i.o1), T = on.filter(i => i.lane === 'ttl'); for (const i of on) if (i.lane === 'gfx') card(x, P, W, H, i, t, u);
  if (!T.length && P.cap.on !== false) for (const i of on) if (i.lane === 'cap') caption(x, P, W, H, i, t, u); for (const i of T) title(x, P, W, H, i, t, u);
}
