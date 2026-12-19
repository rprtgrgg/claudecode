// Barkada Blast - the phone side: camera, motion sensors, 3D drawing, buttons, sound.
import * as THREE from 'three';
import { CFG, enemyPos, makeCode, cleanCode } from './core.js?v=9';
import { Session } from './session.js?v=9';
import { loopback, relay } from './net.js?v=9';
import { estimateShift, YawJudge } from './flow.js?v=9';

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => { $(id).hidden = !on; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const VERSION = 9;
document.getElementById('ver').textContent = `Version ${VERSION}`;
const pid = Math.random().toString(36).slice(2, 10);
let session = null, transport = null, mode = 'solo', roomCode = '';
let running = false, paused = false, pausedAt = 0, pausedTotal = 0;
const clock = () => Date.now() - pausedTotal - (paused && mode === 'solo' ? Date.now() - pausedAt : 0);

// Errors show on screen when the address ends with #debug (handy when testing on a phone).
const debug = location.hash === '#debug';
const seenErr = new Set();
function report(e) {
  const msg = String(e && (e.stack || e.message) || e).split('\n').slice(0, 3).join(' | ');
  if (seenErr.has(msg)) return;
  seenErr.add(msg);
  console.error(e);
  if (!debug) return;
  let box = document.getElementById('dbg');
  if (!box) { box = document.createElement('pre'); box.id = 'dbg'; box.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99;max-height:40vh;overflow:auto;margin:0;padding:6px;font:11px monospace;background:rgba(0,0,0,.8);color:#ff8;white-space:pre-wrap'; document.body.appendChild(box); }
  box.textContent += msg + '\n';
}
window.addEventListener('error', (e) => report(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => report(e.reason));

// ---------- Home screen ----------
try { $('name').value = localStorage.getItem('bb_name') || ''; } catch {}
const playerName = () => {
  const n = $('name').value.trim().slice(0, 16) || 'Test Player 1';
  try { localStorage.setItem('bb_name', n); } catch {}
  return n;
};
$('code').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); });
$('solo').onclick = () => begin('solo');
$('host').onclick = () => begin('host');
$('join').onclick = () => {
  const c = cleanCode($('code').value);
  if (c.length !== 4) return homeError('Type the 4-letter code from your friend’s screen.');
  begin('join', c);
};
function homeError(t) { $('homeErr').textContent = t; show('homeErr', !!t); }

async function begin(m, code) {
  homeError('');
  mode = m;
  ['solo', 'host', 'join'].forEach((id) => ($(id).disabled = true));
  const name = playerName();
  unlockAudio();
  await askMotionPermission();
  goFullscreen();
  startSensors();
  startCamera();
  findPlaceName();
  try {
    if (m === 'solo') transport = loopback();
    else {
      roomCode = m === 'host' ? makeCode() : code;
      $('roomCode').textContent = roomCode;
      show('home', false); show('lobby');
      transport = await relay(roomCode, pid, netStatus);
    }
  } catch (e) {
    report(e);
    show('lobby', false); show('home');
    ['solo', 'host', 'join'].forEach((id) => ($(id).disabled = false));
    return homeError('Could not reach the game server. Check your internet and try again.');
  }
  session = new Session({ pid, name, host: m !== 'join', solo: m === 'solo', transport, clock });
  startLoop();
  if (m === 'solo') { show('home', false); session.startMatch(); enterGame(); }
  else renderLobby();
}

function netStatus(s) {
  $('netStatus').textContent = s === 'online' ? (mode === 'host' ? 'Share this code with friends next to you.' : 'Connected. Joining the room…')
    : s === 'connecting' ? 'Connecting…' : 'Connection lost. Trying again…';
}

function renderLobby() {
  if (!session || session.state !== 'lobby') return;
  const team = session.team();
  $('lobbyList').innerHTML = team.map((p) => `<li class="${p.pid === pid ? 'me' : ''}"><span>${esc(p.name)}</span><span>${p.pid === pid ? 'you' : 'ready'}</span></li>`).join('');
  show('startMatch', mode === 'host');
  show('waitHost', mode === 'join');
  if (mode === 'join' && !session.synced) $('waitHost').textContent = 'Looking for the host… check the code.';
  else $('waitHost').textContent = 'Waiting for the host to start…';
  $('startMatch').textContent = team.length > 1 ? `Start match (${team.length} players)` : 'Start match (just you so far)';
}
$('startMatch').onclick = () => session && session.startMatch();
$('leave').onclick = () => location.reload();

