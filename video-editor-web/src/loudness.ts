// ITU-R BS.1770 integrated loudness (LUFS) and simple peak tools, for levelling the voice.

function biquad(x: Float32Array, b0: number, b1: number, b2: number, a1: number, a2: number): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

function kWeight(x: Float32Array, sr: number): Float32Array {
  // Coefficients from the standard's filter design, recomputed for any sample rate.
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan(Math.PI * f0 / sr);
  let Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const s1 = biquad(x, (Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0,
    2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0);
  f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / sr);
  a0 = 1 + K / Q + K * K;
  return biquad(s1, 1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0);
}

export function integratedLufs(channels: Float32Array[], sr: number): number {
  const w = channels.map(c => kWeight(c, sr));
  const block = Math.round(0.4 * sr), hop = Math.round(0.1 * sr);
  const z: number[] = [];
  for (let s = 0; s + block <= w[0].length; s += hop) {
    let sum = 0;
    for (const c of w) { let e = 0; for (let i = s; i < s + block; i++) e += c[i] * c[i]; sum += e / block; }
    z.push(sum);
  }
  const lk = (e: number) => -0.691 + 10 * Math.log10(e + 1e-15);
  const abs = z.filter(e => lk(e) > -70);
  if (!abs.length) return -70;
  const relGate = lk(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const rel = abs.filter(e => lk(e) > relGate);
  if (!rel.length) return -70;
  return lk(rel.reduce((a, b) => a + b, 0) / rel.length);
}

export function peakDb(channels: Float32Array[]): number {
  let m = 0; for (const c of channels) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > m) m = a; }
  return 20 * Math.log10(m + 1e-12);
}
