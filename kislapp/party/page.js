/* ---------- things to change ---------- */
const SITE = {
  messenger: '',                                    // a link such as https://m.me/yourpage. Empty = no button
  prices: {50: 999, 100: 1999, 200: 3499},
  api: /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? '' : 'https://qchfyuvzxlowjnmazagl.supabase.co', key: 'sb_publishable_Fk1f8Uear1vwyUdq2LdLjg_LzY3wouE'
};
{
const $ = i => document.getElementById(i), calm = KSpark.calm, cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), inv = (a, b, t) => cl((t - a) / (b - a)), io = v => v * v * (3 - 2 * v), wide = matchMedia('(min-width:960px)');
/* ---------- the shutter: every shot burns one ray, and its photo lands where the ray was ---------- */
const N = 12, ring = $('ring'), shut = $('shut'), rays = shut.querySelector('svg'), fire = new KSpark.Fire($('fire'), {rate: 34, reach: .8}), prints = []; let left = N, snd;
KSpark.light(rays, N, N);
for (let i = 0; i < N; i++) { const p = document.createElement('div'); p.className = 'pr'; ring.insertBefore(p, $('fire')); prints.push(p); }
function place() {
  const W = ring.clientWidth, H = ring.clientHeight, w = Math.min(wide.matches ? 128 : 92, W * .235), rx = W / 2 - w * .56, ry = H / 2 - w * .72, S = shut.clientWidth; ring.style.setProperty('--w', w + 'px');
  prints.forEach((p, i) => { const k = N - 1 - i, a = k * Math.PI * 2 / N; p.style.setProperty('--x', Math.sin(a) * rx + 'px'); p.style.setProperty('--y', -Math.cos(a) * ry + 'px'); p.style.setProperty('--r', ((i * 37) % 17 - 8) + 'deg'); p.style.zIndex = i + 1; });
  fire.from({x: W / 2, y: H / 2, r: S * .27});
}
place(); addEventListener('resize', place);
const loadPrints = () => prints.forEach((p, i) => { if (!p.style.backgroundImage) { new Image().src = `i/p${i}.webp`; p.style.backgroundImage = `url(i/p${i}.webp)`; } });
(window.requestIdleCallback || (f => setTimeout(f, 900)))(loadPrints);
function click() { try { snd ||= new (window.AudioContext || webkitAudioContext); snd.resume(); const n = snd.sampleRate * .09 | 0, b = snd.createBuffer(1, n, snd.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) { const t = i / snd.sampleRate; d[i] = (Math.random() * 2 - 1) * (Math.exp(-t * 210) + (t > .045 ? .7 * Math.exp(-(t - .045) * 170) : 0)); } const s = snd.createBufferSource(), g = snd.createGain(), f = snd.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = .7; g.gain.value = .5; s.buffer = b; s.connect(f).connect(g).connect(snd.destination); s.start(); } catch (e) {} }
const SAY = {11: 'One photo. 11 to go.', 9: 'You’re choosing your moments now.', 6: 'Halfway. Everyone gets the same 12.', 3: 'Three left. Make them count.', 1: 'Last one.'};
shut.onclick = () => {
  if (!left) { left = N; prints.forEach(p => p.classList.remove('on')); $('tip').textContent = 'Go on, take one.'; }
  else { loadPrints(); prints[N - left].classList.add('on'); left--; click(); if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} if (!calm) { $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go'); fire.pop(left ? 16 : 90, left ? 1.2 : 1.9); }
    if (SAY[left]) $('tip').textContent = SAY[left]; if (!left) $('tip').innerHTML = 'That was one guest. Now picture fifty.'; }
  KSpark.light(rays, N, left); $('n').textContent = left || N; $('nl').textContent = left ? (left === 1 ? 'shot left' : 'shots left') : 'taken'; shut.setAttribute('aria-label', left ? `${left} ${left === 1 ? 'shot' : 'shots'} left. Take a sample shot.` : '12 taken. Start again.');
};
const see = (el, f, o) => 'IntersectionObserver' in window ? new IntersectionObserver(e => f(e[e.length - 1].isIntersecting), o).observe(el) : f(true);
see(ring, on => on ? fire.start() : fire.stop()); document.addEventListener('visibilitychange', () => { if (!document.hidden && fire.on && !fire.live) fire.run(); });
/* ---------- the album opens: 3, 2, 1, then night turns to day ---------- */
const sec = $('open'), D = [...sec.querySelectorAll('.dk')], B = D.map(d => d.querySelector('b')), wall = sec.querySelector('.wall'), h2 = sec.querySelector('h2'), AT = [0, .2, .36, .52]; let tiles = [];
function build() {
  wall.textContent = ''; tiles = []; const W = innerWidth, H = sec.querySelector('.stage').clientHeight, w = wide.matches ? 158 : Math.max(84, W * .235), h = w / .75, gx = w * (wide.matches ? 1.2 : 1.12), gy = h * 1.1, band = Math.max(h2.offsetHeight / 2 + (wide.matches ? 46 : 26), 70), nc = Math.ceil(W / gx / 2) + 1; let n = 0;
  for (let r = 0; band + r * gy < H / 2 + 10; r++) for (const s of [-1, 1]) for (let c = -nc; c <= nc; c++) { const x = (c + (r % 2 ? .5 : 0)) * gx, y = s * (band + h / 2 + r * gy); if (Math.abs(x) > W / 2 + w * .6) continue; const e = document.createElement('i'), k = (c * 5 + (s * (r + 1)) * 3 + 96) % 24; e.style.cssText = `width:${w}px;margin:${-h / 2}px 0 0 ${-w / 2}px`; e.dataset.u = k < 12 ? `i/w${k}.webp` : `i/p${k - 12}.webp`; wall.append(e); tiles.push({e, x, y, d: Math.hypot(x, y * 1.2) / Math.hypot(W / 2, H / 2), s, r}); n++; }
}
let ready = false; const fill = () => { if (ready) return; ready = true; tiles.forEach(t => t.e.style.backgroundImage = `url(${t.e.dataset.u})`); };
build(); let lw = innerWidth; addEventListener('resize', () => { if (innerWidth !== lw) { lw = innerWidth; build(); if (ready) { ready = false; fill(); } tick(); } }); see(sec, on => on && fill(), {rootMargin: '120% 0px'});
function scrub() {
  const r = sec.getBoundingClientRect(), H = innerHeight; if (r.bottom < -50 || r.top > H + 50) return; const p = cl((H * .42 - r.top) / Math.max(1, r.height - H * .58));
  D.forEach((d, i) => { const u = io(inv(AT[i], AT[i] + (i === 3 ? .13 : .075), p)); d.style.clipPath = u >= 1 ? 'none' : `circle(${(u * 76).toFixed(2)}% at 50% 50%)`; if (B[i]) { const g = inv(AT[i], AT[i] + .16, p); B[i].style.transform = `scale(${(.62 + .5 * (1 - (1 - g) ** 3)).toFixed(3)})`; } });
  tiles.forEach(t => { const u = 1 - (1 - inv(.57 + t.d * .13, .72 + t.d * .14, p)) ** 3, dr = (p - .7) * 60 * (t.r % 2 ? 1 : -1); t.e.style.opacity = u > 0 ? cl(u * 3) : 0; t.e.style.transform = `translate(${(t.x * (.3 + .7 * u) + dr).toFixed(1)}px,${(t.y * (.8 + .2 * u) + (1 - u) * t.s * 26).toFixed(1)}px) scale(${(.5 + .5 * u).toFixed(3)})`; });
  const q = inv(.6, .68, p); h2.style.opacity = q; h2.style.transform = `translateY(${((1 - q) * 26).toFixed(1)}px)`;
}
/* ---------- the small shutter that follows ---------- */
const go = $('go'), gs = go.querySelector('svg'), gn = go.querySelector('b'); let bookOn = false, heroOn = true, gl = -1; see($('book'), on => { bookOn = on; bar(); }, {rootMargin: '-12% 0px -12% 0px'}); see(document.querySelector('.hero .do'), on => { heroOn = on; bar(); });
let inStage = false, footOn = false; const bar = () => go.classList.toggle('on', !bookOn && !heroOn && !inStage && !footOn); see(document.querySelector('footer .do'), on => { footOn = on; bar(); });
function tick() { due = false; if (!calm) scrub(); const y = scrollY, end = $('book').offsetTop + ($('book').offsetParent ? $('book').offsetParent.offsetTop : 0) || 1, l = Math.max(1, 12 - Math.floor(cl(y / end) * 11.2)), r = sec.getBoundingClientRect(), s = !calm && r.top < innerHeight * .4 && r.bottom > innerHeight * 1.05; if (s !== inStage) { inStage = s; bar(); } if (l !== gl) { gl = l; KSpark.light(gs, 12, l); gn.textContent = l; } }
let due = false; addEventListener('scroll', () => { if (!due) { due = true; requestAnimationFrame(tick); } }, {passive: true}); tick();
/* ---------- a small party: 15 guests ---------- */
const fif = $('fif'); for (let i = 0; i < 15; i++) { const e = document.createElement('i'); e.style.transform = `rotate(${((i * 29) % 11 - 5) * .55}deg)`; fif.append(e); } see(fif, on => on && [...fif.children].forEach((e, i) => { if (!e.style.backgroundImage) e.style.backgroundImage = `url(i/${[ 'w5', 'p8', 'p0', 'w7', 'w2', 'p3', 'w10', 'p2', 'w3', 'p6', 'w11', 'p5', 'w8', 'p1', 'w6'][i]}.webp)`; }), {rootMargin: '400px'});
/* ---------- the video ---------- */
const vid = $('vid'), pick = () => wide.matches ? 'wide' : 'tall'; const post = () => $('post') && ($('post').src = `v/${pick()}.webp`); post(); wide.addEventListener && wide.addEventListener('change', post);
const play = () => { if (vid.querySelector('video')) return vid.querySelector('video').play(); const v = document.createElement('video'); v.src = `v/${pick()}.mp4`; v.controls = v.playsInline = v.autoplay = true; v.poster = `v/${pick()}.webp`; vid.replaceChildren(v); v.play().catch(() => {}); }; vid.querySelector('button').onclick = play;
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
/* inside Facebook on Android the camera is blocked, so the real camera opens in Chrome */
if (/Android/.test(navigator.userAgent) && /FBAN|FBAV|FB_IAB|Messenger/.test(navigator.userAgent)) { const u = new URL($('demo').href); $('demo').href = `intent://${u.host}${u.pathname}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`; }
}
