// Barkada Snowball Fight - background music, made in code (no music files, so nobody else owns it).
// Two songs: a calm, twinkly one for the menus and a fast, bouncy one for games, with sleigh bells.
// A small scheduler plays one sixteenth note at a time, a moment ahead, so it keeps time on slow phones.

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI note number to Hz

// chords as MIDI root notes and chord shapes; melodies as scale steps (null = rest)
const SONGS = {
  menu: { // calm: C major 7 - A minor 7 - F major 7 - G, slow, bells and a soft pad
    bpm: 84,
    chords: [[48, [0, 4, 7, 11]], [45, [0, 3, 7, 10]], [41, [0, 4, 7, 11]], [43, [0, 4, 7, 10]]],
    bells: [72, 76, 79, 83, 79, 76, 74, 76, 72, 69, 72, 76, 74, 71, 74, 79],
    drums: false,
  },
  game: { // exciting: A minor - F - C - G, quick, drums, bass, a bouncy lead and sleigh bells
    bpm: 148,
    chords: [[45, [0, 3, 7]], [41, [0, 4, 7]], [48, [0, 4, 7]], [43, [0, 4, 7]]],
    lead: [
      [76, null, 76, 79, 81, null, 79, 76, 74, null, 72, 74, 76, null, null, null],
      [77, null, 77, 76, 74, null, 72, 74, 76, null, 72, null, 69, null, null, null],
      [79, null, 79, 81, 84, null, 81, 79, 76, null, 79, 81, 79, null, 76, null],
      [74, null, 76, 74, 71, null, 74, 79, 78, null, 79, null, 83, null, null, null],
    ],
    drums: true,
  },
};

export function makeMusic(getCtx) {
  let ctx = null, out = null, song = null, step = 0, next = 0, timer = null, noiseBuf = null;
  let volume = 0.5, on = true, hype = false;

  function ensure() {
    ctx = getCtx();
    if (!ctx) return false;
    if (!out) {
      out = ctx.createGain(); out.gain.value = on ? volume : 0;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
      out.connect(comp).connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return true;
  }
  function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
  function osc(type, f, t, dur, peak, { a = 0.01, cut = 0, detune = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f; o.detune.value = detune;
    let node = o;
    if (cut) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; o.connect(fl); node = fl; }
    node.connect(g).connect(out); env(g, t, a, peak, dur);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(t, dur, peak, type, freq, q = 1) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(g).connect(out); env(g, t, 0.002, peak, dur);
    s.start(t, Math.random() * 0.3); s.stop(t + dur + 0.02);
  }
  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    o.connect(g).connect(out); env(g, t, 0.003, 0.55, 0.2); o.start(t); o.stop(t + 0.25);
  }

  // play one sixteenth note of the current song
  function play(t, i) {
    const s = SONGS[song], bar = Math.floor(i / 16) % 4, sx = i % 16, beat = 60 / s.bpm / 4;
    const [root, shape] = s.chords[bar];
    if (song === 'menu') {
      if (sx === 0) shape.forEach((n, k) => { osc('triangle', NOTE(root + 12 + n), t, beat * 16, 0.05, { a: 0.4, detune: k * 4 - 6 }); osc('sine', NOTE(root + 24 + n), t, beat * 16, 0.025, { a: 0.6 }); });
      if (sx % 2 === 0) { const n = s.bells[(bar * 8 + sx / 2) % s.bells.length]; osc('sine', NOTE(n), t, 0.9, 0.06, { a: 0.005 }); osc('sine', NOTE(n + 12), t, 0.5, 0.02, { a: 0.005 }); }
      if (sx === 0 || sx === 8) osc('sine', NOTE(root), t, beat * 7, 0.12, { a: 0.05 });
      if (sx % 4 === 2) noise(t, 0.05, 0.025, 'highpass', 8000); // a soft sleigh bell
      return;
    }
    // the game song
    if (sx % 4 === 0) kick(t);
    if (sx === 4 || sx === 12) { noise(t, 0.16, 0.3, 'bandpass', 1800, 0.8); osc('triangle', 190, t, 0.08, 0.12); } // clap and snare
    if (sx % 2 === 1 || hype) noise(t, 0.04, hype ? 0.08 : 0.06, 'highpass', 9000); // sleigh bells / hats
    if (sx % 8 === 6) noise(t, 0.12, 0.07, 'bandpass', 7500, 3); // a jingle
    // bass: root on the beat, octave on the off-beat
    const bn = sx % 4 === 2 ? root + 12 : root;
    if (sx % 2 === 0) osc('sawtooth', NOTE(bn - 12), t, beat * 1.8, 0.11, { cut: 700 });
    // chord stabs on the off-beats
    if (sx % 4 === 2) shape.forEach((n) => osc('square', NOTE(root + 12 + n), t, beat * 1.2, 0.022, { cut: 2200 }));
    // the lead tune (and an octave up in the final seconds)
    const ln = s.lead[bar][sx];
    if (ln) { osc('square', NOTE(ln), t, beat * 1.7, 0.05, { cut: 3200 }); osc('triangle', NOTE(ln + 12), t, beat * 1.2, hype ? 0.035 : 0.015); }
  }
  function tick() {
    if (!song || !ctx) return;
    const beat = 60 / SONGS[song].bpm / 4 / (hype ? 1.06 : 1);
    while (next < ctx.currentTime + 0.15) {
      if (next < ctx.currentTime - 0.3) next = ctx.currentTime + 0.05; // the tab was asleep: start again from now
      play(next, step++);
      next += beat;
    }
  }

  return {
    // which song: 'menu', 'game' or null for silence
    play(name) {
      if (name === song) return;
      song = name; step = 0; hype = false;
      if (!song) { if (timer) clearInterval(timer); timer = null; return; }
      if (!ensure()) return;
      next = ctx.currentTime + 0.1;
      if (!timer) timer = setInterval(tick, 40);
    },
    get song() { return song; },
    set hype(v) { hype = !!v; }, // the last seconds of a game: a little faster and busier
    get on() { return on; },
    get volume() { return volume; },
    // music volume 0..1 (0 = off), kept for next time by the caller
    setVolume(v) {
      volume = Math.max(0, Math.min(1, v)); on = volume > 0;
      if (out) out.gain.setTargetAtTime(on ? volume : 0, ctx.currentTime, 0.1);
    },
    _stepForTests(name, i) { song = name; if (ensure()) play(ctx.currentTime, i); },
  };
}
