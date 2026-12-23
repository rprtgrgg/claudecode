// Speech to text, in the browser. Whisper models come from Hugging Face the first time
// and are then kept by the browser. Optional: a Groq or OpenAI key for faster cloud captions.
import type { Word } from './types';
import type { Region } from './vad';

export type Lang = 'taglish' | 'english' | 'tagalog' | 'auto';
export interface AsrOptions {
  language: Lang;
  quality: 'balanced' | 'best' | 'fast';
  base: string;                 // where the app's own files are (onnx runtime files)
  provider?: 'local' | 'groq' | 'openai';
  apiKey?: string;
  onStatus?: (msg: string, frac?: number) => void;
}
export interface AsrResult { words: Word[]; model: string; wordTimed: boolean }

export interface ModelChoice { id: string; word: boolean; dtype: any; device: 'webgpu' | 'wasm'; label: string }

async function webgpuInfo(): Promise<{ ok: boolean; f16: boolean }> {
  try {
    const gpu = (navigator as any).gpu; if (!gpu) return { ok: false, f16: false };
    const ad = await gpu.requestAdapter(); if (!ad) return { ok: false, f16: false };
    return { ok: true, f16: ad.features.has('shader-f16') };
  } catch { return { ok: false, f16: false }; }
}

async function candidates(quality: 'balanced' | 'best' | 'fast'): Promise<ModelChoice[]> {
  const g = await webgpuInfo();
  const list: ModelChoice[] = [];
  const big = [
    { id: 'onnx-community/whisper-large-v3-turbo_timestamped', word: true },
    { id: 'onnx-community/whisper-large-v3-turbo', word: false },
  ];
  const small = [
    { id: 'onnx-community/whisper-small_timestamped', word: true },
    { id: 'onnx-community/whisper-base_timestamped', word: true },
  ];
  // Download sizes (first time only): balanced about 0.5 GB (4-bit), best about 1.6 GB (16-bit), fast about 0.25 GB.
  const gpuEnc = quality === 'best' ? (g.f16 ? 'fp16' : 'fp32') : (g.f16 ? 'q4f16' : 'q4');
  const cpuEnc = quality === 'best' ? 'q8' : 'q4';
  const cpuDec = quality === 'best' ? 'q8' : 'q4';
  const order = quality === 'fast' ? small : [...big, ...small];
  const dt = (m: { id: string }, dev: 'webgpu' | 'wasm') => {
    const isBig = m.id.includes('large');
    if (dev === 'webgpu') return { encoder_model: isBig ? gpuEnc : (g.f16 ? 'fp16' : 'fp32'), decoder_model_merged: 'q4' };
    return { encoder_model: isBig ? cpuEnc : 'q8', decoder_model_merged: isBig ? cpuDec : 'q8' };
  };
  if (g.ok) for (const m of order) list.push({ ...m, device: 'webgpu', dtype: dt(m, 'webgpu'), label: m.id.split('/')[1] + ' (graphics card)' });
  for (const m of order) list.push({ ...m, device: 'wasm', dtype: dt(m, 'wasm'), label: m.id.split('/')[1] + ' (processor)' });
  return list;
}

export const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

let cached: { key: string; pipe: any; choice: ModelChoice } | null = null;