function enterGame() {
  show('lobby', false); show('home', false); show('hud');
  checkRotate();
}

// ---------- Camera, motion, location ----------
const video = $('cam');
async function startCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream;
    await video.play();
    show('nocam', false);
  } catch {
    show('nocam');
  }
}

async function askMotionPermission() {
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') {
    try { await D.requestPermission(); } catch {}
  }
}

// Motion: the phone's orientation sensor is tried first (it reports a ready-made rotation and copes with
// sideways screens by itself). Older browsers fall back to the deviceorientation events.
let ori = null, gotAbsolute = false, sensorMode = false, yawOffset = 0;
let sensorQ = null, motionSource = 'none', sensorObj = null;
function startSensors() {
  window.addEventListener('deviceorientationabsolute', (e) => {
    if (e.alpha == null || sensorQ) return;
    gotAbsolute = true;
    ori = { a: e.alpha, b: e.beta, g: e.gamma };
    sensorMode = true; motionSource = 'compass events';
  }, true);
  window.addEventListener('deviceorientation', (e) => {
    if (gotAbsolute || sensorQ || e.alpha == null) return;
    const a = typeof e.webkitCompassHeading === 'number' ? 360 - e.webkitCompassHeading : e.alpha;
    ori = { a, b: e.beta, g: e.gamma };
    sensorMode = true; motionSource = 'motion events';
  }, true);
  const tries = [['AbsoluteOrientationSensor', 'compass sensor'], ['RelativeOrientationSensor', 'gyro sensor']].filter(([n]) => typeof window[n] === 'function');
  const next = () => {
    const t = tries.shift();
    if (!t) return;
    let got = false, s;
    try { s = new window[t[0]]({ frequency: 60, referenceFrame: 'screen' }); }
    catch (e) { report(e); return next(); }
    s.addEventListener('reading', () => {
      if (!s.quaternion) return;
      got = true; sensorQ = s.quaternion; sensorMode = true; motionSource = t[1];
    });
    s.addEventListener('error', (e) => { report(e.error || e); if (sensorObj === s) sensorObj = null; try { s.stop(); } catch {} if (!got) next(); });
    sensorObj = s;
    try { s.start(); } catch (e) { report(e); return next(); }
    setTimeout(() => { if (!got && sensorObj === s) { try { s.stop(); } catch {} sensorObj = null; next(); } }, 1500);
  };
  next();
  setTimeout(() => { if (!sensorMode) dragHint = true; }, 2500);
}

function goFullscreen() {
  const el = document.documentElement;
  const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
  if (p && p.then) p.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
}

