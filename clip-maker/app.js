import CFG from './config.js';
import * as F from './find.js';
import * as M from './media.js';
import { draw } from './draw.js';
import { make } from './make.js';
import { zip } from './zip.js';
const $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';'), cl = (v, a, b) => Math.min(b, Math.max(a, v)), say = t => $('say').textContent = t;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('clips:' + k)) ?? d } catch { return d } }, set(k, v) { try { localStorage.setItem('clips:' + k, JSON.stringify(v)) } catch { } } };
const idb = f => new Promise((ok, no) => { const r = indexedDB.open('clip-maker', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onerror = () => no(r.error); r.onsuccess = () => { const t = r.result.transaction('p', 'readwrite'), q = f(t.objectStore('p')); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error) } });
const me = { key: '', ...store.get('me', {}) }; if (!me.key) { try { me.key = JSON.parse(localStorage.getItem('crew:me'))?.key || '' } catch { } }   // someone who already gave a key to Editing crew in this browser does not have to paste it again
const look = { caps: true, style: 'word', color: CFG.highlight, upper: true, size: 1, y: .7, hook: 'start', tight: true, ...store.get('look', {}), paid: false, brand: '' };
document.title = $('say').textContent = ''; document.title = CFG.title; document.querySelector('h1').textContent = CFG.title;

let src = null, url = '', D = null, sel = null, run = 0, saved = null, mark = null, wsel = null; const v = $('v'), cv = $('view'), cx = cv.getContext('2d', { alpha: false });
// D = { from, to, words, level, peaks, clips, opts }
const show = id => { for (const s of ['start', 'setup', 'work', 'room']) $(s).hidden = s !== id; $('new').hidden = id === 'start'; document.body.classList.toggle('idle', id === 'start'); $('stripbox').hidden = id === 'setup'; $('stripbar').hidden = id !== 'room' };
const sig = f => [f.name, f.size, f.lastModified].join('|'); let kt; const keep = () => { clearTimeout(kt); kt = setTimeout(() => D?.words && idb(s => s.put({ ...D, clips: D.clips.map(({ shots, thumb, ...c }) => c) }, sig(src.file))).catch(() => { }), 500) };

// ---- the strip ----
function strip(pk, from, to, clips) {
  const c = $('wave'), r = $('strip').getBoundingClientRect(), dp = Math.min(2, devicePixelRatio || 1); c.width = r.width * dp; c.height = r.height * dp; const x = c.getContext('2d'), n = Math.max(1, Math.floor(r.width / 4)); x.clearRect(0, 0, c.width, c.height); x.fillStyle = '#2f6d5b';
  for (let i = 0; i < n; i++) { let m = 0; for (let j = Math.floor(i / n * pk.length); j < Math.max(Math.floor(i / n * pk.length) + 1, (i + 1) / n * pk.length); j++) m = Math.max(m, pk[j] || 0); const h = Math.max(2 * dp, m * c.height * .74); x.fillRect(i * 4 * dp, (c.height - h) / 2, 2.4 * dp, h) }
  const img = c.toDataURL(), T = to - from, px = t => (t - from) / T * r.width;
  $('picks').innerHTML = clips.map((q, i) => { const l = px(q.s), w = Math.max(6, px(q.e) - l); return `<button data-id="${q.id || ''}" ${q.id ? `aria-pressed="${q.id === sel}" aria-label="Clip ${i + 1}, ${F.clock(q.s)}"` : 'tabindex="-1" aria-hidden="true"'} style="left:${l}px;width:${w}px"><span style="background-image:url(${img});background-size:${r.width}px 100%;background-position:${-l}px 0"></span>${q.id ? `<b>${i + 1}</b>` : ''}</button>` }).join('');
  const st = [5, 10, 15, 30, 60, 120, 300, 600, 900, 1800].find(s => s / T * r.width > 74) || 3600; $('ruler').innerHTML = src ? Array.from({ length: Math.floor(T / st) + 1 }, (_, i) => i * st / T * r.width < r.width - 44 ? `<span style="left:${i * st / T * r.width}px">${F.clock(from + i * st)}</span>` : '').join('') : '';
}
const fake = Array.from({ length: 400 }, (_, i) => Math.abs(Math.sin(i * .31) * Math.sin(i * .071 + 1) * .8) + .12 + .12 * Math.abs(Math.sin(i * 2.7))), idle = () => strip(fake, 0, 100, [{ s: 13, e: 20 }, { s: 41, e: 51 }, { s: 78, e: 84 }]);
const order = () => [...D.clips].sort((a, b) => b.score - a.score), restrip = () => { if (D?.clips && !$('room').hidden) strip(D.peaks, D.from, D.to, order()) };
$('picks').onclick = e => { const b = e.target.closest('[data-id]'); if (b?.dataset.id) { e.stopPropagation(); choose(b.dataset.id) } };
$('strip').onclick = e => { if ($('room').hidden) { if (!$('start').hidden) $('file').click(); return } const r = $('strip').getBoundingClientRect(); mark = D.from + (e.clientX - r.left) / r.width * (D.to - D.from); $('head').hidden = false; $('head').style.left = e.clientX - r.left + 'px'; $('addclip').hidden = false; $('addclip').textContent = `Add a clip at ${F.clock(mark)}` };
$('addclip').onclick = () => { const S = F.sentences(D.words); let a = S.findIndex(s => s.e > mark); if (a < 0) a = S.length - 1; const [c] = F.settle([{ start: a, end: a, score: 50, hook: '', post: S[a].text, why: 'Your pick' }], S, D.words, { len: D.opts.len }); D.clips.push(c); $('addclip').hidden = true; choose(c.id); cards(); restrip(); keep(); say('Clip added. Move its start or end by tapping the words.') };

