import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { FacePoint } from './types';
import type { OpenMedia } from './media';
import { frameSink } from './media';

let landmarker: PoseLandmarker | null = null;

async function getLandmarker(base: string): Promise<PoseLandmarker> {
  if (landmarker) return landmarker;
  const fileset = await FilesetResolver.forVisionTasks(base + 'wasm');
  landmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: base + 'models/pose_landmarker_lite.task', delegate: 'CPU' },
    runningMode: 'IMAGE', numPoses: 1, minPoseDetectionConfidence: 0.4,
  });
  return landmarker;
}

/** Face position every `step` seconds (upright, normalised). Empty if no person is found. */
export async function trackFace(m: OpenMedia, base: string, step = 0.25, onProgress?: (f: number) => void): Promise<FacePoint[]> {
  let lm: PoseLandmarker;
  try { lm = await getLandmarker(base); } catch (e) { console.warn('face finder unavailable', e); return []; }
  const sink = frameSink(m, 320);
  const times: number[] = [];
  for (let s = 0.05; s < m.info.duration - 0.05; s += step) times.push(s);
  const pts: FacePoint[] = [];
  let i = 0;
  for await (const wc of sink.canvasesAtTimestamps(times)) {
    const s = times[i++];
    onProgress?.(i / times.length);
    if (!wc) continue;
    const res = lm.detect(wc.canvas as HTMLCanvasElement);
    const p = res.landmarks?.[0];
    if (!p) continue;
    const head = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(k => p[k]).filter(q => q && (q.visibility ?? 1) > 0.3);
    if (head.length < 3) continue;
    const cx = head.reduce((a, q) => a + q.x, 0) / head.length;
    const cy = head.reduce((a, q) => a + q.y, 0) / head.length;
    const xs = head.map(q => q.x), ys = head.map(q => q.y);
    // Ears-to-ears width is about 0.75 of the face; aspect correction to width units.
    const aspect = m.info.height / m.info.width;
    const size = Math.max((Math.max(...xs) - Math.min(...xs)) / 0.75, (Math.max(...ys) - Math.min(...ys)) * aspect / 0.6);
    pts.push({ s, cx, cy, size: Math.min(1, Math.max(0.05, size)) });
  }
  return pts;
}

export function median(a: number[]): number {
  if (!a.length) return NaN;
  const b = [...a].sort((x, y) => x - y); const k = b.length >> 1;
  return b.length % 2 ? b[k] : (b[k - 1] + b[k]) / 2;
}

/** Robust face centre over a source range, falling back to the whole-clip value. */
export function faceIn(pts: FacePoint[], s0: number, s1: number, fallback: { cx: number; cy: number; size: number }) {
  const sel = pts.filter(p => p.s >= s0 - 0.2 && p.s <= s1 + 0.2);
  if (sel.length < 1) return fallback;
  return { cx: median(sel.map(p => p.cx)), cy: median(sel.map(p => p.cy)), size: median(sel.map(p => p.size)) };
}