function findPlaceName() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const { latitude: la, longitude: lo } = pos.coords;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${la.toFixed(5)}&lon=${lo.toFixed(5)}`);
      const j = await r.json();
      const a = j.address || {};
      const n = j.name || a.amenity || a.shop || a.building || a.leisure || a.road || a.suburb || a.village || a.town || a.city;
      if (n) $('mapName').textContent = `Map: ${n}`;
    } catch {}
  }, () => {}, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
}

// Drag to look, for phones without motion sensors and for computers.
let dragHint = false, look = { yaw: 0, pitch: 0 }, drag = null;
$('gl').addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; });
window.addEventListener('pointermove', (e) => {
  if (!drag || sensorMode || flowWorks) return;
  look.yaw -= (e.clientX - drag.x) * 0.005;
  look.pitch = Math.max(-1.3, Math.min(1.3, look.pitch - (e.clientY - drag.y) * 0.005));
  drag = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointerup', () => { drag = null; });

// ---------- 3D scene ----------
const canvas = $('gl');
// 3D drawing. If this browser can't do 3D (WebGL), fall back to a simple flat drawing so the game still plays.
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); }
catch (e) { renderer = flatRenderer(canvas); }
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 200);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xdff6ff, 0x2a1a3a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(3, 6, 2);
scene.add(sun);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  baseFov = w > h ? 52 : 70;
  camera.updateProjectionMatrix();
  checkRotate();
}
let baseFov = 52;
window.addEventListener('resize', resize);
resize();

function checkRotate() {
  show('rotate', !$('hud').hidden && window.innerHeight > window.innerWidth * 1.1);
}

// Device orientation to camera rotation (same maths as the classic three.js DeviceOrientationControls).
const zee = new THREE.Vector3(0, 0, 1), euler = new THREE.Euler(), q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
const yawQ = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
const sq = new THREE.Quaternion(), target = new THREE.Quaternion(), fwd = new THREE.Vector3();
let aimStarted = false;
// Moving the phone is the aim. A light smoothing takes out sensor jitter without adding lag.
function smoothTo(q) {
  if (!aimStarted) { camera.quaternion.copy(q); aimStarted = true; return; }
  const gap = camera.quaternion.angleTo(q);
  camera.quaternion.slerp(q, gap > 0.35 ? 1 : 0.55);
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const headingOf = (q) => { fwd.set(0, 0, -1).applyQuaternion(q); return Math.atan2(fwd.x, -fwd.z); }; // clockwise from north

// Camera-picture turning (for phones whose sensor can't tell left/right turns).
const judge = new YawJudge();
let camHeading = 0, sensorHeading = null, sensorSinceFlow = 0, flowWorks = false;
const flowCv = document.createElement('canvas');
const flowCtx = flowCv.getContext('2d', { willReadFrequently: true });
let flowPrev = null, flowAt = 0, flowW = 80, flowH = 45;
function readFlow(now) {
  if (!flowCtx || video.readyState < 2 || !video.videoWidth || now - flowAt < 30) return null;
  flowAt = now;
  const vw = video.videoWidth, vh = video.videoHeight;
  const w = 80, h = Math.max(20, Math.round(80 * vh / vw));
  if (w !== flowW || h !== flowH || flowCv.width !== w) { flowW = w; flowH = h; flowCv.width = w; flowCv.height = h; flowPrev = null; }
  flowCtx.drawImage(video, 0, 0, w, h);
  const d = flowCtx.getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
  const prev = flowPrev;
  flowPrev = g;
  if (!prev) return null;
  const sh = estimateShift(prev, g, w, h);
  if (!sh) return { heading: 0, pitch: 0 };
  flowWorks = true;
  const radPerPx = THREE.MathUtils.degToRad(vw >= vh ? 64 : 48) / w; // typical phone back-camera view
  return { heading: -sh.dx * radPerPx, pitch: sh.dy * radPerPx };
}

function sensorTarget() {
  if (sensorQ) {
    target.copy(sq.fromArray(sensorQ)).premultiply(q1);
  } else if (sensorMode && ori) {
    const R = THREE.MathUtils.DEG2RAD;
    const so = (screen.orientation?.angle ?? window.orientation ?? 0) * R;
    euler.set(ori.b * R, ori.a * R, -ori.g * R, 'YXZ');
    target.setFromEuler(euler);
    target.multiply(q1);
    target.multiply(q0.setFromAxisAngle(zee, -so));
  } else return null;
  return target;
}

function updateCamera(now) {
  const flow = readFlow(now);
  const t = sensorTarget();
  if (t) {
    const h = headingOf(t);
    if (sensorHeading !== null) sensorSinceFlow += wrap(h - sensorHeading);
    else camHeading = h; // start the camera count from where the sensor says we face
    sensorHeading = h;
    if (flow) {
      const before = judge.source;
      judge.add(sensorSinceFlow, flow.heading);
      sensorSinceFlow = 0;
      if (before === 'sensor' && judge.source === 'camera') motionSource += ' + camera turning';
      camHeading = wrap(camHeading + flow.heading);
    }
    if (judge.source === 'camera') {
      // keep the sensor's up/down tilt, take left/right turning from the camera picture
      t.premultiply(yawQ.setFromAxisAngle(up, h));
      t.premultiply(yawQ.setFromAxisAngle(up, -camHeading));
    }
    t.premultiply(yawQ.setFromAxisAngle(up, yawOffset));
    smoothTo(t);
  } else {
    if (flow) {
      look.yaw -= flow.heading;
      look.pitch = Math.max(-1.3, Math.min(1.3, look.pitch + flow.pitch));
      if (flowWorks) motionSource = 'camera picture';
    }
    euler.set(look.pitch, look.yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
  }
}

// Blaster model held in front of the camera.
const blaster = new THREE.Group();
{
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a3140, metalness: 0.6, roughness: 0.35 });
  const light = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.3, roughness: 0.4 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x2ff3e0, emissive: 0x2ff3e0, emissiveIntensity: 1.6 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); blaster.add(m); return m; };
  add(new THREE.BoxGeometry(0.09, 0.11, 0.34), light, 0, 0, 0);
  add(new THREE.BoxGeometry(0.1, 0.05, 0.2), dark, 0, 0.075, -0.02);
  add(new THREE.CylinderGeometry(0.022, 0.026, 0.22, 12).rotateX(Math.PI / 2), dark, 0, 0.01, -0.27);
  add(new THREE.BoxGeometry(0.012, 0.02, 0.3), glow, 0.047, 0.01, -0.01);
  add(new THREE.BoxGeometry(0.012, 0.02, 0.3), glow, -0.047, 0.01, -0.01);
  add(new THREE.BoxGeometry(0.06, 0.14, 0.07).rotateX(-0.35), dark, 0, -0.1, 0.09);
  add(new THREE.TorusGeometry(0.03, 0.008, 8, 16), glow, 0, 0.01, -0.38);
}
const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0xbffcff, transparent: true, opacity: 0.95 }));
muzzle.position.set(0, 0.01, -0.42);
muzzle.visible = false;
blaster.add(muzzle);
const blasterRest = new THREE.Vector3(0.2, -0.19, -0.42);
blaster.position.copy(blasterRest);
blaster.rotation.set(0.04, 0.12, 0);
camera.add(blaster);
let recoil = 0;

// Enemy models
const mats = {
  drone: new THREE.MeshStandardMaterial({ color: 0xff3d7f, emissive: 0x6a0028, flatShading: true, metalness: 0.3, roughness: 0.4 }),
  tank: new THREE.MeshStandardMaterial({ color: 0xff8a3d, emissive: 0x5a2000, flatShading: true, metalness: 0.4, roughness: 0.4 }),
  boss: new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x6a4a00, flatShading: true, metalness: 0.6, roughness: 0.3 }),
  ring: new THREE.MeshStandardMaterial({ color: 0x2ff3e0, emissive: 0x2ff3e0, emissiveIntensity: 1.2 }),
  eye: new THREE.MeshBasicMaterial({ color: 0xffffff }),
};
function buildEnemy(type) {
  const g = new THREE.Group();
  const s = CFG.types[type].r;
  const body = new THREE.Mesh(type === 'tank' ? new THREE.OctahedronGeometry(s, 0) : type === 'boss' ? new THREE.DodecahedronGeometry(s, 0) : new THREE.IcosahedronGeometry(s, 0), mats[type].clone());
  g.add(body);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(s * 1.45, s * 0.08, 8, 28), mats.ring);
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  if (type !== 'drone') { const r2 = ring.clone(); r2.rotation.set(0, 0, 0); g.add(r2); }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(s * 0.28, 12, 12), mats.eye);
  eye.position.z = s * 0.85;
  g.add(eye);
  g.userData = { body, ring, flash: 0 };
  return g;
}
const meshes = new Map();

// Short-lived effects: tracers, sparks, blasts
const effects = [];
const spark = (pos, color, n = 26, speed = 3, life = 650, size = 0.09) => {
  const geo = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3), v = [];
  for (let i = 0; i < n; i++) {
    p.set([pos.x, pos.y, pos.z], i * 3);
    v.push(new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.4 + Math.random())));
  }
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const mat = new THREE.PointsMaterial({ color, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  effects.push({ obj: pts, t0: performance.now(), life, step(k, dt) {
    const a = geo.attributes.position.array;
    for (let i = 0; i < n; i++) { a[i * 3] += v[i].x * dt; a[i * 3 + 1] += v[i].y * dt; a[i * 3 + 2] += v[i].z * dt; v[i].y -= 2.5 * dt; }
    geo.attributes.position.needsUpdate = true;
    mat.opacity = 1 - k;
  } });
};
const ball = (pos, color, r, life) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.position.copy(pos);
  scene.add(m);
  effects.push({ obj: m, t0: performance.now(), life, step(k) { m.scale.setScalar(r * (0.3 + k)); m.material.opacity = 0.9 * (1 - k); } });
};
const tracer = (from, to) => {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x9ffcff, transparent: true, blending: THREE.AdditiveBlending }));
  scene.add(line);
  effects.push({ obj: line, t0: performance.now(), life: 90, step(k) { line.material.opacity = 1 - k; } });
};
function stepEffects(now, dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const f = effects[i];
    const k = (now - f.t0) / f.life;
    if (k >= 1) { scene.remove(f.obj); f.obj.geometry?.dispose(); f.obj.material?.dispose(); effects.splice(i, 1); }
    else f.step(k, dt);
  }
}

// ---------- Sound (made in code, no files) ----------
let ac = null;
function unlockAudio() {
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {}
}
function tone(freq, to, dur, type = 'square', vol = 0.12) {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}
function noise(dur, vol = 0.3, cutoff = 900) {
  if (!ac) return;
  const t = ac.currentTime, len = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = vol;
  s.connect(f).connect(g).connect(ac.destination); s.start(t);
}
const sfx = {
  shot: () => { tone(1400, 260, 0.09, 'square', 0.07); noise(0.05, 0.12, 4000); },
  hit: () => tone(900, 1200, 0.05, 'sine', 0.1),
  boom: () => { noise(0.5, 0.45, 700); tone(160, 40, 0.4, 'sine', 0.25); },
  hurt: () => { tone(120, 50, 0.25, 'sawtooth', 0.18); },
  wave: () => { tone(520, 520, 0.12, 'triangle', 0.12); setTimeout(() => tone(780, 780, 0.18, 'triangle', 0.12), 130); },
  reload: () => { tone(300, 600, 0.12, 'triangle', 0.08); setTimeout(() => tone(600, 300, 0.1, 'triangle', 0.08), 900); },
  empty: () => tone(200, 180, 0.05, 'square', 0.05),
};
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };

// ---------- Buttons ----------
let firing = false, aiming = false;
const hold = (el, on, off) => {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); el.classList.add('on'); on(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => { el.classList.remove('on'); off(); });
};
hold($('fire'), () => { firing = true; unlockAudio(); }, () => { firing = false; });
hold($('aim'), () => { aiming = true; }, () => { aiming = false; });
$('reload').onclick = () => { if (session?.reload()) sfx.reload(); };
$('nade').onclick = () => throwGrenade();
$('pause').onclick = () => setPaused(true);
$('resume').onclick = () => setPaused(false);
$('recenter').onclick = () => { recenter(); setPaused(false); };
$('quit').onclick = () => location.reload();
$('again').onclick = () => location.reload();
window.addEventListener('keydown', (e) => {
  if (!session || $('hud').hidden) return;
  if (e.code === 'Space') firing = true;
  if (e.code === 'KeyR') $('reload').onclick();
  if (e.code === 'KeyG') throwGrenade();
  if (e.code === 'KeyA' || e.code === 'ShiftLeft') aiming = true;
  if (e.code === 'Escape') setPaused(!paused);
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') firing = false;
  if (e.code === 'KeyA' || e.code === 'ShiftLeft') aiming = false;
});
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'solo' && running) setPaused(true); });

function setPaused(on) {
  if (on === paused) return;
  if (mode === 'solo') {
    if (on) pausedAt = Date.now();
    else pausedTotal += Date.now() - pausedAt;
  }
  paused = on;
  firing = false;
  $('pauseNote').textContent = (mode === 'solo' ? 'The game is frozen until you resume.' : 'Enemies keep coming in squad games.') + ` Motion: ${sensorMode || flowWorks ? motionSource : 'not found'}. Version ${VERSION}.`;
  show('pauseMenu', on);
}

function recenter() {
  // Turn the view so the direction you face now counts as straight ahead (solo only; squads keep the compass).
  if (!sensorMode || mode !== 'solo') { look.yaw = 0; look.pitch = 0; return; }
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  yawOffset += Math.atan2(f.x, -f.z);
}

function aimDir() { return new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize(); }
const tmp = new THREE.Vector3();

function tryFire() {
  const dir = aimDir();
  const r = session.fire(dir, aiming ? 0.12 : 0.3);
  if (r.empty) { sfx.empty(); sfx.reload(); return; }
  if (!r.shot) return;
  sfx.shot();
  buzz(8);
  recoil = 1;
  muzzle.visible = true;
  setTimeout(() => (muzzle.visible = false), 45);
  const from = muzzle.getWorldPosition(tmp).clone();
  const to = r.point ? new THREE.Vector3(r.point.x, r.point.y, r.point.z) : from.clone().add(dir.multiplyScalar(40));
  tracer(from, to);
  if (r.hit) { sfx.hit(); spark(to, 0x9ffcff, 10, 2, 300, 0.06); hitMark(false); }
}

function throwGrenade() {
  if (!session) return;
  const r = session.grenade(aimDir());
  if (!r) return;
  const c = new THREE.Vector3(r.center.x, r.center.y, r.center.z);
  setTimeout(() => { ball(c, 0xffd23f, CFG.grenadeRadius, 500); spark(c, 0xffb13d, 60, 6, 900, 0.14); sfx.boom(); buzz(60); }, 250);
}

function hitMark(kill) {
  const h = $('hitmark');
  h.classList.toggle('kill', kill);
  h.classList.add('show');
  clearTimeout(hitMark.t);
  hitMark.t = setTimeout(() => h.classList.remove('show'), 120);
}

// ---------- Banners and HUD ----------
let bannerUntil = 0;
function banner(text, sub = '', ms = 1800) {
  $('banner').innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  bannerUntil = ms ? performance.now() + ms : Infinity;
}
const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

function handleEvents(evs) {
  for (const e of evs) {
    switch (e.type) {
      case 'countdown': enterGame(); break;
      case 'joined': renderLobby(); break;
      case 'player': if (session.state === 'lobby') renderLobby(); else if (e.pid !== pid) banner(`${session.players.get(e.pid)?.name || 'A friend'} joined`, '', 1500); break;
      case 'wave': {
        if ($('hud').hidden) enterGame();
        const wait = session.waveStart - session.now();
        if (session.n === CFG.waves && wait <= 600) banner('Final wave', 'A boss is coming', 2500);
        else if (wait <= 600) banner(`Wave ${session.n}`, 'Look all around you', 1800);
        sfx.wave();
        break;
      }
      case 'kill': {
        const m = meshes.get(e.id);
        if (m) { const big = m.userData.type === 'boss'; spark(m.position, big ? 0xffd23f : 0xff3d7f, big ? 90 : 30, big ? 6 : 3.5, 800); ball(m.position, 0xffffff, big ? 2 : 0.6, 300); sfx.boom(); }
        if (e.mine) hitMark(true);
        break;
      }
      case 'hit': { const m = meshes.get(e.id); if (m) m.userData.flash = 1; break; }
      case 'reached': { const m = meshes.get(e.id); if (m) spark(m.position, 0xff3d7f, 20, 2, 400); break; }
      case 'hurt': {
        sfx.hurt(); buzz(150);
        const v = $('vignette'); v.classList.add('on'); setTimeout(() => v.classList.remove('on'), 140);
        break;
      }
      case 'down': banner('You are down', mode === 'solo' ? '' : 'Your squad can bring you back next wave', 0); break;
      case 'revived': banner('Back in the fight', 'Revived with 50 health', 1800); break;
      case 'end': finish(e.result); break;
    }
  }
}

let lastHud = '';
function updateHud() {
  const s = session, me = s.me, t = s.now();
  const left = s.waveStart - t;
  if (s.state === 'countdown') banner(String(Math.max(1, Math.ceil((s.startAt - t) / 1000))), 'Get ready', 300);
  else if (s.state === 'play' && left > 0 && s.n > 1) banner(`Wave ${s.n}`, `Starts in ${Math.ceil(left / 1000)}`, 300);
  if (!(me.down && s.state === 'play') && bannerUntil === Infinity) bannerUntil = 0;
  if (performance.now() > bannerUntil) $('banner').innerHTML = '';
  const boss = s.enemies.find((e) => e.type === 'boss' && !e.dead && !e.reached && t >= e.t0);
  const key = [me.hp, me.down, s.ammo, s.reloading(), s.grenades, me.score, s.n, Math.floor((t - s.startAt) / 1000), boss?.hp, s.team().map((p) => p.name + p.score + p.down).join()].join('|');
  if (key === lastHud) return;
  lastHud = key;
  $('hpBar').style.width = `${me.hp}%`;
  $('hpBar').classList.toggle('low', me.hp <= 30);
  $('hpNum').textContent = me.down ? 'DOWN' : me.hp;
  $('vignette').classList.toggle('down', me.down);
  $('ammo').textContent = s.reloading() ? '…' : s.ammo;
  $('ammo').parentElement.classList.toggle('low', s.ammo <= 5);
  $('nadeNum').textContent = s.grenades;
  $('nade').disabled = s.grenades <= 0;
  $('score').textContent = me.score.toLocaleString();
  $('waveInfo').textContent = boss ? `Boss ${'█'.repeat(Math.ceil(boss.hp / 3))}` : `Wave ${Math.max(1, s.n)}/${CFG.waves}`;
  $('clock').textContent = s.startAt ? fmt(t - s.startAt) : '00:00';
  const team = s.team();
  $('squad').innerHTML = mode === 'solo' ? '' : team.sort((a, b) => b.score - a.score).map((p) => `<li class="${p.pid === pid ? 'me' : ''} ${p.down ? 'down' : ''}"><span>${esc(p.name)}</span><span>${p.score}</span></li>`).join('');
}

// Red arrows at the screen edge point to enemies you can't see.
const arrowPool = [];
function updateArrows() {
  const t = session.now(), list = [];
  for (const e of session.aliveEnemies()) {
    const m = meshes.get(e.id);
    if (!m) continue;
    const v = m.position.clone().applyMatrix4(camera.matrixWorldInverse);
    const p = m.position.clone().project(camera);
    const onScreen = v.z < 0 && Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.9;
    if (!onScreen) list.push({ v, d: m.position.length(), boss: e.type === 'boss' });
  }
  list.sort((a, b) => a.d - b.d);
  const W = window.innerWidth, H = window.innerHeight;
  for (let i = 0; i < 8; i++) {
    let el = arrowPool[i];
    if (!el) { el = document.createElement('div'); el.className = 'arrow'; $('arrows').appendChild(el); arrowPool[i] = el; }
    const a = list[i];
    if (!a) { el.style.display = 'none'; continue; }
    let ang = Math.atan2(a.v.x, a.v.y);
    if (a.v.z > 0 && Math.abs(a.v.x) < 0.3 && Math.abs(a.v.y) < 0.3) ang = Math.PI; // right behind you
    const rx = W / 2 - 40, ry = H / 2 - 40;
    el.style.display = 'block';
    el.style.left = `${W / 2 + Math.sin(ang) * rx}px`;
    el.style.top = `${H / 2 - Math.cos(ang) * ry}px`;
    el.style.transform = `rotate(${ang}rad) scale(${Math.max(0.7, 1.6 - a.d / 12)})`;
    el.classList.toggle('boss', a.boss);
  }
}

function syncEnemies(now) {
  const t = session.now();
  const live = new Set();
  for (const e of session.enemies) {
    if (e.dead || e.reached || t < e.t0) continue;
    live.add(e.id);
    let m = meshes.get(e.id);
    if (!m) {
      m = buildEnemy(e.type);
      m.userData.type = e.type;
      scene.add(m);
      meshes.set(e.id, m);
      spark(new THREE.Vector3().copy(enemyPos(e, t)), 0x2ff3e0, 16, 1.5, 500, 0.07);
    }
    const p = enemyPos(e, t);
    m.position.set(p.x, p.y, p.z);
    m.lookAt(0, 0, 0);
    m.userData.ring.rotation.z = now / 300;
    m.userData.body.rotation.z = now / 900;
    const f = m.userData.flash;
    m.userData.body.material.emissiveIntensity = 1 + f * 4;
    m.userData.flash = Math.max(0, f - 0.12);
  }
  for (const [id, m] of meshes) {
    if (!live.has(id)) { scene.remove(m); m.userData.body.material.dispose(); meshes.delete(id); }
  }
}

function finish(result) {
  firing = false;
  show('hud', false); show('rotate', false);
  const team = session.team().sort((a, b) => b.score - a.score);
  $('endTitle').textContent = result === 'won' ? 'Victory!' : 'Squad down';
  $('endSub').textContent = result === 'won'
    ? `${mode === 'solo' ? 'You' : 'Your squad'} cleared all ${CFG.waves} waves in ${fmt(session.now() - session.startAt)}.`
    : `You made it to wave ${session.n} of ${CFG.waves}.`;
  $('endList').innerHTML = team.map((p) => `<li class="${p.pid === pid ? 'me' : ''}"><span>${esc(p.name)}</span><span>${p.score.toLocaleString()} pts · ${p.kills || 0} hits</span></li>`).join('');
  show('end');
}

// ---------- Main loop ----------
let last = performance.now();
function startLoop() {
  if (running) return;
  running = true;
  requestAnimationFrame(frame);
}
let lastFrameAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  lastFrameAt = performance.now();
  try { step(now); } catch (e) { report(e); }
}
// Some browsers pause animation frames (for example when the screen is not being painted).
// Keep the game ticking anyway so timers and waves stay right.
setInterval(() => {
  const now = performance.now();
  if (running && now - lastFrameAt > 400) { try { step(now); } catch (e) { report(e); } }
}, 100);
function step(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (session && !(paused && mode === 'solo')) {
    handleEvents(session.update());
    if (!$('hud').hidden) {
      updateCamera(now);
      camera.fov += ((aiming ? baseFov * 0.6 : baseFov) - camera.fov) * 0.25;
      camera.updateProjectionMatrix();
      $('cross').classList.toggle('aim', aiming);
      if (firing && !paused) tryFire();
      syncEnemies(now);
      recoil = Math.max(0, recoil - dt * 9);
      blaster.position.set(blasterRest.x, blasterRest.y + (aiming ? 0.04 : 0) + Math.sin(now / 400) * 0.004, blasterRest.z + recoil * 0.05);
      if (aiming) blaster.position.x = blasterRest.x * 0.35;
      camera.updateMatrixWorld();
      updateArrows();
      updateHud();
      $('motion').textContent = (sensorMode || flowWorks) ? (session.state === 'countdown' ? 'Turn your phone to look around' : '') : (dragHint ? 'Point the camera at the room and turn your phone to look around' : '');
    }
  }
  stepEffects(now, dt);
  renderer.render(scene, camera);
}
renderer.render(scene, camera);
// Lobby list refresh
setInterval(() => { if (session?.state === 'lobby') renderLobby(); }, 700);

function flatRenderer(cv) {
  const ctx = cv.getContext('2d');
  let W = 1, H = 1, ratio = 1;
  const v = new THREE.Vector3(), v2 = new THREE.Vector3();
  const css = (c) => `#${c.getHexString()}`;
  const toScreen = (p, cam) => { v.copy(p).project(cam); return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, front: v.z < 1 }; };
  return {
    flat: true,
    setClearColor() {}, setPixelRatio(r) { ratio = r; },
    setSize(w, h) { W = w; H = h; cv.width = w * ratio; cv.height = h * ratio; ctx.setTransform(ratio, 0, 0, ratio, 0, 0); },
    render(sc, cam) {
      ctx.clearRect(0, 0, W, H);
      const camInv = cam.matrixWorldInverse;
      const list = [];
      sc.traverse((o) => {
        if (o.userData && o.userData.body) {
          v2.copy(o.position).applyMatrix4(camInv);
          if (v2.z < -0.1) list.push({ o, d: -v2.z });
        } else if (o.isPoints && o.visible) {
          const a = o.geometry.attributes.position.array;
          ctx.globalAlpha = o.material.opacity; ctx.fillStyle = css(o.material.color);
          for (let i = 0; i < a.length; i += 3) { v2.set(a[i], a[i + 1], a[i + 2]); const q = toScreen(v2, cam); if (q.front) ctx.fillRect(q.x - 2, q.y - 2, 4, 4); }
          ctx.globalAlpha = 1;
        } else if (o.isLine) {
          const a = o.geometry.attributes.position.array;
          const p1 = toScreen(v2.set(a[0], a[1], a[2]), cam), p2 = toScreen(v2.set(a[3], a[4], a[5]), cam);
          ctx.globalAlpha = o.material.opacity; ctx.strokeStyle = '#9ffcff'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(W * 0.62, H * 0.82); ctx.lineTo(p2.x, p2.y); ctx.stroke(); ctx.globalAlpha = 1;
        }
      });
      list.sort((a, b) => b.d - a.d);
      const f = H / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      for (const { o, d } of list) {
        const q = toScreen(o.position, cam), r = (CFG.types[o.userData.type]?.r || 0.5) * f / d;
        ctx.fillStyle = css(o.userData.body.material.color);
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#2ff3e0'; ctx.lineWidth = Math.max(2, r * 0.15);
        ctx.beginPath(); ctx.ellipse(q.x, q.y, r * 1.5, r * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q.x, q.y, r * 0.3, 0, Math.PI * 2); ctx.fill();
      }
      // simple blaster shape
      ctx.fillStyle = '#dfe6ee'; ctx.fillRect(W * 0.6, H * 0.72, W * 0.1, H * 0.3);
      ctx.fillStyle = '#2ff3e0'; ctx.fillRect(W * 0.61, H * 0.74, W * 0.01, H * 0.26);
    },
  };
}
