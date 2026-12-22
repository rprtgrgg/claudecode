import { Input, ALL_FORMATS, BlobSource, AudioBufferSink, CanvasSink, InputVideoTrack, InputAudioTrack } from 'mediabunny';
import type { SourceInfo } from './types';

export interface OpenMedia {
  input: Input; video: InputVideoTrack; audio: InputAudioTrack | null; info: SourceInfo; file: File;
}

export async function openMedia(file: File): Promise<OpenMedia> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const video = await input.getPrimaryVideoTrack();
  if (!video) throw new Error('This file has no video in it.');
  if (!(await video.canDecode())) throw new Error('This browser cannot read this video format. Try Chrome or Edge on a computer, or export the video as MP4 (H.264).');
  const audio = await input.getPrimaryAudioTrack();
  const duration = await input.computeDuration();
  let fps = 30;
  try { const st = await video.computePacketStats(120); fps = st.averagePacketRate || 30; } catch { /* keep 30 */ }
  const info: SourceInfo = {
    width: video.displayWidth, height: video.displayHeight, duration, fps,
    hasAudio: !!audio && (await audio.canDecode()), name: file.name,
  };
  return { input, video, audio: info.hasAudio ? audio : null, info, file };
}

/** Whole audio track as planar Float32 channels at the track's own rate. */
export async function decodeAudio(m: OpenMedia, onProgress?: (f: number) => void): Promise<{ channels: Float32Array[]; sr: number }> {
  if (!m.audio) {
    const sr = 48000; const n = Math.ceil(m.info.duration * sr);
    return { channels: [new Float32Array(n), new Float32Array(n)], sr };
  }
  const sink = new AudioBufferSink(m.audio);
  const sr = m.audio.sampleRate;
  const nch = Math.min(2, m.audio.numberOfChannels);
  const total = Math.ceil(m.info.duration * sr) + sr;
  const chans = Array.from({ length: nch }, () => new Float32Array(total));
  for await (const { buffer, timestamp } of sink.buffers()) {
    const off = Math.max(0, Math.round(timestamp * sr));
    for (let c = 0; c < nch; c++) {
      const src = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1));
      const len = Math.min(src.length, total - off);
      if (len > 0) chans[c].set(src.subarray(0, len), off);
    }
    onProgress?.(Math.min(1, timestamp / m.info.duration));
  }
  if (nch === 1) chans.push(chans[0]);
  return { channels: chans, sr };
}

export function toMono16k(channels: Float32Array[], sr: number): Float32Array {
  const n = channels[0].length;
  const ratio = sr / 16000;
  const outLen = Math.floor(n / ratio);
  const out = new Float32Array(outLen);
  // Average over the source span of each output sample (cheap low-pass + decimate).
  for (let i = 0; i < outLen; i++) {
    const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio));
    let s = 0;
    for (let j = a; j < b && j < n; j++) s += (channels[0][j] + channels[1][j]) * 0.5;
    out[i] = s / (b - a);
  }
  return out;
}

export function frameSink(m: OpenMedia, width?: number): CanvasSink {
  // Upright frames (rotation from the file is applied). Small width for analysis, full for render.
  if (width) {
    const h = Math.round(width * m.info.height / m.info.width);
    return new CanvasSink(m.video, { width, height: h, fit: 'fill', poolSize: 2 });
  }
  return new CanvasSink(m.video, { poolSize: 3 });
}
