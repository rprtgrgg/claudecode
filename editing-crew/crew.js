// The editing decisions, with no drawing and no page in them. All times on words and items are in the ORIGINAL video's seconds,
// so when a cut changes, everything after it moves by itself.
const set = s => new Set(s.split(/\s+/).filter(Boolean));
export const SMALL = set(`ang ng mga sa si ni kay na pa ay o pero kasi kung kapag pag para dahil kaya habang saka tapos ba po nga naman lang din rin daw raw muna
sana ako ko akin akong aking ka ikaw mo iyo siya niya kami namin tayo natin kayo nyo niyo inyo sila nila ito nito to dito iyon yun yung yon nito may mas eh ah
ha ayun ayan isa isang rito talaga parang about the a an and or but of in on at for with my your his our i you we they he she it is are am was be so as this that then now
just very really from by if not no do did have has guys hi hello`);
const LEAN = set(`ang ng mga sa si ni kay para kung kapag pag dahil kasi pero yung nung noong nang mas napaka sobrang may walang hindi di huwag wag isang aking akong the a an my your our to of in on for with and or i`);
const ENCL = set('na pa ba po ho nga naman lang din rin daw raw yata pala muna ko mo ka siya niya natin namin nila nyo niyo');
const FILL = set('uh um uhm ah eh hmm mm oh'), LEAD = set('para and so then kasi mga na yung at');
const ORD = { una: 1, unang: 1, first: 1, pangalawa: 2, pangalawang: 2, ikalawa: 2, second: 2, pangatlo: 3, pangatlong: 3, ikatlo: 3, third: 3 };
const APPS = { tiktok: 'TikTok', facebook: 'Facebook', youtube: 'YouTube', instagram: 'Instagram', gohighlevel: 'GoHighLevel', ghl: 'GHL', claude: 'Claude', chatgpt: 'ChatGPT', canva: 'Canva', capcut: 'CapCut', messenger: 'Messenger', whatsapp: 'WhatsApp', notion: 'Notion', zapier: 'Zapier' };
const CTA = /^(i-?follow|follow|i-?comment|comment|subscribe|mag-?subscribe|i-?subscribe|i-?share|i-?save|i-?message|mag-?message)$/;
export const norm = w => String(w).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9-]/g, '');
let n0 = Date.now(); export const uid = () => (n0++).toString(36);
const ends = w => /[.!?]$/.test(w), stops = w => /[.,!?;:]$/.test(w);

// ---- sound ----
export function quiet(pcm, sr, min = .25) {
  const N = Math.round(sr * .02), L = []; for (let i = 0; i + N <= pcm.length; i += N) { let s = 0; for (let j = i; j < i + N; j++) s += pcm[j] * pcm[j]; L.push(Math.sqrt(s / N)) }
  const S = [...L].sort((a, b) => a - b), hi = S[Math.floor(S.length * .92)] || .01, lo = S[Math.floor(S.length * .08)] || 0, th = Math.max(hi * .07, Math.min(lo * 2.2, hi * .2)), out = []; let a = -1;
  for (let i = 0; i <= L.length; i++) { if (i < L.length && L[i] < th) { if (a < 0) a = i } else { if (a >= 0 && (i - a) * .02 >= min) out.push([a * .02, i * .02]); a = -1 } }
  return { sil: out, level: hi };
}
export function peaks(pcm, n) { const k = pcm.length / n, o = []; for (let i = 0; i < n; i++) { let m = 0; for (let j = Math.floor(i * k), e = Math.floor((i + 1) * k); j < e; j += 7) m = Math.max(m, Math.abs(pcm[j])); o.push(m) } const t = Math.max(...o, .01); return o.map(v => v / t) }