async function loadPipe(opts: AsrOptions): Promise<{ pipe: any; choice: ModelChoice }> {
  // The speech library loads from a public code CDN the first time (it is large, and the speech
  // models themselves come from Hugging Face anyway). Tests can point it at a local copy.
  const g = globalThis as any;
  const url: string = g.__TF_URL || TRANSFORMERS_CDN;
  const tf: any = await import(/* @vite-ignore */ url);
  tf.env.allowLocalModels = false;
  if (g.__ORT_PATH) tf.env.backends.onnx.wasm.wasmPaths = g.__ORT_PATH;
  const list = await candidates(opts.quality);
  const errors: string[] = [];
  for (const c of list) {
    const key = c.id + c.device + JSON.stringify(c.dtype);
    if (cached?.key === key) return cached;
    try {
      const files: Record<string, { loaded: number; total: number }> = {};
      opts.onStatus?.(`Getting the speech model (first time only, about ${opts.quality === 'best' ? '1.6 GB' : opts.quality === 'fast' ? '0.25 GB' : '0.5 GB'})…`, 0);
      const pipe = await tf.pipeline('automatic-speech-recognition', c.id, {
        device: c.device, dtype: c.dtype,
        progress_callback: (p: any) => {
          if (p.status === 'progress' && p.file) {
            files[p.file] = { loaded: p.loaded, total: p.total };
            const tot = Object.values(files).reduce((a, f) => a + f.total, 0);
            const got = Object.values(files).reduce((a, f) => a + f.loaded, 0);
            opts.onStatus?.(`Getting the speech model (first time only): ${(got / 1e6).toFixed(0)} of ${(tot / 1e6).toFixed(0)} MB`, tot ? got / tot : 0);
          }
        },
      } as any);
      cached = { key, pipe, choice: c };
      return cached;
    } catch (e: any) {
      console.warn('speech model failed', c.label, e);
      errors.push(`${c.label}: ${e?.message || e}`);
      // No internet (or the model site is blocked): trying smaller models won't help.
      if (/failed to fetch|networkerror|load failed/i.test(String(e?.message || e))) {
        throw new Error('the speech model could not be downloaded. Check your internet connection, then press "Make my video" again');
      }
    }
  }
  throw new Error('No speech model could load. ' + errors.slice(0, 3).join(' | '));
}

/** Group voiced regions into chunks under maxLen seconds, split at the longest pauses. */
export function chunkRegions(regions: Region[], maxLen = 24, pad = 0.25): Region[] {
  const out: Region[] = [];
  let cur: Region | null = null;
  for (const r of regions) {
    if (!cur) { cur = { s0: Math.max(0, r.s0 - pad), s1: r.s1 + pad }; continue; }
    if (r.s1 + pad - cur.s0 <= maxLen) cur.s1 = r.s1 + pad;
    else { out.push(cur); cur = { s0: Math.max(cur.s1 - pad, r.s0 - pad), s1: r.s1 + pad }; }
  }
  if (cur) out.push(cur);
  // A single region longer than maxLen is split evenly.
  const res: Region[] = [];
  for (const c of out) {
    const n = Math.ceil((c.s1 - c.s0) / 28);
    for (let i = 0; i < n; i++) res.push({ s0: c.s0 + (c.s1 - c.s0) * i / n, s1: c.s0 + (c.s1 - c.s0) * (i + 1) / n });
  }
  return res;
}

function langArg(l: Lang): string | null {
  // Taglish is decoded as Tagalog: English words stay English, Tagalog stays Tagalog (tested on the desktop build).
  return l === 'english' ? 'english' : l === 'auto' ? null : 'tagalog';
}

/** Spread segment words over the voiced time inside the segment, by length. */
export function spreadWords(text: string, a: number, b: number, voiced: Region[]): Word[] {
  const toks = text.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return [];
  let spans = voiced.map(r => ({ s0: Math.max(a, r.s0), s1: Math.min(b, r.s1) })).filter(r => r.s1 - r.s0 > 0.05);
  if (!spans.length) spans = [{ s0: a, s1: b }];
  const total = spans.reduce((x, r) => x + r.s1 - r.s0, 0);
  const weights = toks.map(t => Math.max(2, t.replace(/[^\p{L}\p{N}]/gu, '').length) + 1);
  const wsum = weights.reduce((x, y) => x + y, 0);
  // Each word goes to the voiced stretch holding its middle, so no word straddles a pause.
  const groups: number[][] = spans.map(() => []);
  let acc = 0;
  toks.forEach((_, i) => {
    const mid = acc + total * weights[i] / wsum / 2; acc += total * weights[i] / wsum;
    let rem = mid, k = 0;
    while (k < spans.length - 1 && rem > spans[k].s1 - spans[k].s0) { rem -= spans[k].s1 - spans[k].s0; k++; }
    groups[k].push(i);
  });
  const words: Word[] = [];
  groups.forEach((g, k) => {
    if (!g.length) return;
    const sp = spans[k], gw = g.reduce((x, i) => x + weights[i], 0);
    let x = sp.s0;
    for (const i of g) { const d = (sp.s1 - sp.s0) * weights[i] / gw; words.push({ text: toks[i], s0: x, s1: x + d }); x += d; }
  });
  return words;
}

