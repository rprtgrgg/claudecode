/* Kislapp music: which songs fit which kind of event, and playing them on the big screen.
   Every song in /music is public domain (CC0). See licenses/README.txt. g = [first bar, seconds in a bar], b = the bars one by one, hot = where the song is in full swing. */
const KMusic = (() => {
  const T = {
    'royal-coupling': {t:"Royal Coupling",a:"Kevin MacLeod",s:128.87,g:[0.058,2.0],hot:18.06,in:8.06},
    'from-page-to-practice': {t:"From Page to Practice",a:"Bryan Teoh",s:134.46,g:[0.062,1.5],hot:24.06},
    'champ-de-tournesol': {t:"Champ de tournesol",a:"Komiku",s:116.01,b:[4.66,7.78,10.78,13.86,16.84,19.88,22.9,25.94,28.94,31.96,35.04,38.1,41.12,44.1,47.06,50.12,53.16,56.24,59.2,60.68,62.18,63.64,65.14,66.64,68.14,69.64,71.18,74.18,77.16,80.22,83.18,86.22,89.2,90.68,92.22,93.68,95.16,98.14,99.64,101.14,102.6,104.12,105.56,107.12,108.6,110.1,111.6,113.08],hot:4.66},
    'wisdom-in-the-sun': {t:"Wisdom in the Sun",a:"Kevin MacLeod",s:153.58,b:[0.06,2.34,4.72,7.24,9.64,11.18,14.02,16.86,21.84,23.86,25.52,28.7,30.9,32.68,36.2,38.46,41.06,43.62,47.82,50.98,54.54,58.06,66.02,72.56,80.3,87.12,94.02,97.82,101.04,108.6,116.08,117.6,119.98,126.0,128.88,130.58,134.64,139.96,142.06,145.06],hot:0.06},
    'fresh-focus': {t:"Fresh Focus",a:"Kevin MacLeod",s:121.09,g:[0.164,2.3188],hot:9.44},
    'natural-vibes': {t:"Natural Vibes",a:"Kevin MacLeod",s:129.07,g:[0.05,2.4],hot:9.65},
    'city-sunshine': {t:"City Sunshine",a:"Kevin MacLeod",s:182.0,g:[0.047,2.8235],hot:22.64},
    'trip-up-north': {t:"Trip Up North",a:"Bryan Teoh",s:167.09,g:[0.213,2.5263],hot:10.32},
    'pickled-pink': {t:"Pickled Pink",a:"Kevin MacLeod",s:174.52,g:[0.046,2.4],hot:0.05},
    'funshine': {t:"Funshine",a:"Kevin MacLeod",s:161.33,g:[0.046,2.5],hot:0.05},
    'la-citadelle': {t:"La Citadelle",a:"Komiku",s:160.18,g:[0.045,1.8462],hot:5.58},
    'funky-energy-loop': {t:"Funky Energy Loop",a:"Kevin MacLeod",s:202.5,g:[0.047,2.087],hot:2.13},
    'arpent': {t:"Arpent",a:"Kevin MacLeod",s:162.06,g:[0.046,2.0],hot:0.05},
    'connecting-rainbows': {t:"Connecting Rainbows",a:"Kevin MacLeod",s:113.97},
    'painting-room': {t:"Painting Room",a:"Kevin MacLeod",s:101.7},
    'joey-s-song': {t:"Joey's Song",a:"Kevin MacLeod",s:206.34},
    'adding-the-sun': {t:"Adding the Sun",a:"Kevin MacLeod",s:172.42}
  };
  const K = {
    wedding: {n: 'Wedding', show: ['royal-coupling', 'champ-de-tournesol', 'from-page-to-practice', 'wisdom-in-the-sun'], film: 'royal-coupling', soft: 'connecting-rainbows'},
    birthday: {n: 'Birthday or debut', show: ['fresh-focus', 'trip-up-north', 'natural-vibes', 'city-sunshine'], film: 'trip-up-north', soft: 'joey-s-song'},
    kids: {n: 'Kids\u2019 party or baptism', show: ['funshine', 'pickled-pink', 'natural-vibes'], film: 'funshine', soft: 'joey-s-song'},
    family: {n: 'Family reunion', show: ['la-citadelle', 'trip-up-north', 'champ-de-tournesol'], film: 'la-citadelle', soft: 'painting-room'},
    company: {n: 'Company or year-end party', show: ['funky-energy-loop', 'arpent', 'city-sunshine', 'fresh-focus'], film: 'city-sunshine', soft: 'adding-the-sun'},
    other: {n: 'Something else', show: ['natural-vibes', 'trip-up-north', 'city-sunshine', 'from-page-to-practice'], film: 'trip-up-north', soft: 'painting-room'}
  };
  const SONGS = [...new Set(Object.values(K).flatMap(k => k.show))], url = id => new URL('music/' + id + '.mp3', document.baseURI).href;
  /* a first guess from the event's name, until the host says what it is */
  const guess = n => { n = String(n || '').toLowerCase(); const has = r => r.test(n);
    return has(/company|corporate|year.?end|\b(inc|corp)\b/) ? 'company' : has(/wedding|kasal|nuptial|nikah|vows|\bwed\b|anniversar/) ? 'wedding' : has(/baptis|binyag|christening|dedication|kid|gender reveal|baby|\b(1st|2nd|3rd|[4-9]th|10th|first|second|third) (birthday|bday)|turns (one|two|three|[1-9])\b/) ? 'kids' : has(/birthday|b-?day|debut|turns|\b\d+(st|nd|rd|th)\b/) ? 'birthday' : has(/reunion|family|pamilya|angkan|clan/) ? 'family' : has(/christmas|team|launch|conference|awards/) ? 'company' : /^[^\s&]+ ?(&| and ) ?[^\s&]+$/.test(n) ? 'wedding' : 'other'; };
  const kindOf = S => K[S.kind] ? S.kind : guess(S.name);
  /* the songs for the big screen, in order; an empty list means no music */
  function songs(S) { const k = K[kindOf(S)]; if (S.music === 'off') return []; return T[S.music] ? [S.music, ...k.show.filter(x => x !== S.music)] : k.show.slice(); }
  const song = id => ({id, url: url(id), ...T[id]});
  /* the two songs for the film: one for the title, the photos and the end, and a quiet one under the voices */
  function film(S) { if (S.music === 'off') return null; const k = K[kindOf(S)]; return {main: song(SONGS.includes(S.music) ? S.music : k.film), soft: song(k.soft)}; }
  const options = S => `<option value="">Matched to the event</option>${SONGS.map(i => `<option value="${i}">${T[i].t}</option>`).join('')}<option value="off">No music</option>`, kinds = () => Object.entries(K).map(([v, k]) => `<option value="${v}">${k.n}</option>`).join('');
  /* the host's own songs stay on this device */
  const NOFILE = 'kislap-songs'; let dbp; const db = () => dbp ??= new Promise((r, j) => { const q = indexedDB.open(NOFILE, 1); q.onupgradeneeded = () => q.result.createObjectStore('s'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
  const tx = async (mode, f) => { const d = await db(); return new Promise((r, j) => { const t = d.transaction('s', mode), q = f(t.objectStore('s')); t.oncomplete = () => r(q?.result); t.onerror = t.onabort = () => j(t.error); }); };
  let demo = [];                                                                       // in the demo they are not kept at all
  const own = {get: ev => ev === 'demo' ? Promise.resolve(demo) : tx('readonly', o => o.get(ev || 'x')).then(r => r || []).catch(() => []), set: (ev, files) => ev === 'demo' ? Promise.resolve(demo = files.map(f => ({name: f.name, blob: f}))) : tx('readwrite', o => files.length ? o.put(files.map(f => ({name: f.name, blob: f.slice(0, f.size, f.type)})), ev || 'x') : o.delete(ev || 'x')).catch(() => {})};
  const tidy = n => n.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_/g, ' ');
  const plays = f => new Promise(r => { const a = document.createElement('audio'), u = URL.createObjectURL(f), end = v => { clearTimeout(t); a.removeAttribute('src'); URL.revokeObjectURL(u); r(v); }, t = setTimeout(() => end(false), 8000); a.preload = 'metadata'; a.onloadedmetadata = () => end(a.duration > 5); a.onerror = () => end(false); a.src = u; });
  /* seconds until the first bar that is at least "min" away */
  function ahead(s, t, min) { const to = t + min; if (s?.g) return s.g[0] + Math.ceil((to - s.g[0]) / s.g[1] - 1e-3) * s.g[1] - t; if (s?.b) { const b = s.b.find(x => x >= to); return b !== undefined && b - to < 3.2 ? b - t : min; } const g = 2.4; return Math.ceil(to / g - 1e-3) * g - t; }
  const HUSH = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';
  /* plays a list of songs, one flowing into the next, and says when the next bar comes */
  class Player {
    constructor() { this.list = []; this.i = 0; this.vol = 1; this.muted = false; this.on = false; this.t0 = performance.now(); this.decks = [0, 1].map(() => { const el = new Audio; el.preload = 'auto'; return {el}; }); this.k = 0; }
    build() { if (this.c) return this.c; const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; const c = this.c = new A; this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : this.vol; this.out.connect(c.destination); for (const d of this.decks) { d.g = c.createGain(); d.g.gain.value = 0; c.createMediaElementSource(d.el).connect(d.g).connect(this.out); } return c; }
    get live() { return this.c?.state === 'running'; }
    get ready() { return this.live && !this.blocked; }
    get now() { return this.on && !this.stuck ? this.list[this.i % this.list.length] : null; }
    /* browsers only allow sound after someone touches the page */
    async wake(tap) { const c = this.build(); if (!c) return false; if (tap && !this.open) { this.open = true; for (const d of this.decks) if (!d.el.src) { d.el.src = HUSH; d.el.play().catch(() => {}); } } if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise(r => setTimeout(r, 500))]); if (this.live && this.on && this.stuck) await this.play(this.i, .8); return this.live; }
    fade(d, v, s) { const g = d.g.gain, t = this.c.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + s); }
    async play(i = 0, rise = .03) { this.on = true; this.i = i; if (!this.list.length) return; this.stuck = true; if (!this.live) return; const s = this.list[i % this.list.length], old = this.decks[this.k], d = this.decks[this.k ^= 1], run = this.run = (this.run || 0) + 1; if (old.g.gain.value > .001) { this.fade(old, 0, 2.6); setTimeout(() => { if (this.decks[this.k] !== old) old.el.pause(); }, 2800); }
      d.g.gain.cancelScheduledValues(0); d.g.gain.value = 0; d.el.ontimeupdate = d.el.onended = null; d.el.src = s.url; try { await new Promise((r, j) => { const t = setTimeout(() => j(new Error('slow')), 15000); d.el.oncanplay = () => { clearTimeout(t); r(); }; d.el.onerror = () => { clearTimeout(t); j(new Error('song')); }; d.el.load(); }); if (run !== this.run) return; if (i === 0 && s.in) d.el.currentTime = s.in; await d.el.play(); } catch (e) { if (e.name === 'NotAllowedError') { this.blocked = true; return; } if (run === this.run && this.on && (this.miss = (this.miss || 0) + 1) < this.list.length + 1) return this.play(i + 1); return; }
      if (run !== this.run || !this.on) { d.el.pause(); return; } this.miss = 0; this.stuck = this.blocked = false; this.fade(d, 1, rise); const next = () => { if (run === this.run && this.on) this.play(this.i + 1, 1.6); }; d.el.ontimeupdate = () => { if (d.el.duration - d.el.currentTime < 2.8) { d.el.ontimeupdate = null; next(); } }; d.el.onended = next; }
    stop(s = 1.2) { this.on = false; this.run = (this.run || 0) + 1; this.stuck = false; if (this.c) for (const d of this.decks) { this.fade(d, 0, s); d.el.ontimeupdate = null; setTimeout(() => { if (!this.on) d.el.pause(); }, s * 1000 + 100); } }
    close() { this.stop(.4); setTimeout(() => this.c?.close?.().catch(() => {}), 700); }
    level(v, s = .05) { this.vol = v; if (this.c) this.out.gain.setTargetAtTime(this.muted ? 0 : v * (this.low ?? 1), this.c.currentTime, s); }
    /* step back while someone in a video speaks */
    dip(v) { this.low = v; this.level(this.vol, v < 1 ? .18 : .5); }
    mute(m) { this.muted = m; this.level(this.vol); }
    /* seconds until a good moment for the next picture, and the length of one beat */
    until(min) { const s = this.now, el = this.decks[this.k].el; return s && !el.paused ? ahead(s, el.currentTime, min) : ahead(null, (performance.now() - this.t0) / 1000, min); }
    get beat() { const s = this.now; return s?.g ? s.g[1] / 4 : .6; }
    /* small sounds: the countdown, and the moment the album opens */
    tone(f, t, len, v, type = 'sine') { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0004, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + .05); }
    tick(last) { if (!this.live) return; const t = this.c.currentTime; this.tone(last ? 1318 : 988, t, .22, .28); this.tone(last ? 2637 : 1976, t, .1, .1); this.tone(140, t, .12, .5); }
    shine() { if (!this.live) return; const c = this.c, t = c.currentTime; [72, 76, 79, 84, 88, 91, 96].forEach((n, i) => this.tone(440 * 2 ** ((n - 69) / 12), t + i * .045, 1.7, .1)); this.tone(55, t, .9, .7); const n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * .9, c.sampleRate), d = b.getChannelData(0), g = c.createGain(), f = c.createBiquadFilter(); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; f.type = 'highpass'; f.frequency.value = 2400; g.gain.value = .22; n.buffer = b; n.connect(f).connect(g).connect(this.out); n.start(t); }
    ding() { if (!this.live) return; const t = this.c.currentTime; [84, 88, 91].forEach((n, i) => this.tone(440 * 2 ** ((n - 69) / 12), t + i * .09, 1.1, .12)); }
  }
  /* one quiet song going round and round, for under the video messages */
  async function under(id) { const A = window.AudioContext || window.webkitAudioContext, c = new A; c.resume?.().catch(() => {}); const g = c.createGain(); g.gain.value = 0; g.connect(c.destination); let dead = false, want = 0;
    fetch(url(id)).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => c.decodeAudioData(b)).then(b => { if (dead) return; const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(g); s.start(); g.gain.setTargetAtTime(want, c.currentTime, .5); }).catch(() => {});
    return {level(v, s = .35) { want = v; if (!dead) g.gain.setTargetAtTime(v, c.currentTime, s); }, stop() { if (dead) return; g.gain.setTargetAtTime(0, c.currentTime, .25); dead = true; setTimeout(() => c.close().catch(() => {}), 1200); }}; }
  /* "Listen" beside a music setting */
  let ear, earBtn, turn = 0; function hush() { ear?.pause(); if (earBtn) { earBtn.textContent = 'Listen'; earBtn.dataset.on = ''; } }
  function listen(btn, S, say) { if (btn.dataset.on) { hush(); say?.(''); return; } hush(); const L = songs(S); if (!L.length) return say?.('No music will play.'); const id = T[S.music] ? S.music : L[turn++ % L.length]; ear ??= new Audio; ear.src = url(id); ear.currentTime = T[id].hot || 0; ear.volume = .8; ear.onended = () => { hush(); say?.(''); }; ear.onerror = () => { hush(); say?.('The song could not load. Check your connection.'); }; earBtn = btn; btn.textContent = 'Stop'; btn.dataset.on = 1; ear.play().catch(() => hush()); say?.(`Playing ${T[id].t}, by ${T[id].a}.`); }
  return {T, K, SONGS, songs, song, film, kindOf, guess, options, kinds, own, tidy, plays, ahead, Player, under, listen, hush, url};
})();