// ---- words ----
export function tidy(raw, text, sil, fix) {               // [{word,start,end}] from any listener, its full text for the punctuation
  let W = raw.map(x => ({ s: +x.start, e: +x.end, w: String(x.word).trim() })).filter(x => x.w && isFinite(x.s));
  if (text) { const T = text.trim().split(/\s+/); let i = 0; for (const x of W) { for (let k = i; k < Math.min(T.length, i + 4); k++) if (norm(T[k]) === norm(x.w)) { x.w = T[k]; i = k + 1; break } } }
  for (let i = 0; i < W.length; i++) { const x = W[i], nx = W[i + 1];
    for (const [p, q] of sil) { if (p <= x.s && x.s < q - .05 && q < x.e + .6) x.s = Math.max(0, q - .03); if (x.s < p && p < x.e) { x.e = p + .02; break } }
    if (nx && x.e > nx.s) x.e = Math.max(x.s + .06, nx.s); if (x.e < x.s + .06) x.e = x.s + .06 }
  W = W.map(x => ({ id: uid(), s: +x.s.toFixed(3), e: +x.e.toFixed(3), w: spell(x.w, fix) }));
  for (let i = 0; i < W.length - 2; i++) if (/^go$/i.test(W[i].w) && /^high$/i.test(W[i + 1].w) && /^level/i.test(W[i + 2].w)) { W[i].w = 'GoHighLevel' + W[i + 2].w.slice(5); W[i].e = W[i + 2].e; W.splice(i + 1, 2) }
  return W;
}
export const spell = (w, fix) => { const f = fix[norm(w)]; return f ? f + (w.match(/[.,!?]+$/)?.[0] || '') : w };

export function stumbles(ws) {                            // -> [{i,j,why}]
  const n = ws.map(x => norm(x.w)), N = ws.length, why = {};
  for (let i = 0; i < N; i++) for (let j = i + 3; j < Math.min(N, i + 13); j++) { let k = 0; while (j + k < N && i + k < j && n[i + k] && n[i + k] === n[j + k]) k++; if (k >= 3 && !(i in why)) for (let q = i; q < j; q++) why[q] = 'said again' }
  for (let i = 0; i < N; i++) { if (FILL.has(n[i]) && !(i in why)) why[i] = 'hesitation';
    if (n[i] === 'ano' && ['yun', 'yon', 'nga', 'ba'].includes(n[i + 1]) && (ws[i + 1].w + (ws[i + 2]?.w || '')).includes('?')) why[i] = why[i + 1] = 'lost the word' }
  for (let i = 0; i < N; i++) { if (i in why) continue; const r = why[i + 1];
    if (LEAD.has(n[i]) && (r === 'hesitation' || r === 'lost the word') && (i === 0 || ws[i].s - ws[i - 1].e > .2)) why[i] = 'left hanging';
    if (n[i] === 'mga' && why[i - 1] === 'lost the word') why[i] = 'left hanging' }
  const out = []; for (let i = 0; i < N; i++) if (i in why) { let j = i; while (j + 1 in why) j++; out.push({ i, j, why: why[i] }); i = j } return out;
}

// ---- cuts: clips are kept stretches of the original, in order ----
export function clips(ws, drop, gap, dur) {
  const P = []; ws.forEach((x, i) => { if (drop.has(i)) return; const p = P.at(-1); if (p && p.i === i - 1 && x.s - ws[i - 1].e < gap) { p.e = x.e; p.i = i } else P.push({ a: i, i, s: x.s, e: x.e }) });
  return P.map(p => ({ id: uid(), s: +Math.max(p.a ? ws[p.a - 1].e : 0, p.s - .08).toFixed(3), e: +Math.min(ws[p.i + 1]?.s ?? dur, p.e + .1, dur).toFixed(3) })).filter(c => c.e - c.s > .1);
}
export const total = C => C.reduce((t, c) => t + c.e - c.s, 0);
export function toOut(C, t) { let o = 0; for (const c of C) { if (t < c.s) return o; if (t <= c.e) return o + t - c.s; o += c.e - c.s } return o }
export function toSrc(C, t) { let o = 0; for (const c of C) { const d = c.e - c.s; if (t < o + d) return c.s + Math.max(0, t - o); o += d } return C.length ? C.at(-1).e : 0 }
export function clipAt(C, t) { let o = 0; for (let i = 0; i < C.length; i++) { const d = C[i].e - C[i].s; if (t < o + d || i === C.length - 1) return { i, c: C[i], o, src: Math.min(C[i].e, C[i].s + Math.max(0, t - o)) }; o += d } return null }
export const kept = (C, x) => { const m = (x.s + x.e) / 2; return C.some(c => m >= c.s && m <= c.e) };
export function cutRange(C, s, e) { return C.flatMap(c => e <= c.s || s >= c.e ? [c] : [{ ...c, e: s }, { ...c, id: uid(), s: e }].filter(q => q.e - q.s > .08)) }
export function addRange(C, s, e) { const o = [...C, { id: uid(), s, e }].sort((a, b) => a.s - b.s), r = [o[0]]; for (const c of o.slice(1)) { const p = r.at(-1); if (c.s <= p.e + .05) p.e = Math.max(p.e, c.e); else r.push(c) } return r.map(c => ({ ...c })) }