export async function transcribe(pcm16k: Float32Array, voiced: Region[], opts: AsrOptions, testPipe?: { pipe: any; choice: ModelChoice }): Promise<AsrResult> {
  if (opts.provider && opts.provider !== 'local' && opts.apiKey) return cloudTranscribe(pcm16k, opts);
  const { pipe, choice } = testPipe ?? await loadPipe(opts);
  const chunks = chunkRegions(voiced);
  const words: Word[] = [];
  for (let ci = 0; ci < chunks.length; ci++) {
    const c = chunks[ci];
    opts.onStatus?.(`Writing captions (${ci + 1} of ${chunks.length})…`, ci / chunks.length);
    const audio = pcm16k.subarray(Math.floor(c.s0 * 16000), Math.min(pcm16k.length, Math.ceil(c.s1 * 16000)));
    const args: any = { task: 'transcribe', return_timestamps: choice.word ? 'word' : true };
    const lang = langArg(opts.language); if (lang) args.language = lang;
    const out: any = await pipe(audio, args);
    const segs: any[] = out.chunks ?? [{ text: out.text, timestamp: [0, c.s1 - c.s0] }];
    if (choice.word) {
      for (const w of segs) {
        const t = String(w.text).trim(); if (!t) continue;
        const a = c.s0 + (w.timestamp?.[0] ?? 0), b = c.s0 + (w.timestamp?.[1] ?? (w.timestamp?.[0] ?? 0) + 0.3);
        words.push({ text: t, s0: a, s1: Math.max(a + 0.06, b) });
      }
    } else {
      for (const sg of segs) {
        const a = c.s0 + (sg.timestamp?.[0] ?? 0), b = c.s0 + (sg.timestamp?.[1] ?? c.s1 - c.s0);
        words.push(...spreadWords(String(sg.text), a, b, voiced));
      }
    }
  }
  opts.onStatus?.('Captions written', 1);
  return { words: cleanWords(words), model: choice.label, wordTimed: choice.word };
}

/** Remove Whisper's usual junk: bracketed noises, repeated hallucinated phrases, overlaps. */
export function cleanWords(words: Word[]): Word[] {
  const out: Word[] = [];
  for (const w of words) {
    const t = w.text.replace(/\s+/g, ' ').trim();
    if (!t || /^[\[(].*[\])]$/.test(t) || /^[.,!?…-]+$/.test(t)) { if (out.length && /^[.,!?…]+$/.test(t)) out[out.length - 1].text += t; continue; }
    const prev = out[out.length - 1];
    const s0 = prev ? Math.max(w.s0, prev.s1 - 0.02) : w.s0;
    out.push({ ...w, text: t, s0, s1: Math.max(s0 + 0.05, w.s1) });
  }
  // A phrase of 3+ words repeated 3+ times in a row is a hallucination: keep one copy.
  for (let n = 3; n <= 6; n++) {
    for (let i = 0; i + 3 * n <= out.length; i++) {
      const key = (k: number) => out.slice(k, k + n).map(w => w.text.toLowerCase()).join(' ');
      if (key(i) === key(i + n) && key(i) === key(i + 2 * n)) { out.splice(i + n, 2 * n); i--; }
    }
  }
  return out;
}

function wav16k(pcm: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + pcm.length * 2); const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new Blob([buf], { type: 'audio/wav' });
}

async function cloudTranscribe(pcm: Float32Array, opts: AsrOptions): Promise<AsrResult> {
  const groq = opts.provider === 'groq';
  opts.onStatus?.('Sending the sound to ' + (groq ? 'Groq' : 'OpenAI') + ' for captions…', 0.2);
  const fd = new FormData();
  fd.append('file', wav16k(pcm), 'audio.wav');
  fd.append('model', groq ? 'whisper-large-v3' : 'whisper-1');
  fd.append('response_format', 'verbose_json');
  fd.append('timestamp_granularities[]', 'word');
  fd.append('timestamp_granularities[]', 'segment');
  const lang = opts.language === 'english' ? 'en' : opts.language === 'auto' ? null : 'tl';
  if (lang) fd.append('language', lang);
  const url = groq ? 'https://api.groq.com/openai/v1/audio/transcriptions' : 'https://api.openai.com/v1/audio/transcriptions';
  const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + opts.apiKey }, body: fd });
  if (!r.ok) throw new Error(`Captions service said ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  const words: Word[] = (j.words ?? []).map((w: any) => ({ text: String(w.word).trim(), s0: w.start, s1: w.end }));
  return { words: cleanWords(words), model: groq ? 'Groq whisper-large-v3' : 'OpenAI whisper-1', wordTimed: true };
}
