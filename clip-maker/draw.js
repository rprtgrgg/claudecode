// One function draws a frame. The preview and the saved file both use it, so they match.
export const W = 1080, H = 1920, FONT = 'Archivo, "Arial Black", sans-serif';
const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = t => 1 - Math.pow(1 - cl(t), 3);
const at = (s, t) => { const P = s.path; if (!P) return s.x; if (t <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (t < P[i][0]) { const k = (t - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k } return P.at(-1)[1] };
function face(x, src, sw, sh, X, Y, bw, bh, cx, cy, ch, up) {   // fill a box with the picture, centred on a face; ch = how much of the height is used
  const s = Math.max(bh / (sh * ch), bw / sw), w = sw * s, h = sh * s; x.save(); x.beginPath(); x.rect(X, Y, bw, bh); x.clip(); src(x, X - cl(cx * w - bw / 2, 0, w - bw), Y - cl(cy * h - bh * up, 0, h - bh), w, h); x.restore();
}
let soft; function picture(x, src, sw, sh, t, shot, want) {
  x.fillStyle = '#0b1512'; x.fillRect(0, 0, W, H); if (!src) return; let k = want === 'auto' ? shot?.kind || 'one' : want; if (k === 'two' && !shot?.pair) k = 'one'; x.imageSmoothingQuality = 'high';
  if (k === 'one') { const fh = shot?.fh || 0; face(x, src, sw, sh, 0, 0, W, H, shot ? at(shot, t) : .5, shot?.y ?? .4, fh ? cl(fh / .2, .62, 1) : 1, .38); return }
  if (k === 'two') { const gap = shot.pair[1].x - shot.pair[0].x; shot.pair.forEach((f, i) => { const hmax = Math.min(1, gap * 1.25 * sw / sh / (W / (H / 2))); face(x, src, sw, sh, 0, i * H / 2, W, H / 2, f.x, f.y, cl(f.fh / .34, .35, Math.max(.35, hmax)), .44) }); x.fillStyle = '#0b1512'; x.fillRect(0, H / 2 - 3, W, 6); return }
  soft ||= Object.assign(document.createElement('canvas'), { width: 36, height: 64 }); const g = soft.getContext('2d'), b = 64 * sw / sh; g.imageSmoothingQuality = 'high'; src(g, 18 - Math.max(36, b) / 2, 0, Math.max(36, b), Math.max(36, b) * sh / sw); x.drawImage(soft, 0, 0, W, H); x.fillStyle = 'rgba(8,16,13,.5)'; x.fillRect(0, 0, W, H); const s = Math.min(W / sw, H / sh); src(x, (W - sw * s) / 2, sh * s > H * .7 ? (H - sh * s) / 2 : H * .44 - sh * s / 2, sw * s, sh * s);
}
function rows(x, words, max, sp) { const R = [[]]; let w = 0; for (const q of words) { q.m = x.measureText(q.t).width; if (w + q.m > max && R.at(-1).length) { R.push([]); w = 0 } R.at(-1).push(q); w += q.m + sp } return R }
function even(x, words, max, sp) {                       // same number of lines, as equal as possible, so no word is left alone
  const n = rows(x, words, max, sp).length; if (n < 2) return rows(x, words, max, sp); let lo = max / n, hi = max; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; rows(x, words, m, sp).length > n ? lo = m : hi = m } return rows(x, words, hi, sp);
}
function caption(x, g, t, L, y) {
  let fs = 92 * L.size; const q = g.w.map(w => ({ ...w, t: (L.upper ? w.t.toUpperCase() : w.t).replace(/[.,;:]+$/, '') })).filter(w => w.t), set = () => { x.font = `${L.style === 'plain' ? 700 : 850} ${fs}px ${FONT}` }; if (!q.length) return; x.save(); set(); let R = even(x, q, W * .84, fs * .26); const wide = Math.max(...R.map(r => r.reduce((a, w) => a + w.m, 0) + (r.length - 1) * fs * .26)); if (R.length > 2 || wide > W * .88) { fs *= R.length > 2 ? .78 : W * .88 / wide; set(); R = even(x, q, W * .86, fs * .26) }
  const lh = fs * 1.14, k = .94 + .06 * ease((t - g.a) / .12); x.translate(W / 2, H * y - (R.length - 1) * lh / 2); x.scale(k, k); x.textBaseline = 'middle'; x.lineJoin = 'round';
  R.forEach((r, n) => { let X = -(r.reduce((a, w) => a + w.m, 0) + (r.length - 1) * fs * .26) / 2; const Y = n * lh; for (const w of r) { const on = t >= w.a - .03 && t < Math.max(w.b, w.a + .14); if (L.style === 'box' && on) { x.fillStyle = L.color; x.beginPath(); x.roundRect(X - fs * .15, Y - lh * .5, w.m + fs * .3, lh * .98, fs * .14); x.fill(); x.fillStyle = '#0b1512'; x.fillText(w.t, X, Y) } else { x.strokeStyle = 'rgba(0,0,0,.82)'; x.lineWidth = fs * (L.style === 'plain' ? .1 : .17); x.strokeText(w.t, X, Y); x.fillStyle = L.style === 'word' && on ? L.color : '#fff'; x.fillText(w.t, X, Y) } X += w.m + fs * .26 } }); x.restore();
}
function label(x, text, y, fs, bg, ink, max, weight) {          // centred text on paper strips, two lines if it can; returns where it ends
  const T = text.split(/\s+/).filter(Boolean).map(t => ({ t })); let R; for (; ; fs -= 3) { x.font = `${weight} ${fs}px ${FONT}`; R = even(x, T, max, fs * .26); if (R.length < 3 || fs <= 42) break } const lh = fs * 1.36; x.textBaseline = 'middle'; R.forEach((r, i) => { const s = r.map(w => w.t).join(' '), w = x.measureText(s).width; x.fillStyle = bg; x.beginPath(); x.roundRect(W / 2 - w / 2 - fs * .42, y + i * lh, w + fs * .84, lh + 1, fs * .16); x.fill() }); R.forEach((r, i) => { const s = r.map(w => w.t).join(' '); x.fillStyle = ink; x.fillText(s, W / 2 - x.measureText(s).width / 2, y + i * lh + lh * .53) }); return y + R.length * lh;
}
export const adText = L => 'Paid partnership' + (L.brand ? ' with ' + L.brand : '');
// t = time in the clip, T = time in the original video, src = function that draws the picture
export function draw(x, { clip, groups, shots, sw, sh, look, len }, t, T, src) {
  x.setTransform(x.canvas.width / W, 0, 0, x.canvas.height / H, 0, 0); x.textAlign = 'left'; const shot = shots?.findLast(s => T >= s.s - .001) || shots?.[0]; picture(x, src, sw, sh, T, shot, clip.frame);
  const g = look.caps && groups.find(g => t >= g.a - .02 && t < g.b); const split = shot?.pair && (clip.frame === 'auto' && shot.kind === 'two' || clip.frame === 'two'); if (g) caption(x, g, t, look, split ? .5 : look.y);
  let y = 150; if (look.paid && t < 5) y = label(x, adText(look), y, 38, 'rgba(11,21,18,.82)', '#fff', W * .8, 600) + 16;
  if (clip.hook && look.hook !== 'off' && (look.hook === 'all' || t < Math.min(5, len * .5))) { x.save(); x.globalAlpha = look.hook === 'all' ? 1 : 1 - cl((t - Math.min(5, len * .5) + .2) / .2); label(x, clip.hook, Math.max(y, split ? 150 : 190), split ? 52 : 62, '#fff', '#0b1512', W * .8, 800); x.restore() }
}
