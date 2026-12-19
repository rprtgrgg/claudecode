// Barkada Blast - which body part is under the crosshair: head, body, arm, leg or foot.
// Uses the phone's own body-pose finder (MediaPipe pose landmarks). Nothing leaves the phone.
// partAt() is plain math so it can be tested in Node; loadPose() needs a browser.

const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3';

// MediaPipe pose landmark numbers
const L = {
  nose: 0, eyeL: 2, eyeR: 5, earL: 7, earR: 8, mouthL: 9, mouthR: 10,
  shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, pinkyL: 17, pinkyR: 18, idxL: 19, idxR: 20,
  hipL: 23, hipR: 24, knL: 25, knR: 26, anL: 27, anR: 28, heelL: 29, heelR: 30, toeL: 31, toeR: 32,
};

const segDist = (p, a, b) => {
  const vx = b.x - a.x, vy = b.y - a.y, wx = p.x - a.x, wy = p.y - a.y;
  const c = vx * vx + vy * vy;
  const t = c > 0 ? Math.max(0, Math.min(1, (wx * vx + wy * vy) / c)) : 0;
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
};
const inPoly = (p, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// lm: one person's 33 landmarks, already in pixels ({x, y, v} with v = how sure, 0..1). p: the crosshair in the same pixels.
// Returns { part, score } where a lower score is a closer fit (0 = clearly inside), or null if the point isn't on this person.
export function partAt(lm, p, give = 1.6) {
  const ok = (i) => lm[i] && (lm[i].v ?? 1) > 0.3;
  const P = (i) => lm[i];
  if (!ok(L.shL) && !ok(L.shR) && !ok(L.nose)) return null;
  // size of this person on screen
  let sw = ok(L.shL) && ok(L.shR) ? dist(P(L.shL), P(L.shR)) : 0;
  if (ok(L.earL) && ok(L.earR)) sw = Math.max(sw, dist(P(L.earL), P(L.earR)) * 2.2);
  const shM = ok(L.shL) && ok(L.shR) ? mid(P(L.shL), P(L.shR)) : null;
  const hipM = ok(L.hipL) && ok(L.hipR) ? mid(P(L.hipL), P(L.hipR)) : null;
  if (shM && hipM) sw = Math.max(sw, dist(shM, hipM) * 0.55);
  if (!(sw > 0)) return null;

  const cands = [];
  const add = (part, score) => cands.push({ part, score });

  // head: a circle around the face
  const face = [L.nose, L.eyeL, L.eyeR, L.earL, L.earR, L.mouthL, L.mouthR].filter(ok).map(P);
  if (face.length) {
    const c = face.reduce((s, q) => ({ x: s.x + q.x / face.length, y: s.y + q.y / face.length }), { x: 0, y: 0 });
    const r = Math.max(sw * 0.42, ok(L.earL) && ok(L.earR) ? dist(P(L.earL), P(L.earR)) * 0.75 : 0);
    const hc = { x: c.x, y: c.y - r * 0.2 }; // the top of the head is above the eyes
    add('head', dist(p, hc) / r);
  }
  // body: shoulders to hips, plus the neck
  if (ok(L.shL) && ok(L.shR)) {
    const hl = ok(L.hipL) ? P(L.hipL) : { x: P(L.shL).x, y: P(L.shL).y + sw * 1.6 };
    const hr = ok(L.hipR) ? P(L.hipR) : { x: P(L.shR).x, y: P(L.shR).y + sw * 1.6 };
    const grow = (q, c, k) => ({ x: c.x + (q.x - c.x) * k, y: c.y + (q.y - c.y) * k });
    const cen = mid(mid(P(L.shL), P(L.shR)), mid(hl, hr));
    const poly = [P(L.shL), P(L.shR), hr, hl].map((q) => grow(q, cen, 1.08));
    if (inPoly(p, poly)) add('body', 0.35);
    else {
      const e = Math.min(segDist(p, poly[0], poly[1]), segDist(p, poly[1], poly[2]), segDist(p, poly[2], poly[3]), segDist(p, poly[3], poly[0]));
      add('body', 1 + e / (sw * 0.25));
    }
    if (face.length) { // neck
      const nose = ok(L.nose) ? P(L.nose) : face[0];
      add('body', segDist(p, nose, shM) / (sw * 0.22) + 0.2);
    }
  }
  // arms
  const limb = (part, chain, thick, bias = 0) => {
    let best = Infinity;
    for (let i = 0; i < chain.length - 1; i++) if (ok(chain[i]) && ok(chain[i + 1])) best = Math.min(best, segDist(p, P(chain[i]), P(chain[i + 1])));
    if (best < Infinity) add(part, best / (sw * thick) + bias);
  };
  limb('arm', [L.shL, L.elL, L.wrL, L.idxL], 0.2);
  limb('arm', [L.shR, L.elR, L.wrR, L.idxR], 0.2);
  limb('leg', [L.hipL, L.knL, L.anL], 0.26);
  limb('leg', [L.hipR, L.knR, L.anR], 0.26);
  limb('foot', [L.anL, L.heelL, L.toeL, L.anL], 0.16, -0.05);
  limb('foot', [L.anR, L.heelR, L.toeR, L.anR], 0.16, -0.05);

  if (!cands.length) return null;
  // an arm or leg in front of the body counts as the limb when the crosshair is right on it
  const arm = cands.filter((c) => c.part === 'arm' && c.score < 0.7).sort((a, b) => a.score - b.score)[0];
  if (arm) return arm;
  cands.sort((a, b) => a.score - b.score);
  return cands[0].score <= give ? cands[0] : null;
}

// Without a pose: guess the part from where the crosshair sits in the person box.
export function partFromBox(b, x, y) {
  const fy = (y - b.y) / b.h, fx = Math.abs(x - (b.x + b.w / 2)) / (b.w / 2 || 1);
  if (fy < 0.14) return 'head';
  if (fy < 0.52) return fx > 0.62 ? 'arm' : 'body';
  if (fy < 0.93) return 'leg';
  return 'foot';
}

// Best part for the crosshair over all the people the pose finder saw (landmarks in pixels).
export function partUnder(people, p) {
  let best = null;
  for (const lm of people) {
    const r = partAt(lm, p);
    if (r && (!best || r.score < best.score)) best = r;
  }
  return best ? best.part : null;
}

export async function loadPose(modelUrl, onStatus = () => {}) {
  onStatus('loading');
  if (typeof globalThis.dbg !== 'function') globalThis.dbg = (...a) => console.debug(...a);
  const { FilesetResolver, PoseLandmarker } = await import(`${LIB}/vision_bundle.mjs`);
  const make = async (delegate) => PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${LIB}/wasm`), {
    baseOptions: { modelAssetPath: modelUrl, delegate },
    runningMode: 'VIDEO', numPoses: 2, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
  });
  let gl = false;
  try { gl = !!document.createElement('canvas').getContext('webgl2'); } catch {}
  let pl;
  if (gl) { try { pl = await make('GPU'); } catch (e) { console.warn('GPU pose failed, using CPU', e); } }
  if (!pl) pl = await make('CPU');
  onStatus('ready');
  let lastTs = 0;
  return {
    // Returns each person's landmarks in camera-picture pixels: [{x, y, v}] x 33.
    find(video, now) {
      const ts = Math.max(now, lastTs + 1);
      lastTs = ts;
      const r = pl.detectForVideo(video, ts);
      const w = video.videoWidth, h = video.videoHeight;
      return (r.landmarks || []).map((pts) => pts.map((q) => ({ x: q.x * w, y: q.y * h, v: q.visibility ?? 1 })));
    },
  };
}
