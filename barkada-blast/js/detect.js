// Barkada Blast - finding people in the camera picture, on the phone itself (MediaPipe object detector).
// Nothing leaves the phone: the picture is checked locally a few times a second.

const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3';

// A box in camera-picture pixels -> a box in screen pixels, for a video drawn with object-fit: cover.
export function videoToScreen(b, vw, vh, W, H) {
  const s = Math.max(W / vw, H / vh);
  const ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
  return { x: ox + b.x * s, y: oy + b.y * s, w: b.w * s, h: b.h * s };
}

// Index of the person box under the screen centre (the crosshair), with a little give; -1 if none.
export function underCrosshair(boxes, W, H, give = 0.08) {
  const cx = W / 2, cy = H / 2;
  let best = -1, bestArea = Infinity;
  boxes.forEach((b, i) => {
    const gx = b.w * give, gy = b.h * give;
    if (cx >= b.x - gx && cx <= b.x + b.w + gx && cy >= b.y - gy && cy <= b.y + b.h + gy && b.w * b.h < bestArea) { best = i; bestArea = b.w * b.h; }
  });
  return best;
}

export async function loadDetector(modelUrl, onStatus = () => {}) {
  onStatus('loading');
  // The detector's engine prints debug notes through a global that some builds forget to define.
  if (typeof globalThis.dbg !== 'function') globalThis.dbg = (...a) => console.debug(...a);
  const { FilesetResolver, ObjectDetector } = await import(`${LIB}/vision_bundle.mjs`);
  const make = async (delegate) => ObjectDetector.createFromOptions(await FilesetResolver.forVisionTasks(`${LIB}/wasm`), {
    baseOptions: { modelAssetPath: modelUrl, delegate },
    runningMode: 'VIDEO', scoreThreshold: 0.4, maxResults: 4, categoryAllowlist: ['person'],
  });
  // Use the graphics chip when the browser has one (phones do); otherwise the main processor.
  let gl = false;
  try { gl = !!document.createElement('canvas').getContext('webgl2'); } catch {}
  let det;
  if (gl) { try { det = await make('GPU'); } catch (e) { console.warn('GPU detector failed, using CPU', e); } }
  if (!det) det = await make('CPU');
  onStatus('ready');
  let lastTs = 0;
  return {
    // Returns person boxes in camera-picture pixels.
    find(video, now) {
      const ts = Math.max(now, lastTs + 1);
      lastTs = ts;
      const r = det.detectForVideo(video, ts);
      return (r.detections || []).filter((d) => d.boundingBox).map((d) => ({ x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height, score: d.categories?.[0]?.score ?? 0 }));
    },
  };
}