// ---- opening a video ----
async function open(f) { $('err').textContent = ''; say('Opening your video'); run++; try {
  src?.input.dispose?.(); src = await M.openFile(f); if (url) URL.revokeObjectURL(url); v.src = url = URL.createObjectURL(f); D = J = null; sel = null; saved = await idb(s => s.get(sig(f))).catch(() => null);
  $('fname').textContent = `${f.name}, ${F.clock(src.dur)}`; const long = src.dur > 600; $('part').hidden = !long; const most = me.key ? 30 : 10; $('ofrom').value = 0; $('oto').value = Math.min(most, Math.ceil(src.dur / 60)); $('ofrom').max = $('oto').max = Math.ceil(src.dur / 60); $('partnote').textContent = me.key ? 'Groq’s free plan listens to about 30 minutes of video an hour.' : 'Without a Groq key, listening is slow. 10 minutes is a good start.';
  const o = store.get('opts', { len: 'mid', lang: CFG.language }); $('olen').value = o.len; $('olang').value = o.lang; $('resume').hidden = !saved?.clips?.length; $('how').className = 'm'; $('how').textContent = me.key ? '' : 'No Groq key yet, so this will be slower and the picks will be simpler. You can add a free key in Settings.'; show('setup'); say('') } catch (e) { console.error(e); src = null; show('start'); idle(); say(''); $('err').textContent = e.message } }
$('pick').onclick = () => $('file').click(); $('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; f && open(f) };
for (const t of ['dragover', 'dragleave', 'drop']) addEventListener(t, e => { e.preventDefault(); document.body.classList.toggle('on', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0] && $('room').hidden && $('work').hidden) open(e.dataTransfer.files[0]) });
$('new').onclick = () => { run++; pause(); D = J = null; src = null; $('head').hidden = true; show('start'); idle(); say('') };
$('opaid').onchange = () => $('brandbox').hidden = !$('opaid').checked;