// ---- captions, titles, cards, sounds, music ----
export function captions(ws, C) {
  const K = ws.filter(x => kept(C, x)), out = []; let cur = [];
  const flush = () => { if (cur.length) out.push({ id: uid(), lane: 'cap', s: cur[0].s, e: cur.at(-1).e, w: cur.map(x => x.id) }); cur = [] };
  K.forEach((x, i) => { cur.push(x); const nx = K[i + 1]; if (!nx) return flush(); const len = cur.reduce((a, q) => a + q.w.length + 1, 0), gap = toOut(C, nx.s) - toOut(C, x.e) > .35;
    if (stops(x.w) || gap || len + nx.w.length > 26 || cur.length >= 5) { if (!stops(x.w) && !gap && cur.length > 2 && LEAN.has(norm(x.w))) { const b = cur.pop(); flush(); cur = [b] } else if (!stops(x.w) && !gap && ENCL.has(norm(nx.w)) && len + nx.w.length < 32) return; else flush() } });
  flush(); const by = Object.fromEntries(K.map(x => [x.id, x.w])), len = c => c.w.reduce((a, i) => a + by[i].length + 1, 0), R = [];
  for (const c of out) { const p = R.at(-1); if (p && (c.w.length === 1 || p.w.length === 1) && !ends(by[p.w.at(-1)]) && len(p) + len(c) <= 32 && toOut(C, c.s) - toOut(C, p.e) < .4) { p.e = c.e; p.w.push(...c.w) } else R.push(c) } return R;
}
export function cards(ws, C, me) {
  const K = ws.filter(x => kept(C, x)), n = K.map(x => norm(x.w)), out = [], add = (kind, a, b, text, o = {}) => out.push({ id: uid(), lane: 'gfx', kind, s: a.s, e: Math.max(b.e, a.s + (o.min || 1.6)), text, ...o });
  for (let i = 0; i < n.length; i++) if (((n[i] === 'si' && n.slice(Math.max(0, i - 4), i).includes('ako')) || (n[i] === 'is' && n[i - 1] === 'name')) && K[i + 1]) { add('name', K[i + 1], K[i + 1], me.name && norm(me.name).slice(0, 3) === n[i + 1].slice(0, 3) ? me.name : K[i + 1].w.replace(/[.,!?]/g, ''), { sub: me.role || '', min: 3.4 }); break }
  for (let i = 0; i < n.length; i++) { const m = K[i].w.match(/^([₱$]?)(\d[\d,]*(?:\.\d+)?)(k|%)?[.,!?]?$/i); if (!m) continue; const u = n[i + 1] || '', cur = m[1] || (/^(pesos?|piso|php)$/.test(u) ? '₱' : /^dollars?$/.test(u) ? '$' : ''), pct = m[3] === '%' || u === 'percent'; if (cur || pct) add('price', K[i], K[m[1] || m[3] ? i : i + 1] || K[i], pct ? m[2] + '%' : cur + m[2] + (/k/i.test(m[3] || '') ? 'k' : '')) }
  const hits = n.map((v, i) => APPS[v] ? i : -1).filter(i => i >= 0); for (let a = 0; a < hits.length;) { let b = a; while (b + 1 < hits.length && K[hits[b + 1]].s - K[hits[b]].s < 2) b++; const t = [...new Set(hits.slice(a, b + 1).map(i => APPS[n[i]]))]; if (t.length > 1) add('chips', K[hits[a]], K[hits[b]], t.join(', '), { at: hits.slice(a, b + 1).map(i => K[i].s) }); a = b + 1 }
  const L = []; let want = 1; n.forEach((v, i) => { if (ORD[v] === want) { const t = []; for (let k = i + 1; k < K.length && t.length < 5; k++) { if (ORD[n[k]]) break; if (!t.length && SMALL.has(n[k]) && k === i + 1) continue; t.push(K[k].w); if (ends(K[k].w)) break } if (t.length) { L.push({ i, t: t.join(' ').replace(/[.,!?]+$/, ''), z: K[Math.min(K.length - 1, i + t.length)] }); want++ } } });
  if (L.length > 1) add('list', K[L[0].i], L.at(-1).z, L.map(x => x.t).join(', '), { at: L.map(x => K[x.i].s) });
  const c = n.findLastIndex(v => CTA.test(v)); if (c >= 0) add('cta', K[c], K[Math.min(K.length - 1, c + 3)], /comment/.test(n[c]) ? 'Comment' : /subscribe/.test(n[c]) ? 'Subscribe' : /share/.test(n[c]) ? 'Share' : /save/.test(n[c]) ? 'Save this' : /message/.test(n[c]) ? 'Message me' : 'Follow', { min: 2 });
  return out;
}
export function titles(ws, C, G, me) {
  const K = ws.filter(x => kept(C, x)), T = total(C), cand = [], o = x => toOut(C, x);
  for (let i = 0; i < K.length; i++) for (let n = 1; n <= 3; n++) { const x = K.slice(i, i + n); if (x.length < n || x.slice(0, -1).some(q => stops(q.w)) || x.some((q, k) => k && q.s - x[k - 1].e > .4)) continue; const k = x.map(q => norm(q.w));
    if (SMALL.has(k[0]) || SMALL.has(k.at(-1)) || /^\d+$/.test(k.at(-1)) || k.some(v => v === norm(me.name || '-') || v === 'gohighlevel')) continue;
    let sc = k.reduce((a, v) => a + (SMALL.has(v) ? 0 : 1 + Math.min(v.length, 10) / 10 + (v.includes('-') ? .8 : 0) + (/^\d+$/.test(v) ? 1.6 : 0)), 0) - (n - 1) * .35; const nx = K[i + n];
    if (stops(x.at(-1).w)) sc += .7; else if (nx && !SMALL.has(norm(nx.w))) sc -= .8; if (!nx) sc += 2; cand.push([sc, x, nx]) }
  const got = [], AN = ['pop', 'rise', 'slide', 'stamp', 'wipe']; for (const [sc, x, nx] of cand.sort((a, b) => b[0] - a[0])) { if (got.length >= Math.max(2, Math.round(T / 8)) || sc < 2) break; const s = x[0].s - .05, e = Math.max(x.at(-1).e + .1, Math.min(nx ? nx.s - .03 : 1e9, s + .95));
    if (o(s) < 2.5 || o(e) - o(s) < .5 || got.some(g => o(s) < o(g.e) + 3.2 && o(e) > o(g.s) - 3.2) || G.some(g => s < g.e && e > g.s)) continue; got.push({ id: uid(), lane: 'ttl', s, e, text: x.map(q => q.w).join(' ').replace(/[.,;:!?]+$/, ''), an: AN[got.length % AN.length] }) }
  return got;
}
export function sounds(C, T, G) {
  const out = [], add = (s, name, why) => { if (!out.some(q => Math.abs(q.s - s) < .3)) out.push({ id: uid(), lane: 'sfx', s, e: s + .1, name, vol: .7, why }) }; let last = 0, t = 0;
  C.forEach((c, i) => { if (i && t - last > 6 && c.s - C[i - 1].e > .4) { add(c.s + .01, 'whoosh', 'jump to a new part'); last = t } t += c.e - c.s });
  for (const x of T) add(x.s, { stamp: 'hit', slide: 'swipe' }[x.an] || 'pop', 'title'); for (const g of G) g.at ? g.at.forEach(s => add(s, 'pop-2', g.kind)) : add(g.s, { price: 'cash', cta: 'ding' }[g.kind] || 'whoosh', g.kind === 'name' ? 'name tag' : g.kind); return out;
}
export const BEDS = [['chopped-and-screwed-east', 'Chopped & Screwed East', 'mid'], ['cinematic-build', 'Cinematic Build', 'mid'], ['distorted-silk-road', 'Distorted Silk Road', 'mid'], ['houston-drumline', 'Houston Drumline', 'mid'], ['rise-with-the-bass', 'Rise with the Bass', 'low'], ['vinyl-sunrise', 'Vinyl Sunrise', 'low'], ['vinyl-velocity', 'Vinyl Velocity', 'low'], ['awaken-freedom', 'Awaken Freedom', 'high'], ['granular-stabs', 'Granular Stabs', 'high'], ['rise-with-the-beat', 'Rise with the Beat', 'high'], ['yeehaw', 'Yeehaw', 'high']];
export const SFX = ['whoosh', 'whoosh-deep', 'swipe', 'pop', 'pop-2', 'click', 'ding', 'hit', 'cash', 'sparkle', 'riser', 'camera', 'glitch', 'paper'];
export function bed(ws, C, seed) { const r = ws.filter(x => kept(C, x)).length / Math.max(1, total(C)), en = r >= 3.4 ? 'high' : r < 2.1 ? 'low' : 'mid', B = BEDS.filter(b => b[2] === en); return { track: B[seed % B.length][0], en, rate: r } }
