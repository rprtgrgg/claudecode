/* The recap's editor. Before a guest's video plays, the app listens to all of it, finds the pauses between sentences
   and decides where it can be cut. Photos only come in at those cuts, never over someone who is talking. */
const KCuts = (() => {
  const RATE = 16000, HOP = 320, STEP = HOP / RATE, got = new Map;                      // it listens in steps of 0.02 s
  /* how loud the voice is over time, in decibels; other sounds such as deep music are turned down first */
  async function levels(blob) {
    const raw = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer()), off = new OfflineAudioContext(1, raw.length, RATE), s = off.createBufferSource(), hp = off.createBiquadFilter();
    s.buffer = raw; hp.type = 'highpass'; hp.frequency.value = 220; s.connect(hp).connect(off.destination); s.start();
    const a = (await off.startRendering()).getChannelData(0), n = Math.floor(a.length / HOP), e = new Float32Array(n), d = new Float32Array(n);
    for (let i = 0; i < n; i++) { let t = 0; for (let k = i * HOP, z = k + HOP; k < z; k++) t += a[k] * a[k]; e[i] = t / HOP; }
    for (let i = 0; i < n; i++) { let t = 0, c = 0; for (let k = Math.max(0, i - 1); k <= Math.min(n - 1, i + 1); k++) { t += e[k]; c++; } d[i] = 10 * Math.log10(t / c + 1e-9); }
    return d;
  }
  /* where someone starts and stops talking, and every pause in between */
  function pauses(d) {
    const n = d.length; if (n < 50) return null; const o = Float32Array.from(d).sort(), lo = o[n * .08 | 0], hi = o[n * .92 | 0]; if (hi < -58 || hi - lo < 8) return null;   // silence, or one steady noise: nothing to cut on
    const thr = lo + Math.max(3.5, (hi - lo) * .36), R = []; for (let i = 0; i < n; i++) if (d[i] < thr) { const a = i; while (i < n && d[i] < thr) i++; R.push([a, i]); }
    const J = []; for (const r of R) { const l = J[J.length - 1]; if (l && r[0] - l[1] <= 3) l[1] = r[1]; else J.push(r.slice()); }                         // a click or a breath does not end a pause
    let first = 0, last = n; const g = []; for (const [a, b] of J) { if (a <= 2) first = b; else if (b >= n - 2) last = a; else if (b - a >= 13) { let m = 0, q = a + 2, low = 1e9; for (let i = a; i < b; i++) { m += d[i]; if (i > a + 1 && i < b - 2) { const v = d[i - 1] + d[i] + d[i + 1]; if (v < low) { low = v; q = i; } } } g.push({a: a * STEP, b: b * STEP, q: q * STEP, deep: clamp((thr - m / (b - a)) / (thr - lo + .1))}); } }
    return {first: first * STEP, last: last * STEP, dur: n * STEP, g};
  }
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  /* the best set of cuts: pieces of about ten seconds, and long, clear pauses before short ones */
  function plan(secs, h, photos) {
    if (!h) return [{a: 0, b: secs, s: 0, last: true}];
    const end = h.dur - h.last > 1.3 && secs - h.last < 60 ? Math.min(secs, Math.max(h.last + .8, h.dur - 3)) : secs, start = h.first > 1 ? Math.min(h.first - .55, 3) : 0, A = [{at: start, cost: 0, from: -1}];
    const G = photos ? h.g.filter(p => p.a - Math.max(start, h.first) > 4 && Math.min(end, h.last) - p.b > 3.5) : [], fit = l => l < 4.5 ? 99 : ((l - 10.5) / (l < 10.5 ? 5 : 6.2)) ** 2, hard = p => 8 * Math.exp(-(p.b - p.a - .26) / .085) + .7 * (1 - p.deep);
    G.forEach(p => { let best = null; A.forEach((q, i) => { const c = q.cost + fit(p.a - (q.p ? q.p.b : Math.max(start, h.first))) + hard(p); if (!best || c < best.cost) best = {p, cost: c, from: i}; }); A.push(best); });
    let win = null; A.forEach((q, i) => { const l = Math.min(end, h.last) - (q.p ? q.p.b : Math.max(start, h.first)), c = q.cost + (l < 3.5 ? 99 : l < 10.5 ? ((l - 10.5) / 7.5) ** 2 : fit(l)) - .15; if (!win || c < win.c) win = {c, i}; });
    const C = []; for (let i = win.i; i > 0; i = A[i].from) C.unshift(A[i].p);
    /* a piece ends just after the last word (in a short pause, at its quietest point), and the next one starts just before the first word */
    const P = []; let a = start, s = Math.max(start, h.first); for (const p of C) { const b = p.b - p.a < .5 ? p.q : p.a + .22; P.push({a, b, s}); s = p.b; a = Math.max(b, p.b - .6); } P.push({a, b: end, s, last: true, whole: end >= secs - .05}); return P;
  }
  return {plan, pauses, levels,
    /* the pieces of one message; if the browser cannot listen to it, the message is simply played whole */
    async parts(id, load, secs, photos = true) {
      if (!got.has(id)) { got.set(id, (async () => { try { return pauses(await levels(await load())); } catch (e) { return null; } })()); while (got.size > 60) got.delete(got.keys().next().value); }
      const slow = new Promise(r => setTimeout(r, 9000, null)); return plan(secs, await Promise.race([got.get(id), slow]), photos);
    }
  };
})();