// ---- finding the clips ----
const STEPS = ['Taking the sound out', 'Listening to every word', 'Picking the moments'];
function step(n, t = '', p = 0) { $('steps').innerHTML = STEPS.map((s, i) => `<li class="${i < n ? 'done' : i === n ? 'now' : ''}" style="--p:${Math.round(p * 100)}%"><span>${s}${i === n && t ? `<small>${esc(t)}</small>` : ''}</span></li>`).join('') }
$('setup').onsubmit = async e => { e.preventDefault(); $('how').className = 'm'; $('how').textContent = ''; const r = ++run, stopped = () => r !== run, o = { len: $('olen').value, lang: $('olang').value, topic: $('otopic').value.trim(), key: me.key }; store.set('opts', { len: o.len, lang: o.lang }); look.paid = $('opaid').checked; look.brand = look.paid ? $('obrand').value.trim() : '';
  const long = src.dur > 600, from = long ? cl((+$('ofrom').value || 0) * 60, 0, src.dur - 5) : 0, to = long ? cl((+$('oto').value || 30) * 60, from + 5, src.dur) : src.dur; show('work'); step(0); let note = '';
  try { let d = saved?.words?.length && saved.from <= from + .5 && saved.to >= to - .5 && saved.opts.lang === o.lang ? saved : null; strip(new Array(200).fill(.02), from, to, []);
    if (!d) { const pcm = await M.sound(src, from, to, p => step(0, '', p), stopped); const q = F.loudness(pcm, 16000, from); strip(F.peaks(q.steps, 1600), from, to, []); step(1); const h = await M.listen(pcm, from, o, (t, p) => step(1, t, p), stopped); if (h.words.length < 6) throw Error('No speech was found in this part of the video.'); d = { from, to, words: h.words, level: h.loud.level, peaks: F.peaks(h.loud.steps, 1600), steps: Array.from(h.loud.steps, x => +x.toFixed(4)) } }
    else strip(d.peaks, d.from, d.to, []);
    D = { ...d, clips: [], opts: { len: o.len, lang: o.lang, topic: o.topic, paid: look.paid, brand: look.brand } }; const words = d.words, S0 = F.sentences(words), S = S0; let raw = [];
    if (o.key) { const P = F.pages(S); try { for (let i = 0; i < P.length; i++) { step(2, P.length > 1 ? `Reading part ${i + 1} of ${P.length}` : 'Reading what was said', i / P.length); let got; const wait = s => step(2, `Groq needs a short break: ${s} seconds`, i / P.length); got = await M.choose(F.ask(S, P[i], o), o.key, wait, stopped); raw.push(...got) } } catch (e) { if (e === 'stop') throw e; console.warn(e, e.text); note = raw.length ? 'The AI stopped halfway, so these come from the first part only.' : 'The AI could not be reached, so simple rules picked these. Try again later for better picks.' } } else note = 'Simple rules picked these. Add a free Groq key in Settings for better picks.';
    if (stopped()) throw 'stop'; if (!raw.length) raw = F.simple(S, words, D.steps, { ...o, from: D.from }); if (!raw.length) raw = [{ start: 0, end: S.length - 1, score: 40, hook: '', post: S[0].text, why: 'The whole part; it is short' }];
    D.clips = F.settle(raw, S, words, o); enter(`${D.clips.length} clip${D.clips.length === 1 ? '' : 's'} found. ${note}`); keep() }
  catch (e) { if (e === 'stop' || stopped()) return; console.error(e); show('setup'); say(''); $('how').textContent = e.message; $('how').className = 'err'; if (/key/i.test(e.message)) openSet() } };
$('stop').onclick = () => { run++; show('setup') };
$('resume').onclick = () => { D = saved; Object.assign(look, { paid: !!D.opts.paid, brand: D.opts.brand || '' }); enter('Your clips from last time') };
function enter(t) { $('how').className = 'm'; show('room'); say(t); mark = null; $('head').hidden = true; $('addclip').hidden = true; $('stripsay').textContent = 'Tap anywhere on the strip to add your own clip.'; fillLook(); sel = order()[0].id; cards(); choose(sel); restrip(); pump() }

