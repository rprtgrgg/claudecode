/* The Kislapp sparkler. One ray for every shot; a ray burns out when its shot is taken.
   The same drawing is the shutter, the welcome screen, the locked album and the frame around the QR code. */
const KSpark = (() => {
  const TAU = Math.PI * 2, calm = matchMedia('(prefers-reduced-motion:reduce)').matches, rnd = (a, b) => a + Math.random() * (b - a);
  /* ---------- the rays, as a picture: one hot needle for each shot, with finer ones beside it ---------- */
  const hash = n => { const v = Math.sin(n * 91.7 + 4.3) * 43758.5453; return v - Math.floor(v); };
  function rays(n, id, {r = 51, long = 99, short = 82} = {}) {
    const p = (a, d) => `${(100 + d * Math.sin(a)).toFixed(1)} ${(100 - d * Math.cos(a)).toFixed(1)}`, st = TAU / n, w = Math.min(3.5, st * r * .17), hairs = Math.max(2, Math.round(56 / n));
    const g = (k, c) => `<radialGradient id="${id}${k}" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="100">${c.map(([o, v, q]) => `<stop offset="${o}" stop-color="${v}" stop-opacity="${q}"/>`).join('')}</radialGradient>`;
    return `<defs>${g('a', [[.48, '#fffdf0', 1], [.66, '#ffec7a', 1], [.86, '#ffc83c', 1], [1, '#ff9a34', .75]])}${g('b', [[.48, '#fff4f8', 1], [.66, '#ff9cc4', 1], [.9, '#ff5a9c', 1], [1, '#ff3d86', .75]])}${g('c', [[.48, '#ff2f7e', 1], [.64, '#ff4f8f', 1], [.84, '#ff7a66', 1], [1, '#ffab3d', .9]])}</defs>` + Array.from({length: n}, (_, i) => { const a = i * st, R = i % 2 ? short : long, d = w / r; let h = '';
      for (let j = 0; j < hairs; j++) { const q = i * 17 + j * 5.3, b = a + st * ((j + .5) / hairs - .5 + (hash(q) - .5) * .12), e = r + 6 + (R - r) * (.28 + .62 * hash(q + 1.7)); h += `M${p(b, r + 1 + 5 * hash(q + 3))}L${p(b, e)}`; if (hash(q + 9) > .62) for (const z of [-.75, 0, .75]) h += `M${p(b, e)}L${(100 + e * Math.sin(b) + 4.6 * Math.sin(b + z)).toFixed(1)} ${(100 - e * Math.cos(b) - 4.6 * Math.cos(b + z)).toFixed(1)}`; }
      return `<g><path class="n" d="M${p(a - d, r)}L${p(a - d * .1, R)}L${p(a + d * .1, R)}L${p(a + d, r)}Z"/><path class="h" d="${h}" stroke-width="${n > 16 ? .85 : 1.05}"/></g>`; }).join('');
  }
  /* the same needles around a square, for the QR code; w and h are half its size, in a 200 by 200 drawing */
  function frame(w, h, id = 'ksf', {n = 24, gap = 5, long = 27, short = 14, hairs = 4} = {}) {
    const st = TAU / n, edge = a => Math.min(w / Math.max(1e-6, Math.abs(Math.sin(a))), h / Math.max(1e-6, Math.abs(Math.cos(a)))) - (Math.abs(Math.abs(Math.tan(a)) - w / h) < .35 ? 3 : 0), p = (a, d) => `${(100 + d * Math.sin(a)).toFixed(1)} ${(100 - d * Math.cos(a)).toFixed(1)}`, m = Math.min(w, h), z = Math.hypot(w, h) + long;
    return `<defs><radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="100" cy="100" r="${z.toFixed(1)}"><stop offset="${((m + gap) / z).toFixed(3)}" stop-color="#fffdf0"/><stop offset="${((m + gap + 11) / z).toFixed(3)}" stop-color="#ffec7a"/><stop offset=".86" stop-color="#ffc83c"/><stop offset="1" stop-color="#ff9a34" stop-opacity=".8"/></radialGradient></defs>` + Array.from({length: n}, (_, i) => { const a = i * st, r = edge(a) + gap, R = r + (i % 2 ? short : long), d = 1.75 / r; let q = '';
      for (let j = 0; j < hairs; j++) { const k = i * 13 + j * 7.1, b = a + st * ((j + .5) / hairs - .5 + (hash(k) - .5) * .14), s = edge(b) + gap, e = s + 4 + short * (.35 + 1.05 * hash(k + 2.1)); q += `M${p(b, s + 3 * hash(k + 3))}L${p(b, e)}`; if (hash(k + 9) > .6) for (const y of [-.75, 0, .75]) q += `M${p(b, e)}L${(100 + e * Math.sin(b) + 2.6 * Math.sin(b + y)).toFixed(1)} ${(100 - e * Math.cos(b) - 2.6 * Math.cos(b + y)).toFixed(1)}`; }
      return `<path fill="url(#${id})" stroke="none" d="M${p(a - d, r)}L${p(a - d * .1, R)}L${p(a + d * .1, R)}L${p(a + d, r)}Z"/><path fill="none" stroke="url(#${id})" stroke-width=".6" stroke-linecap="round" d="${q}"/>`; }).join('');
  }
  /* they burn out one after another; the last one is at the top */
  let uid = 0; function light(svg, n, left) { if (+svg.dataset.n !== n) { const id = svg.dataset.i ||= 'ksr' + ++uid; svg.dataset.n = n; svg.innerHTML = rays(n, id); svg.style.setProperty('--ra', `url(#${id}a)`); svg.style.setProperty('--rb', `url(#${id}b)`); svg.style.setProperty('--rc', `url(#${id}c)`); } svg.querySelectorAll('g').forEach((p, i) => p.classList.toggle('off', i >= left)); svg.classList.toggle('low', left > 0 && left <= 3); }
  const tip = (n, i) => { const a = i * TAU / n, d = i % 2 ? .40 : .47; return [Math.sin(a) * d, -Math.cos(a) * d]; };
  /* ---------- the sparks, thin hot lines that fork at the end ---------- */
  const COL = [[255, 253, 236], [255, 240, 150], [255, 205, 70], [255, 138, 52]], DAY = [[255, 47, 126], [255, 84, 120], [255, 138, 70], [255, 184, 70]];
  class Fire {
    constructor(canvas, {rate = 70, reach = 1, max = 220, day = false} = {}) { Object.assign(this, {day, c: canvas, x: canvas.getContext('2d'), rate, reach, max, p: [], on: false, t: 0, due: 0, src: null}); }
    /* where the sparks come from: a circle, or a rounded square for the QR code. Numbers are CSS pixels inside the canvas. */
    from(src) { this.src = src; return this; }
    fit() { const w = this.c.clientWidth, h = this.c.clientHeight, k = Math.min(devicePixelRatio || 1, 2, 1700 / Math.max(w, h, 1)); if (this.c.width !== Math.round(w * k) || this.c.height !== Math.round(h * k)) { this.c.width = Math.round(w * k); this.c.height = Math.round(h * k); } this.k = k; }
    add(n = 1, power = 1, at = null) {
      const s = this.src; if (!s || calm) return;
      for (let i = 0; i < n && this.p.length < this.max; i++) {
        const a = rnd(0, TAU), c = Math.cos(a), q = Math.sin(a); let x, y, z = s.r;
        if (at) { x = at[0]; y = at[1]; } else if (s.w) { const m = Math.min(s.w / Math.max(1e-6, Math.abs(c)), s.h / Math.max(1e-6, Math.abs(q))); x = s.x + c * m; y = s.y + q * m; z = s.w * .5; } else { x = s.x + c * s.r; y = s.y + q * s.r; }
        const v = z * this.reach * power * rnd(2.2, 7.6) * (Math.random() < .16 ? 1.5 : 1), b = a + rnd(-.16, .16);
        this.p.push({x, y, vx: Math.cos(b) * v, vy: Math.sin(b) * v, t: 0, l: rnd(.26, .62), w: Math.max(.8, z * rnd(.016, .034)), z, f: Math.random() < .42});
      }
    }
    start() { if (this.on || calm) return this; this.on = true; this.run(); return this; }
    stop() { this.on = false; return this; }          // the sparks already in the air finish on their own
    pop(n, power = 1.2, at = null) { this.add(n, power, at); this.run(); return this; }
    run() { if (this.live || calm) return; this.live = true; this.t = performance.now(); const f = now => { if (!this.c.isConnected || document.hidden && !this.on) { this.live = false; this.p = []; return; } const dt = Math.min(.04, (now - this.t) / 1000); this.t = now; this.step(dt); if (this.on || this.p.length) requestAnimationFrame(f); else { this.live = false; this.x.clearRect(0, 0, this.c.width, this.c.height); } }; requestAnimationFrame(f); }
    step(dt) {
      const {x, p} = this; this.fit(); const k = this.k; if (this.on && this.c.width > 1) { this.due += dt * this.rate * (this.flick = Math.max(.35, Math.min(1.7, (this.flick || 1) + rnd(-.22, .22)))); const n = this.due | 0; this.due -= n; this.add(n); }
      x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, this.c.width / k, this.c.height / k); const pal = this.day ? DAY : COL; x.globalCompositeOperation = this.day ? 'source-over' : 'lighter'; x.lineCap = 'round';
      const more = [];
      for (const q of p) {
        q.t += dt; const u = q.t / q.l, d = Math.exp(-3.1 * dt); q.vx *= d; q.vy = q.vy * d + q.z * 1.1 * dt; q.x += q.vx * dt; q.y += q.vy * dt; if (u >= 1) { if (q.f) for (let i = 0, n = 3 + (Math.random() * 3 | 0), a0 = rnd(0, TAU); i < n; i++) { const a = a0 + i * TAU / n + rnd(-.3, .3), v = q.z * rnd(.5, 1.3); more.push({x: q.x, y: q.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, l: rnd(.09, .17), w: q.w * .72, z: q.z, f: false}); } continue; }
        const i = Math.min(2.999, u * 3), a = pal[i | 0], b = pal[(i | 0) + 1], m = i % 1, tl = .085 * (1 - u * .55), al = u < .12 ? u / .12 : 1 - (u - .12) / .88 * .75;
        x.strokeStyle = `rgba(${a.map((v, j) => Math.round(v + (b[j] - v) * m)).join()},${al})`; x.lineWidth = q.w * (1 - u * .55); x.beginPath(); x.moveTo(q.x - q.vx * tl, q.y - q.vy * tl); x.lineTo(q.x, q.y); x.stroke();
        if (u < .5) { x.fillStyle = `rgba(${this.day ? '255,61,134' : '255,252,232'},${1 - u * 1.6})`; x.beginPath(); x.arc(q.x, q.y, q.w * .62, 0, TAU); x.fill(); }
      }
      this.p = p.filter(q => q.t < q.l).concat(more); x.globalCompositeOperation = 'source-over';
    }
  }
  return {rays, frame, light, tip, Fire, calm};
})();
