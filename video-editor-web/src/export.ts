import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';
import type { Plan } from './types';
import type { OpenMedia } from './media';
import { frameSink } from './media';
import { drawFrame } from './render';
import { sourceAt } from './edit';
import { OUT_SR } from './audio';

let aacReady = false;

export async function exportVideo(m: OpenMedia, plan: Plan, audio: Float32Array[], onProgress: (f: number, msg: string) => void, cancelled: () => boolean = () => false): Promise<Blob> {
  const { w: W, h: H, fps } = plan.out;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const vcodec = (await canEncodeVideo('avc', { width: W, height: H })) ? 'avc' : 'vp9';
  if (!aacReady && !(await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: OUT_SR }))) { registerAacEncoder(); }
  aacReady = true;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  // About 6 Mbit/s at 1080x1920: a minute is roughly 45 MB, which is what Reels/TikTok/Shorts keep anyway.
  const vsrc = new CanvasSource(canvas, { codec: vcodec, bitrate: Math.round(6e6 * (W * H) / (1080 * 1920)), keyFrameInterval: 2 });
  output.addVideoTrack(vsrc, { frameRate: fps });
  const asrc = new AudioBufferSource({ codec: 'aac', bitrate: 192000 });
  output.addAudioTrack(asrc);
  await output.start();

  const n = Math.round(plan.duration * fps);
  const times: number[] = []; const srcTimes: number[] = [];
  let lastS = -1;
  for (let i = 0; i < n; i++) {
    const t = i / fps; times.push(t);
    const at = sourceAt(plan, t);
    let s = at ? at.s : 0;
    if (s < lastS) s = lastS; // keep the read order forward-only
    srcTimes.push(s); lastS = s;
  }
  const sink = frameSink(m);
  let i = 0;
  const started = performance.now();
  for await (const wc of sink.canvasesAtTimestamps(srcTimes)) {
    if (cancelled()) { await output.cancel(); throw new Error('Export stopped'); }
    const t = times[i];
    drawFrame(ctx, plan, t, wc ? wc.canvas : null);
    await vsrc.add(t, 1 / fps);
    i++;
    if (i % 10 === 0) {
      const el = (performance.now() - started) / 1000, left = el / i * (n - i);
      onProgress(i / n * 0.95, `Making the video: ${Math.round(i / n * 100)}% (about ${Math.ceil(left)} s left)`);
    }
  }
  vsrc.close();
  const ab = new AudioBuffer({ length: audio[0].length, numberOfChannels: 2, sampleRate: OUT_SR });
  ab.copyToChannel(audio[0] as Float32Array<ArrayBuffer>, 0); ab.copyToChannel(audio[1] as Float32Array<ArrayBuffer>, 1);
  onProgress(0.97, 'Adding the sound…');
  await asrc.add(ab);
  asrc.close();
  await output.finalize();
  onProgress(1, 'Done');
  return new Blob([(output.target as BufferTarget).buffer!], { type: 'video/mp4' });
}