// ---- the clips ----
const clip = () => D?.clips.find(c => c.id === sel), job = c => { const P = F.parts(D.words, c, look.tight, F.hush(D)); return { clip: c, parts: P, groups: F.groups(D.words, c, P), shots: c.shots, sw: src.w, sh: src.h, look, len: F.length(P) } }; let J = null;
function cards() { $('list').innerHTML = order().map((c, i) => `<button class="card" data-id="${c.id}" aria-pressed="${c.id === sel}"><canvas width="128" height="228"></canvas><div><b>${esc(c.hook || F.sentences(D.words.slice(c.i, c.j + 1))[0].text.split(' ').slice(0, 8).join(' '))}</b><span>${i + 1}. ${Math.round(F.length(F.parts(D.words, c, look.tight, F.hush(D))))} seconds, from ${F.clock(c.s)}</span><span>${esc(c.why)}</span></div></button>`).join(''); for (const c of D.clips) thumb(c) }
function thumb(c) { const k = $('list').querySelector(`[data-id="${c.id}"] canvas`); if (k && c.thumb) { const j = job(c), t = Math.min(1, j.len / 3); draw(k.getContext('2d'), { ...j, groups: [], look: { ...look, paid: false, hook: 'off' } }, t, c.thumb.t, (g, a, b, w, h) => g.drawImage(c.thumb.im, a, b, w, h)) } }
$('list').onclick = e => { const b = e.target.closest('.card'); b && choose(b.dataset.id) };
function choose(id) { pause(); sel = id; wsel = null; $('wbar').hidden = true; document.querySelectorAll('.card,#picks button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id)); const c = clip(); $('chook').value = c.hook; $('cframe').value = c.frame; $('cpost').value = post(c); refresh(0); words(); pump() }
const post = c => c.postFull ?? (look.paid ? '#ad ' : '') + c.post;
function refresh(t) { J = job(clip()); now = cl(t ?? now, 0, J.len - .05); $('seek').max = J.len; $('paidnote').hidden = !look.paid; aim(); frame() }
// what is in each shot is worked out one clip at a time, the chosen clip first
let pumping = false; async function pump() { if (pumping) return; pumping = true; try { while (D?.clips) { const c = [clip(), ...order()].find(c => c && !c.shots); if (!c) break; const r = run, k = c.s + ',' + c.e; let s; try { s = await M.watch(src, c.s, c.e, p => { if (c.id === sel) $('stripsay').textContent = `Looking at who is in this clip, ${Math.round(p * 100)}%` }, () => r !== run || c.s + ',' + c.e !== k || (clip() && clip() !== c && !clip().shots)) } catch (e) { if (e === 'stop') { if (r !== run) break; continue } console.warn(e); s = [{ s: c.s, e: c.e, kind: 'one', x: .5, y: .4, fh: 0 }] } c.shots = s; const m = await M.mb(), t = F.toSrc(F.parts(D.words, c, look.tight, F.hush(D)), 1), im = (await new m.CanvasSink(src.v, { width: Math.min(640, src.w) }).getCanvas(t))?.canvas; if (im) c.thumb = { im, t }; thumb(c); if (c.id === sel) { J = job(c); frame(); $('stripsay').textContent = 'Tap anywhere on the strip to add your own clip.' } } } finally { pumping = false } }
const shotsFor = async c => { while (!c.shots) { pump(); await new Promise(r => setTimeout(r, 100)) } };

// ---- preview ----
let now = 0, playing = false; const pic = () => v.readyState >= 2 ? (g, a, b, w, h) => g.drawImage(v, a, b, w, h) : null;
function frame() { if (!J || !clip()) return; draw(cx, J, now, v.seeking ? F.toSrc(J.parts, now) : v.currentTime, pic()); $('seek').value = now; $('time').textContent = `${F.clock(now)} / ${F.clock(J.len)}`; if (D && !$('room').hidden) { $('head').hidden = false; $('head').style.left = (F.toSrc(J.parts, now) - D.from) / (D.to - D.from) * 100 + '%' } const t = F.toSrc(J.parts, now), c = clip(); let i = c.i; while (i < c.j && D.words[i].e < t) i++; if (i !== frame.i) { $('words').querySelector('.now')?.classList.remove('now'); if (playing) $('words').querySelector(`[data-i="${i}"]`)?.classList.add('now'); frame.i = i } }
function aim() { const t = F.toSrc(J.parts, now); if (Math.abs(v.currentTime - t) > .02) v.currentTime = t } v.addEventListener('seeked', () => !playing && frame()); v.addEventListener('loadeddata', () => !playing && frame());
function pause() { if (!playing) return; playing = false; v.pause(); $('play').textContent = 'Play' }
async function play() { if (!J) return; if (now > J.len - .2) now = 0; aim(); playing = true; $('play').textContent = 'Pause'; try { await v.play() } catch { pause() } requestAnimationFrame(loop) }
function loop() { if (!playing || !J) return; const t = v.currentTime, P = J.parts; if (!v.seeking) { let i = P.findIndex(p => t < p.e - .01); if (i < 0) { pause(); now = J.len - .05; frame(); return } if (t < P[i].s - .05) v.currentTime = P[i].s; else now = F.toOut(P, t) } frame(); requestAnimationFrame(loop) }
$('play').onclick = cv.onclick = () => playing ? (pause(), frame()) : play(); $('seek').oninput = () => { pause(); now = cl(+$('seek').value, 0, J.len - .05); aim(); frame() };
addEventListener('keydown', e => { if (e.key === ' ' && !$('room').hidden && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName) && !document.querySelector('dialog[open]')) { e.preventDefault(); $('play').click() } });

// ---- this clip ----
function words() { const c = clip(), a = Math.max(0, c.i - 45), b = Math.min(D.words.length - 1, c.j + 45); $('words').innerHTML = D.words.slice(a, b + 1).map((w, k) => `<button type="button" data-i="${a + k}" class="${a + k >= c.i && a + k <= c.j ? 'in' : ''} ${a + k === wsel ? 'sel' : ''}">${esc(w.w)}</button>`).join(' '); const f = $('words').querySelector('.in'); if (wsel === null && f) $('words').scrollTop = f.offsetTop - $('words').offsetTop - 40 }
$('words').onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; wsel = +b.dataset.i; $('words').querySelector('.sel')?.classList.remove('sel'); b.classList.add('sel'); $('wbar').hidden = false; const c = clip(); $('wstart').disabled = wsel >= c.j; $('wend').disabled = wsel <= c.i; if (wsel >= c.i && wsel <= c.j) { pause(); now = F.toOut(J.parts, D.words[wsel].s) + .02; aim(); frame() } };
const moved = (i, j, t) => { const c = clip(); Object.assign(c, F.bounds(D.words, i, j)); c.shots = null; refresh(t); words(); cards(); restrip(); keep(); pump() };
$('wstart').onclick = () => moved(wsel, clip().j, 0); $('wend').onclick = () => { const c = clip(); moved(c.i, wsel, 1e9); now = Math.max(0, J.len - 2.5); aim(); frame() };
$('wfix').onclick = () => { const t = prompt('What was really said?', D.words[wsel].w); if (t == null) return; D.words[wsel].w = t.trim(); refresh(); words(); keep() };
$('chook').oninput = () => { clip().hook = $('chook').value; if (now > 3) { pause(); now = .6; aim() } frame() }; $('chook').onchange = () => { cards(); keep() }; $('cframe').onchange = () => { clip().frame = $('cframe').value; if (clip().frame === 'two' && clip().shots && !clip().shots.some(s => s.pair)) say('Two people were not seen together in this clip, so it follows one.'); frame(); thumb(clip()); keep() }; $('cpost').oninput = () => { clip().postFull = $('cpost').value; keep() };
$('copy').onclick = async () => { try { await navigator.clipboard.writeText($('cpost').value) } catch { $('cpost').select(); document.execCommand('copy') } say('Post words copied') };
$('drop1').onclick = () => { if (D.clips.length < 2) { say('This is the only clip left. Add another one first.'); return } D.clips = D.clips.filter(c => c.id !== sel); sel = order()[0].id; cards(); choose(sel); restrip(); keep(); say('Clip removed') };

