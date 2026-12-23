// Sound: the voice cut to the edit, cleaned up and levelled, with sound effects made in code.
import type { Plan, Sfx } from './types';
import { integratedLufs, peakDb } from './loudness';

export const OUT_SR = 48000;
const TARGET_LUFS = -14.5;

export function editedVoice(plan: Plan, channels: Float32Array[], sr: number): Float32Array[] {
  const n = Math.ceil(plan.duration * OUT_SR) + 1;
  const out = [new Float32Array(n), new Float32Array(n)];
  const ratio = sr / OUT_SR, fade = Math.round(0.006 * OUT_SR);
  for (const p of plan.parts) {
    if (!p.enabled) continue;
    const o0 = Math.round(p.t0 * OUT_SR), len = Math.round((p.s1 - p.s0) * OUT_SR);
    for (let c = 0; c < 2; c++) {
      const src = channels[Math.min(c, channels.length - 1)];
      for (let i = 0; i < len && o0 + i < n; i++) {
        const x = (p.s0 * OUT_SR + i) * ratio; const j = Math.floor(x), f = x - j;
        const v = (src[j] ?? 0) * (1 - f) + (src[j + 1] ?? 0) * f;
        const g = Math.min(1, i / fade, (len - i) / fade);
        out[c][o0 + i] += v * g;
      }
    }
  }
  return out;
}

function noise(ctx: BaseAudioContext, sec: number): AudioBuffer {
  const b = ctx.createBuffer(2, Math.ceil(sec * ctx.sampleRate), ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let seed = 12345 + c * 777; for (let i = 0; i < d.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = seed / 0x3fffffff - 1; } }
  return b;
}

function playSfx(ctx: OfflineAudioContext, s: Sfx, dest: AudioNode) {
  const t = Math.max(0, s.t);
  const g = ctx.createGain(); g.connect(dest);
  const peak = 0.35 * s.gain;
  if (s.kind === 'whoosh') {
    const src = ctx.createBufferSource(); src.buffer = noise(ctx, 0.5);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(350, t); bp.frequency.exponentialRampToValueAtTime(3200, t + 0.2); bp.frequency.exponentialRampToValueAtTime(900, t + 0.42);
    const pan = ctx.createStereoPanner(); pan.pan.setValueAtTime(-0.6, t); pan.pan.linearRampToValueAtTime(0.6, t + 0.42);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak * 0.9, t + 0.16); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    src.connect(bp).connect(pan).connect(g); src.start(t); src.stop(t + 0.5);
  } else if (s.kind === 'pop') {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.09);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g); o.start(t); o.stop(t + 0.16);
    const n = ctx.createBufferSource(); n.buffer = noise(ctx, 0.03); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(peak * 0.4, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    n.connect(hp).connect(ng).connect(dest); n.start(t);
  } else if (s.kind === 'hit') {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.45);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak * 1.3, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g); o.start(t); o.stop(t + 0.62);
    const n = ctx.createBufferSource(); n.buffer = noise(ctx, 0.25); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(peak * 0.5, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    n.connect(lp).connect(ng).connect(dest); n.start(t);
  } else if (s.kind === 'riser') {
    const src = ctx.createBufferSource(); src.buffer = noise(ctx, 0.7);
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.Q.value = 2;
    hp.frequency.setValueAtTime(250, t); hp.frequency.exponentialRampToValueAtTime(5000, t + 0.6);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak * 0.8, t + 0.58); g.gain.linearRampToValueAtTime(0, t + 0.62);
    src.connect(hp).connect(g); src.start(t); src.stop(t + 0.65);
  } else {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 1900;
    g.gain.setValueAtTime(peak * 0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g); o.start(t); o.stop(t + 0.06);
  }
}

async function renderChain(plan: Plan, voice: Float32Array[], gainDb: number, withSfx: boolean): Promise<Float32Array[]> {
  const ctx = new OfflineAudioContext(2, voice[0].length, OUT_SR);
  const buf = ctx.createBuffer(2, voice[0].length, OUT_SR);
  buf.copyToChannel(voice[0] as Float32Array<ArrayBuffer>, 0); buf.copyToChannel(voice[1] as Float32Array<ArrayBuffer>, 1);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 80; hp.Q.value = 0.7;
  const mud = ctx.createBiquadFilter(); mud.type = 'peaking'; mud.frequency.value = 300; mud.Q.value = 1; mud.gain.value = -1.5;
  const pres = ctx.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 3200; pres.Q.value = 0.9; pres.gain.value = 2.5;
  const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 9000; air.gain.value = 1.5;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -24; comp.knee.value = 8; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.18;
  const gain = ctx.createGain(); gain.gain.value = Math.pow(10, gainDb / 20);
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.06;
  src.connect(hp).connect(mud).connect(pres).connect(air).connect(comp).connect(gain).connect(lim).connect(ctx.destination);
  src.start(0);
  if (withSfx) for (const s of plan.sfx) playSfx(ctx, s, lim);
  const r = await ctx.startRendering();
  return [r.getChannelData(0), r.getChannelData(1)];
}

/** Final mixed sound for the plan, at 48 kHz stereo. */
export async function mixAudio(plan: Plan, channels: Float32Array[], sr: number): Promise<{ channels: Float32Array[]; lufs: number; peak: number }> {
  const voice = editedVoice(plan, channels, sr);
  const dry = await renderChain({ ...plan, sfx: [] }, voice, 0, false);
  const l0 = integratedLufs(dry, OUT_SR);
  const gainDb = Math.max(-12, Math.min(24, TARGET_LUFS - l0));
  const out = await renderChain(plan, voice, gainDb, true);
  let pk = peakDb(out);
  if (pk > -1) { const k = Math.pow(10, (-1 - pk) / 20); for (const c of out) for (let i = 0; i < c.length; i++) c[i] *= k; pk = -1; }
  return { channels: out, lufs: integratedLufs(out, OUT_SR), peak: pk };
}
