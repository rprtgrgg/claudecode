// Turning test: hold the phone toward a drone, then turn 90 degrees. The drone must stay where it is in the room
// (same world position) and slide off the screen. Run twice: with a full motion sensor, and with a sensor that
// only knows tilt (no left/right turning), where the camera picture has to carry the turn.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
register('./hooks.mjs', import.meta.url);
const MODE = process.argv[2] || 'sensor'; // 'sensor' | 'tilt-only'

const html = readFileSync(new URL('./game/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'https://example.test/' });
const w = dom.window;
let T = 1_700_000_000_000, P = 1000;
Date.now = () => T;
const rafs = [];
const g = globalThis;
Object.assign(g, { location: w.location, window: w, document: w.document, localStorage: w.localStorage, screen: w.screen });
Object.defineProperty(g, 'navigator', { value: w.navigator, configurable: true });
w.requestAnimationFrame = g.requestAnimationFrame = (f) => rafs.push(f);
Object.defineProperty(w, 'innerWidth', { value: 900 }); Object.defineProperty(w, 'innerHeight', { value: 420 });
g.performance = { now: () => P };
const errors = [];
process.on('uncaughtException', (e) => errors.push(e));
process.on('unhandledRejection', (e) => errors.push(e));
const THREE = await import('three');

// The person: which way they really face (clockwise from north, radians).
let realHeading = 0;
// Fake phone sensor (screen frame quaternion, as Chrome gives it).
let pushReading = null;
w.AbsoluteOrientationSensor = class { constructor() { this.l = {}; } addEventListener(t, f) { this.l[t] = f; } start() { pushReading = () => {
  const h = MODE === 'tilt-only' ? 0 : realHeading; // a tilt-only sensor never sees the turn
  const right = new THREE.Vector3(Math.cos(h), -Math.sin(h), 0), up = new THREE.Vector3(0, 0, 1), back = new THREE.Vector3(-Math.sin(h), -Math.cos(h), 0);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back));
  this.quaternion = [q.x, q.y, q.z, q.w]; this.l.reading && this.l.reading(); }; } stop() {} };

// Fake camera: a bumpy 360-degree room picture; the camera sees a 64-degree window of it.
const PW = 450, PH = 45; let s0 = 7; const rnd = () => ((s0 = (s0 * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pano = new Float32Array(PW * PH);
for (let k = 0; k < 120; k++) { const cx = rnd() * PW, cy = rnd() * PH, r = 2 + rnd() * 7, v = rnd() * 255; for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const dx = Math.min(Math.abs(x - cx), PW - Math.abs(x - cx)); if (dx * dx + (y - cy) ** 2 < r * r) pano[y * PW + x] = v; } }
const realCreate = w.document.createElement.bind(w.document);
w.document.createElement = (tag, ...a) => {
  if (tag !== 'canvas') return realCreate(tag, ...a);
  const c = { width: 80, height: 45, getContext: () => ({ drawImage() {}, getImageData: (x0, y0, ww, hh) => {
    const out = new Uint8ClampedArray(ww * hh * 4);
    const off = (realHeading / (2 * Math.PI)) * PW;
    for (let y = 0; y < hh; y++) for (let x = 0; x < ww; x++) {
      const px = ((Math.round(off + x - ww / 2) % PW) + PW) % PW; const v = pano[y * PW + px];
      out.set([v, v, v, 255], (y * ww + x) * 4);
    }
    return { data: out };
  } }) };
  return c;
};
const cam = w.document.getElementById('cam');
Object.defineProperty(cam, 'readyState', { value: 4 }); Object.defineProperty(cam, 'videoWidth', { value: 1280 }); Object.defineProperty(cam, 'videoHeight', { value: 720 });

await import('./game/js/main.js');
const $ = (id) => w.document.getElementById(id);
const tick = async (n, each) => { for (let i = 0; i < n; i++) { T += 16; P += 16; if (each) each(); pushReading && pushReading(); for (const f of rafs.splice(0)) { try { f(P); } catch (e) { errors.push(e); } } if (i % 10 === 0) await new Promise((r) => setImmediate(r)); } };

$('solo').click();
await new Promise((r) => setTimeout(r, 50));
await tick(260); // countdown
// look around a little first (right 40 degrees and back), like a player checking the room
{ let i = 0; await tick(60, () => { i++; realHeading = Math.sin(i / 60 * Math.PI) * 0.7; }); realHeading = 0; }
const scene = () => globalThis.__scene;
const cameraOf = () => scene().children.find((c) => c.isCamera);
let drone = null;
await tick(400);
drone = scene().children.filter((c) => c.userData && c.userData.body).sort((a, b) => b.position.length() - a.position.length())[0];
if (!drone) { console.log('FAIL no drone'); process.exit(1); }
// Face the drone (turn smoothly toward it, like a person would)
const goal = Math.atan2(drone.position.x, -drone.position.z);
const turnTo = async (target, frames) => { const from = realHeading; let i = 0; await tick(frames, () => { i++; realHeading = from + (target - from) * Math.min(1, i / (frames * 0.7)); }); };
await turnTo(goal, 40);
const camObj = cameraOf();
const proj = () => { camObj.updateMatrixWorld(); const v = drone.position.clone().project(camObj); const behind = drone.position.clone().applyMatrix4(camObj.matrixWorldInverse).z > 0; return { x: v.x, behind }; };
const posA = drone.position.clone(), pA = proj();
await turnTo(goal + Math.PI / 2, 40); // turn right 90 degrees
const posB = drone.position.clone(), pB = proj();
const moved = posA.distanceTo(posB);
const angA = Math.atan2(posA.x, -posA.z), angB = Math.atan2(posB.x, -posB.z);
const ok1 = Math.abs(pA.x) < 0.35 && !pA.behind;
const ok2 = pB.x < -1 || pB.behind;
const ok3 = Math.abs(Math.atan2(Math.sin(angA - angB), Math.cos(angA - angB))) < 0.4; // the drone's own direction barely changed
const ok4 = drone.parent === scene();
console.log(MODE, '| facing drone, screen x', pA.x.toFixed(2), '| after 90deg turn, screen x', pB.x.toFixed(2), pB.behind ? '(behind)' : '', '| drone moved', moved.toFixed(2), 'm in the room', '| parent is room', ok4);
console.log(ok1 && ok2 && ok3 && ok4 && !errors.length ? 'PASS' : 'FAIL', 'errors', errors.length);
for (const e of errors.slice(0, 3)) console.log('ERR', e && e.stack || e);
process.exit(0);