// ---- look of all clips ----
function fillLook() { for (const [k, f] of [['lcaps', 'caps'], ['lupper', 'upper'], ['ltight', 'tight'], ['lpaid', 'paid']]) $(k).checked = look[f]; for (const [k, f] of [['lstyle', 'style'], ['lcolor', 'color'], ['lsize', 'size'], ['lhook', 'hook'], ['lbrand', 'brand']]) $(k).value = look[f]; $('ly').value = 1 - look.y + .1; $('lbrandbox').hidden = !look.paid }
$('p-all').oninput = e => { const k = e.target.id, c = e.target.checked, x = e.target.value; ({ lcaps: () => look.caps = c, lupper: () => look.upper = c, ltight: () => look.tight = c, lpaid: () => look.paid = c, lstyle: () => look.style = x, lcolor: () => look.color = x, lsize: () => look.size = +x, ly: () => look.y = 1.1 - x, lhook: () => look.hook = x, lbrand: () => look.brand = x.trim() })[k](); $('lbrandbox').hidden = !look.paid; const { paid, brand, ...rest } = look; store.set('look', rest); Object.assign(D.opts, { paid, brand }); if (k === 'lpaid') $('cpost').value = post(clip()); refresh(); if (k === 'ltight') cards(); keep() };
for (const k of ['one', 'all']) $('t-' + k).onclick = () => { for (const q of ['one', 'all']) { $('t-' + q).setAttribute('aria-selected', q === k); $('p-' + q).hidden = q !== k } };

