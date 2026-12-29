/* ---------- things to change ---------- */
const SITE = {
  messenger: '',                                    // a link such as https://m.me/yourpage. Empty = no button
  prices: {50: 999, 100: 1999, 200: 3499},
  api: /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? '' : 'https://qchfyuvzxlowjnmazagl.supabase.co', key: 'sb_publishable_Fk1f8Uear1vwyUdq2LdLjg_LzY3wouE'
};
{
const $ = i => document.getElementById(i), calm = KSpark.calm, cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), inv = (a, b, t) => cl((t - a) / (b - a)), io = v => v * v * (3 - 2 * v), wide = matchMedia('(min-width:960px)');
/* inside Facebook on Android the camera is blocked, so the real camera opens in Chrome */
let APP = document.querySelector('a.demo').href; if (/Android/.test(navigator.userAgent) && /FBAN|FBAV|FB_IAB|Messenger/.test(navigator.userAgent)) { const u = new URL(APP); APP = `intent://${u.host}${u.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`; document.querySelectorAll('a.demo').forEach(a => { a.href = APP; }); }
/* ---------- the shutter: every shot burns one ray, and its photo slides out, lands on the table and develops there ---------- */
const N = 12, ring = $('ring'), shut = $('shut'), rays = shut.querySelector('svg'), alb = $('alb'), fire = new KSpark.Fire($('fire'), {rate: 34, reach: .8, day: true}), prints = [], guests0 = []; let left = N, snd, W, H, w, S, touched = false, ended = false;
KSpark.light(rays, N, N);
const card = (u, i) => { const p = document.createElement('div'); p.className = 'pr'; p.innerHTML = '<i><b></b></i>'; p.u = u; p.style.setProperty('--t', 3.2 + (i * 7 % 5) * .5 + 's'); p.style.setProperty('--q', -(i * 1.3 % 4) + 's'); return p; };
for (let i = 0; i < N; i++) { const p = card(`i/h${i}.webp?2`, i); ring.insertBefore(p, $('fire')); prints.push(p); }
/* five photos that other guests already took, half off the edge of the table */
const LAY = [[-1, -.66, -13, 5], [1.03, -.74, 12, 7], [-1.06, .3, 9, 1], [1.02, .34, -9, 11], [-.44, .83, -6, 2]];
LAY.forEach(([,, , n], i) => { const p = card(`i/h${n}.webp?2`, i + 3); ring.insertBefore(p, prints[0]); guests0.push(p); });
const load = p => { const b = p.querySelector('b'); if (!b.style.backgroundImage) b.style.backgroundImage = `url(${p.u})`; }, loadPrints = () => prints.forEach(load);
const at = i => { const a = (N - 1 - i) * Math.PI * 2 / N; return {x: Math.sin(a) * (W / 2 - w * .56), y: -Math.cos(a) * (H / 2 - w * .74), r: (i * 37) % 17 - 8, s: 1}; }, lay = i => ({x: LAY[i][0] * (W / 2 - w * (wide.matches ? .66 : .12)), y: LAY[i][1] * (H / 2 - w * .5), r: LAY[i][2], s: wide.matches ? 1.16 : 1.22}), away = i => { const a = lay(i), q = 1 + 260 / Math.hypot(a.x, a.y); return {x: a.x * q, y: a.y * q, r: a.r * 3, s: a.s}; };
/* the finished roll: twelve prints on one album page */
const page = i => { const g = wide.matches ? 16 : 9, m = wide.matches ? 26 : 15, c = Math.min((Math.min(W - 32, 560) - 2 * m - 3 * g) / 4, ((H - 12 - 2 * m - 2 * g) / 3) / 1.36), aw = c * 4 + g * 3 + m * 2, ah = c * 1.36 * 3 + g * 2 + m * 2; alb.style.width = aw + 'px'; alb.style.height = ah + 'px'; return {x: -aw / 2 + m + c / 2 + (i % 4) * (c + g), y: -ah / 2 + m + c * .68 + (i / 4 | 0) * (c * 1.36 + g), r: ((i * 29) % 7 - 3) * .5, s: c / w}; };
const T = a => `translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px) rotate(${a.r}deg) scale(${a.s.toFixed(3)})`, set = (p, a) => { p.style.transform = T(a); }, glide = (p, a, ms, delay = 0, ease = 'cubic-bezier(.3,1.12,.36,1)') => { const from = p.style.transform; set(p, a); if (calm || !p.animate) return null; return p.animate([{transform: from}, {transform: T(a)}], {duration: ms, delay, easing: ease, fill: 'backwards'}); };
function place() { W = ring.clientWidth; H = ring.clientHeight; w = Math.min(wide.matches ? 132 : 94, W * .24); S = shut.clientWidth; ring.style.setProperty('--w', w + 'px'); prints.forEach((p, i) => set(p, ended ? page(i) : at(i))); guests0.forEach((p, i) => set(p, touched ? away(i) : lay(i))); fire.from({x: W / 2, y: H / 2, r: S * .27}); }
place(); addEventListener('resize', place);
/* the table is not empty when you arrive */
const arrive = () => guests0.forEach((p, i) => { load(p); set(p, away(i)); p.classList.remove('dev'); void p.offsetWidth; p.classList.add('on'); if (!calm) { p.querySelector('b').style.animationDelay = 420 + i * 260 + 'ms'; p.classList.add('dev'); } glide(p, lay(i), 900, 150 + i * 170, 'cubic-bezier(.16,.9,.3,1)'); });
arrive(); (window.requestIdleCallback || (f => setTimeout(f, 900)))(loadPrints);
/* a shutter click, then the small motor that pushes the print out */
function click() { try { snd ||= new (window.AudioContext || webkitAudioContext); snd.resume(); const t0 = snd.currentTime, n = snd.sampleRate * .09 | 0, b = snd.createBuffer(1, n, snd.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const t = i / snd.sampleRate; d[i] = (Math.random() * 2 - 1) * (Math.exp(-t * 210) + (t > .045 ? .7 * Math.exp(-(t - .045) * 170) : 0)); } const s = snd.createBufferSource(), g = snd.createGain(), f = snd.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = .7; g.gain.value = .5; s.buffer = b; s.connect(f).connect(g).connect(snd.destination); s.start();
    const o = snd.createOscillator(), l = snd.createBiquadFilter(), v = snd.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(128, t0 + .1); o.frequency.linearRampToValueAtTime(152, t0 + .42); l.type = 'lowpass'; l.frequency.value = 700; v.gain.setValueAtTime(0, t0 + .1); v.gain.linearRampToValueAtTime(.022, t0 + .14); v.gain.setValueAtTime(.022, t0 + .36); v.gain.linearRampToValueAtTime(0, t0 + .44); o.connect(l).connect(v).connect(snd.destination); o.start(t0 + .1); o.stop(t0 + .46); } catch (e) {} }
