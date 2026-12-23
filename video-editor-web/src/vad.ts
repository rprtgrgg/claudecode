// Voice activity from loudness, tuned for phone-recorded talking heads.
// Works on 16 kHz mono. Returns voiced regions in seconds.

export interface Region { s0: number; s1: number }

const FRAME = 0.02; // 20 ms frames

export function frameLevelsDb(pcm: Float32Array, sr: number): Float32Array {
  // Simple speech-band emphasis: one-pole high-pass (~150 Hz) before RMS.
  const n = Math.floor(pcm.length / (sr * FRAME));
  const hop = Math.floor(sr * FRAME);
  const out = new Float32Array(n);
  const a = Math.exp(-2 * Math.PI * 150 / sr);
  let prevX = 0, prevY = 0;
  for (let f = 0; f < n; f++) {
    let sum = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      const x = pcm[i];
      const y = a * (prevY + x - prevX);
      prevX = x; prevY = y;
      sum += y * y;
    }
    out[f] = 10 * Math.log10(sum / hop + 1e-12);
  }
  return out;
}

function percentile(arr: Float32Array, p: number): number {
  const a = Array.from(arr).sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.max(0, Math.floor(p * (a.length - 1))))];
}

export interface VadResult { regions: Region[]; levels: Float32Array; threshold: number; floor: number; peak: number }

export function detectVoice(pcm: Float32Array, sr: number): VadResult {
  const levels = frameLevelsDb(pcm, sr);
  if (levels.length === 0) return { regions: [], levels, threshold: 0, floor: 0, peak: 0 };
  const floor = percentile(levels, 0.1);
  const peak = percentile(levels, 0.98);
  // Threshold sits between the room noise and the voice, nearer the noise so soft syllables count.
  const threshold = Math.max(floor + 6, Math.min(floor + 0.3 * (peak - floor), peak - 30));
  const voiced = new Uint8Array(levels.length);
  for (let i = 0; i < levels.length; i++) voiced[i] = levels[i] > threshold ? 1 : 0;
  // Close small holes (consonants, short breaths inside a phrase): 160 ms.
  fillHoles(voiced, Math.round(0.16 / FRAME));
  // Drop blips shorter than 80 ms (clicks, taps).
  dropShort(voiced, Math.round(0.08 / FRAME));
  const regions: Region[] = [];
  let start = -1;
  for (let i = 0; i <= voiced.length; i++) {
    const v = i < voiced.length ? voiced[i] : 0;
    if (v && start < 0) start = i;
    if (!v && start >= 0) { regions.push({ s0: start * FRAME, s1: i * FRAME }); start = -1; }
  }
  return { regions, levels, threshold, floor, peak };
}

function fillHoles(v: Uint8Array, maxLen: number) {
  let i = 0;
  while (i < v.length) {
    if (v[i] === 0) {
      let j = i; while (j < v.length && v[j] === 0) j++;
      if (i > 0 && j < v.length && j - i <= maxLen) v.fill(1, i, j);
      i = j;
    } else i++;
  }
}
function dropShort(v: Uint8Array, minLen: number) {
  let i = 0;
  while (i < v.length) {
    if (v[i] === 1) {
      let j = i; while (j < v.length && v[j] === 1) j++;
      if (j - i < minLen) v.fill(0, i, j);
      i = j;
    } else i++;
  }
}

/** Mean level (dB) over [s0, s1] from the frame levels. */
export function levelAt(levels: Float32Array, s0: number, s1: number): number {
  const a = Math.max(0, Math.floor(s0 / FRAME)), b = Math.min(levels.length, Math.ceil(s1 / FRAME));
  if (b <= a) return -120;
  let m = -120; for (let i = a; i < b; i++) m = Math.max(m, levels[i]);
  return m;
}
export const VAD_FRAME = FRAME;