// ---- saving ----
let halt = false; const fname = c => (c.hook || post(c).replace(/^#ad /, '') || 'clip').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50).replace(/-$/, '') || 'clip';
const give = (b, n) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4) };
async function saving(L) {
  pause(); halt = false; const many = L.length > 1, all = L.reduce((t, c) => t + job(c).len, 0), t0 = performance.now(), used = new Set(), lines = [], files = []; let done = 0, lock = null; $('xs').textContent = 'Keep this tab open.'; $('xb').style.width = 0; $('xno').textContent = 'Cancel'; $('dmake').showModal(); navigator.wakeLock?.request('screen').then(l => lock = l).catch(() => { });
  try { await document.fonts.load('800 60px Archivo'); let size = 0;
    for (const [i, c] of L.entries()) { $('xt').textContent = many ? `Making clip ${i + 1} of ${L.length}` : 'Making your clip'; await shotsFor(c); if (halt) return; const j = job(c), b = await make(src, j, D.level, p => { const q = (done + p * j.len) / all; $('xb').style.width = q * 100 + '%'; if (q > .03) $('xs').textContent = `Keep this tab open. ${left((performance.now() - t0) / 1000 * (1 - q) / q)}` }, () => halt); if (!b) return;
      let n = (many ? String(i + 1).padStart(2, '0') + '-' : '') + fname(c); while (used.has(n)) n += '-b'; used.add(n); many ? files.push({ name: n + '.mp4', blob: b }) : give(b, n + '.mp4'); size += b.size; done += j.len; lines.push(`${n}.mp4\n${post(c)}\n`) }
    if (many) { files.push({ name: 'words-for-your-posts.txt', blob: new Blob([lines.join('\n')], { type: 'text/plain' }) }); give(await zip(files), 'clips-' + fileBase() + '.zip') } $('xb').style.width = '100%';
    $('xt').textContent = many ? `Your ${L.length} clips are in your downloads` : 'Your clip is in your downloads'; $('xs').textContent = many ? `They are in one ZIP file, ${(size / 1e6).toFixed(0)} MB. Double-click it to open it. It also has the words for each post. Watch every clip once before you post it.` : `${[...used][0]}.mp4, ${Math.round(all)} seconds, ${(size / 1e6).toFixed(1)} MB. Watch it once before you post it.` }
  catch (e) { console.error(e); $('xt').textContent = done ? 'Some clips could not be made' : 'The clip could not be made'; $('xs').textContent = e.message || String(e) } finally { $('xno').textContent = 'Close'; lock?.release().catch(() => { }) }
}
const fileBase = () => src.file.name.replace(/\.[^.]+$/, '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
const left = s => s < 90 ? `About ${Math.max(1, Math.round(s))} seconds left.` : `About ${Math.round(s / 60)} minutes left.`;
$('save').onclick = () => saving([clip()]); $('saveall').onclick = () => saving(order()); $('dmake').addEventListener('close', () => halt = true);

// ---- settings ----
function openSet() { $('mkey').value = me.key; if (!$('dset').open) $('dset').showModal() } $('set').onclick = openSet; $('mok').onclick = () => { me.key = $('mkey').value.trim(); store.set('me', me); if (!$('setup').hidden) { $('how').className = 'm'; $('how').textContent = me.key ? '' : 'No Groq key yet, so this will be slower and the picks will be simpler.' } };
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => !$('start').hidden ? idle() : restrip(), 120) });
document.fonts.load('800 60px Archivo').catch(() => { }); show('start'); idle();
window.__clips = { get D() { return D }, look };   // for testing