const SAY = {11: 'One photo. 11 to go.', 9: 'You’re choosing your moments now.', 6: 'Halfway. Everyone gets the same 12.', 3: 'Three left. Make them count.', 1: 'Last one.'};
function show() { KSpark.light(rays, N, left); $('n').textContent = left || N; $('nl').textContent = left ? (left === 1 ? 'shot left' : 'shots left') : 'taken'; shut.setAttribute('aria-label', left ? `${left} ${left === 1 ? 'shot' : 'shots'} left. Take a sample shot.` : 'All 12 taken.'); }
let nudge = setInterval(() => { if (!touched && !calm && fire.on && !document.hidden) { shut.classList.remove('nudge'); void shut.offsetWidth; shut.classList.add('nudge'); setTimeout(() => !touched && fire.pop(14, 1.15), 260); } }, 5200);
function eject(p, i) {
  const a = at(i), up = {x: 0, y: -S * .5, r: 0, s: 1.3}; p.classList.remove('dev'); p.style.zIndex = 16; set(p, a); void p.offsetWidth; p.classList.add('on'); if (calm) { p.style.zIndex = i + 1; return; } p.classList.add('dev');
  p.animate([{transform: T({x: 0, y: -S * .08, r: 0, s: .5}), easing: 'cubic-bezier(.2,.7,.3,1)'}, {transform: T(up), offset: .4, easing: 'linear'}, {transform: T({...up, y: up.y - 3}), offset: .52, easing: 'cubic-bezier(.4,0,.15,1)'}, {transform: T(a)}], {duration: 980}).onfinish = () => { p.style.zIndex = i + 1; };
}
function finish() { ended = true; ring.classList.add('end'); fire.stop(); prints.forEach((p, i) => { p.style.zIndex = i + 1; glide(p, page(i), 760, calm ? 0 : i * 45); }); $('tip').innerHTML = 'That was one guest. Now picture fifty.<span class="two"><a class="lnk demo" href="' + APP + '">Try the real camera</a><button class="lnk" id="again">Take them again</button></span>'; $('again').onclick = again; if (document.activeElement === shut) $('again').focus({preventScroll: true}); }
function again() { ended = false; left = N; ring.classList.remove('end'); prints.forEach(p => p.classList.remove('on', 'dev')); touched = false; place(); arrive(); show(); fire.start(); $('tip').textContent = 'Go on, take one.'; shut.focus({preventScroll: true}); }
shut.onclick = () => {
  if (!left) return; if (!touched) { touched = true; guests0.forEach((p, i) => { const a = glide(p, away(i), 620, i * 30, 'cubic-bezier(.6,0,.8,.4)'); a ? a.onfinish = () => touched && p.classList.remove('on') : p.classList.remove('on'); }); }
  const i = N - left; loadPrints(); eject(prints[i], i); left--; click(); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} if (!calm) { $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go'); fire.pop(left ? 26 : 110, left ? 1.35 : 2); }
  if (SAY[left]) $('tip').textContent = SAY[left]; show(); if (!left) setTimeout(finish, calm ? 300 : 1900);
};
const see = (el, f, o) => 'IntersectionObserver' in window ? new IntersectionObserver(e => f(e[e.length - 1].isIntersecting), o).observe(el) : f(true);
see(ring, on => on && !ended ? fire.start() : fire.stop()); document.addEventListener('visibilitychange', () => { if (!document.hidden && fire.on && !fire.live) fire.run(); });
/* ---------- the album opens: a real countdown, one second for each number, then night turns to day ---------- */
const sec = $('open'), D = [...sec.querySelectorAll('.dk')], B = D.map(d => d.querySelector('b')), wall = sec.querySelector('.wall'), h2 = sec.querySelector('h2'); let tiles = [];
function build() {
  wall.textContent = ''; tiles = []; const W = innerWidth, H = sec.querySelector('.stage').clientHeight, w = wide.matches ? 158 : Math.max(84, W * .235), h = w / .75, gx = w * (wide.matches ? 1.2 : 1.12), gy = h * 1.1, band = Math.max(h2.offsetHeight / 2 + (wide.matches ? 46 : 26), 70), nc = Math.ceil(W / gx / 2) + 2; let n = 0;
  for (let r = 0; band + r * gy < H / 2 + 10; r++) for (const s of [-1, 1]) for (let c = -nc; c <= nc; c++) { const x = (c + (r % 2 ? .5 : 0)) * gx, y = s * (band + h / 2 + r * gy); if (Math.abs(x) > W / 2 + w * 1.4) continue; const e = document.createElement('i'), k = (c * 5 + (s * (r + 1)) * 3 + 96) % 24; e.style.cssText = `width:${w}px;margin:${-h / 2}px 0 0 ${-w / 2}px`; e.dataset.u = k < 12 ? `i/w${k}.webp?2` : `i/p${k - 12}.webp?2`; wall.append(e); tiles.push({e, x, y, d: Math.hypot(x, y * 1.2) / Math.hypot(W / 2, H / 2), s, r}); n++; }
}
let ready = false; const fill = () => { if (ready) return; ready = true; tiles.forEach(t => t.e.style.backgroundImage = `url(${t.e.dataset.u})`); };
build(); let lw = innerWidth; addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; build(); if (ready) { ready = false; fill(); } tick(); } }); see(sec, on => on && fill(), {rootMargin: '120% 0px'});
/* The pink 3 grows as the page scrolls. Once it fills the screen, the clock takes over: 3, 2, 1, open. */
let count = 'wait', t0 = 0, by = 0, jump = 0; const HOLD = 3150, back = v => 1 + 2.4 * (v - 1) ** 3 + 1.4 * (v - 1) ** 2;
function paint(t, enter, q) {
  D.forEach((d, i) => { const u = i ? io(inv(i, i + (i === 3 ? .62 : .4), t)) : enter; d.style.clipPath = u >= 1 ? 'none' : `circle(${(u * 76).toFixed(2)}% at 50% 50%)`; if (B[i]) { const g = t - i, w = i ? inv(0, .42, g) : 1; B[i].style.transform = `scale(${((i ? .6 + .4 * back(w) : .7 + .3 * enter) * (1 + .09 * cl(g))).toFixed(3)})`; } });
  tiles.forEach(o => { const u = 1 - (1 - inv(3.2 + o.d * .4, 3.95 + o.d * .45, t)) ** 3, dr = q * (o.r % 2 ? 70 : -70); o.e.style.opacity = u > 0 ? cl(u * 3) : 0; o.e.style.transform = `translate(${(o.x * (.3 + .7 * u) + dr).toFixed(1)}px,${(o.y * (.8 + .2 * u) + (1 - u) * o.s * 26).toFixed(1)}px) scale(${(.5 + .5 * u).toFixed(3)})`; });
  const v = inv(3.3, 3.8, t); h2.style.opacity = v; h2.style.transform = `translateY(${((1 - v) * 26).toFixed(1)}px)`;
}
const clock = () => count === 'wait' ? -1 : count === 'done' ? 99 : (performance.now() - t0) / 1000;
function scrub() {
  const r = sec.getBoundingClientRect(), H = innerHeight; if (r.top > H * .7 && count !== 'wait') count = 'wait';                     // scrolled back up: it counts again next time
  if (count === 'wait' && r.bottom < H * 1.02 || count === 'run' && r.bottom < H * .4) count = 'done';                               // jumped past it: the album is simply open
  if (r.bottom < -50 || r.top > H + 50) return;
  if (count === 'wait' && r.top <= H * .05 && !(performance.now() < jump)) { count = 'run'; t0 = performance.now(); const f = () => { if (count !== 'run') return; if (clock() > 5) count = 'done'; scrub(); requestAnimationFrame(f); }; requestAnimationFrame(f); }
  /* the page waits these three seconds with everyone, so nobody scrolls past the countdown by accident */
  const end = sec.offsetTop + r.height - H - 2; if (holding() && scrollY > end && performance.now() - by < 1600) scrollTo({top: end, behavior: 'instant'});
  paint(clock(), io(inv(H * .6, H * .05, r.top)), cl(-r.top / Math.max(1, r.height - H)));
}
const holding = () => count === 'run' && performance.now() - t0 < HOLD; let ty = 0;
if (!calm) { sec.addEventListener('touchstart', e => { ty = e.touches[0].clientY; }, {passive: true}); sec.addEventListener('touchmove', e => { by = performance.now(); if (holding() && e.cancelable && e.touches.length === 1 && e.touches[0].clientY < ty) e.preventDefault(); }, {passive: false}); sec.addEventListener('wheel', e => { by = performance.now(); if (holding() && e.cancelable && e.deltaY > 0 && !e.ctrlKey) e.preventDefault(); }, {passive: false});
  addEventListener('touchmove', () => { by = performance.now(); }, {passive: true}); addEventListener('wheel', () => { by = performance.now(); }, {passive: true}); document.addEventListener('click', e => { if (e.target.closest('a[href^="#"]')) { jump = performance.now() + 1800; by = 0; if (count === 'run') count = 'done'; } }); }
/* ---------- the small shutter that follows ---------- */
const go = $('go'), gs = go.querySelector('svg'), gn = go.querySelector('b'); let bookOn = false, heroOn = true, gl = -1; see($('book'), on => { bookOn = on; bar(); }, {rootMargin: '-12% 0px -12% 0px'}); see(document.querySelector('.hero .do'), on => { heroOn = on; bar(); });
let inStage = false, footOn = false; const bar = () => go.classList.toggle('on', !bookOn && !heroOn && !inStage && !footOn); see(document.querySelector('footer .do'), on => { footOn = on; bar(); });
function tick() { due = false; if (!calm) scrub(); const y = scrollY, end = $('book').offsetTop + ($('book').offsetParent ? $('book').offsetParent.offsetTop : 0) || 1, l = Math.max(1, 12 - Math.floor(cl(y / end) * 11.2)), r = sec.getBoundingClientRect(), s = !calm && r.top < innerHeight * .4 && r.bottom > innerHeight * 1.05; if (s !== inStage) { inStage = s; bar(); } if (l !== gl) { gl = l; KSpark.light(gs, 12, l); gn.textContent = l; } }
let due = false; addEventListener('scroll', () => { if (!due) { due = true; requestAnimationFrame(tick); } }, {passive: true}); tick();
/* ---------- a small party: 15 guests ---------- */
const fif = $('fif'); for (let i = 0; i < 15; i++) { const e = document.createElement('i'); e.style.transform = `rotate(${((i * 29) % 11 - 5) * .55}deg)`; fif.append(e); } see(fif, on => on && [...fif.children].forEach((e, i) => { if (!e.style.backgroundImage) e.style.backgroundImage = `url(i/${[ 'w5', 'p8', 'p0', 'w7', 'w2', 'p3', 'w10', 'p2', 'w3', 'p6', 'w11', 'p5', 'w8', 'p1', 'w6'][i]}.webp)`; }), {rootMargin: '400px'});
/* ---------- the video ---------- */
const vid = $('vid'), pick = () => wide.matches ? 'wide' : 'tall'; const post = () => $('post') && ($('post').src = `v/${pick()}.webp?4`); post(); wide.addEventListener && wide.addEventListener('change', post);
const play = () => { if (vid.querySelector('video')) return vid.querySelector('video').play(); const v = document.createElement('video'); v.src = `v/${pick()}.mp4?4`; v.controls = v.playsInline = v.autoplay = true; v.poster = `v/${pick()}.webp?4`; vid.replaceChildren(v); v.play().catch(() => {}); }; vid.querySelector('button').onclick = play;
document.querySelectorAll('[data-play]').forEach(a => a.onclick = () => setTimeout(play, calm ? 0 : 700));
/* ---------- the price and the booking ---------- */
const guests = () => +document.querySelector('[name=g]:checked').value, peso = n => '₱' + n.toLocaleString('en-US'); let was = '';
function price() { const sup = $('kind').value === 'Supplier', s = sup ? '' : peso(SITE.prices[guests()]); $('for').textContent = sup ? 'I’ll send you the supplier price, so you can add your own.' : 'for the whole party'; $('price').hidden = sup; if (s === was || sup) { if (sup) was = ''; return; } $('price').innerHTML = [...s].map((c, i) => `<span class="${was && was[i] !== c ? 'ro' : ''}" style="animation-delay:${i * 28}ms">${c}</span>`).join(''); $('price').setAttribute('aria-label', s); was = s; }
document.querySelectorAll('[name=g]').forEach(i => i.onchange = price); $('kind').onchange = price; price();
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, now = new Date; $('date').min = iso(now); $('date').max = iso(new Date(now.getFullYear() + 2, now.getMonth(), now.getDate() - 1));
const err = (m, k) => { $('er').textContent = m; $('er').hidden = !m; if (k) { $(k).setAttribute('aria-invalid', 'true'); $(k).focus(); } };
$('bf').oninput = e => { e.target.removeAttribute('aria-invalid'); err(''); };
$('bf').onsubmit = async e => {
  e.preventDefault(); ['date', 'name', 'contact'].forEach(k => $(k).removeAttribute('aria-invalid')); if (!$('date').value) return err('Choose your party date.', 'date'); if (!$('name').value.trim()) return err('Type your name.', 'name'); if ($('contact').value.trim().length < 5) return err('Type a mobile number or your Messenger name, so I can reply.', 'contact');
  const b = $('send'), g = guests(), set = {date: $('date').value, guests: g, kind: $('kind').value, name: $('name').value, contact: $('contact').value, price: $('kind').value === 'Supplier' ? 0 : SITE.prices[g]}; b.disabled = true; b.textContent = 'Sending…'; let r;
  if (!$('web').value) try { const q = await fetch(SITE.api + '/rest/v1/rpc/k_book', {method: 'POST', headers: {apikey: SITE.key, 'Content-Type': 'application/json'}, body: JSON.stringify({p_set: set})}); r = q.ok ? await q.json() : {error: 'net'}; } catch (x) { r = {error: 'net'}; } else r = {ok: true};
  b.disabled = false; b.textContent = 'Check my date';
  if (!r.ok) { const [m, k] = {bad_date: ['Choose a date from today to two years from now.', 'date'], no_name: ['Type your name.', 'name'], no_contact: ['Type a mobile number or your Messenger name, so I can reply.', 'contact'], busy: ['Too many requests right now. Try again in an hour.']}[r.error] || ['It did not send. Check your internet, then try again.']; return err(m, k); }
  const [y, m, d] = set.date.split('-').map(Number); $('dh').textContent = `Got it, ${set.name.trim().split(' ')[0]}.`; $('dp').textContent = `I’ll message you about ${new Date(y, m - 1, d).toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'})}.`; if (SITE.messenger) { $('dm').href = SITE.messenger; $('dm').hidden = false; } $('bf').hidden = true; $('done').hidden = false; $('done').focus({preventScroll: true}); $('done').scrollIntoView({block: 'center'});
};
}
