// Barkada Blast - the phone side: camera, motion sensors, 3D drawing, buttons, sound.
import * as THREE from 'three';
import { CFG, makeCode, cleanCode } from './core.js?v=16';
import { Session } from './session.js?v=16';
import { loopback, relay } from './net.js?v=16';
import { estimateShift, YawJudge } from './flow.js?v=16';
import { DUEL, DuelSession, PART_NAMES } from './duel.js?v=16';
import { loadDetector, videoToScreen, underCrosshair } from './detect.js?v=16';
import { createGun } from './gun.js?v=16';
import { loadPose, partUnder, partFromBox } from './pose.js?v=16';

const $ = (id) => document.getElementById(id);
const show = (id, on = true) => { $(id).hidden = !on; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const VERSION = 16;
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
const zombiesOn = /[?&]zombies/.test(location.search);
$('modes').hidden = !zombiesOn;
let gameMode = zombiesOn ? 'shrine' : 'duel';
if (zombiesOn) try { gameMode = localStorage.getItem('bb_mode') === 'portal' ? 'portal' : 'shrine'; } catch {}
const showMode = () => { if (!zombiesOn) return; $('modeShrine').classList.toggle('on', gameMode === 'shrine'); $('modePortal').classList.toggle('on', gameMode === 'portal'); };
$('modeShrine').onclick = () => { gameMode = 'shrine'; showMode(); try { localStorage.setItem('bb_mode', gameMode); } catch {} };
$('modePortal').onclick = () => { gameMode = 'portal'; showMode(); try { localStorage.setItem('bb_mode', gameMode); } catch {} };
showMode();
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
  startSteps();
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
  if (zombiesOn) session = new Session({ pid, name, host: m !== 'join', solo: m === 'solo', transport, clock, mode: gameMode });
  else { session = new DuelSession({ pid, name, host: m !== 'join', practice: m === 'solo', transport, clock }); startDetector(); }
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
  show('waitHost', mode === 'join' || (session.kind === 'duel' && team.length < 2));
  if (session.kind === 'duel') {
    $('startMatch').disabled = !session.canStart();
    $('startMatch').textContent = session.canStart() ? 'Start duel' : 'Start duel (waiting for your friend)';
    $('waitHost').textContent = mode === 'join' ? (session.synced ? 'Joined. Waiting for your friend to start…' : 'Looking for the duel… check the code.') : 'Ask your friend to type this code and tap Join duel.';
    return;
  }
  if (mode === 'join' && !session.synced) $('waitHost').textContent = 'Looking for the host… check the code.';
  else $('waitHost').textContent = 'Waiting for the host to start…';
  $('startMatch').textContent = team.length > 1 ? `Start match (${team.length} players)` : 'Start match (just you so far)';
}
$('startMatch').onclick = () => session && session.startMatch();
$('leave').onclick = () => location.reload();

function enterGame() {
  show('lobby', false); show('home', false); show('hud');
  const duel = !!session?.kind;
  show('aim', !duel); show('nade', !duel); show('shrineBox', false);
  blaster.visible = !duel; gun.visible = duel;
  show('rivalBox', duel); show('score', !duel);
  $('goalBar').parentElement.hidden = duel;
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

// Steps, from the phone's motion: a step is a bump in the up-and-down shake, at least a third of a second apart.
let stepAvg = 9.8, stepHigh = false, lastStepAt = 0;
function startSteps() {
  window.addEventListener('devicemotion', (e) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null) return;
    if (session) session.stepsOk = true;
    const mag = Math.hypot(a.x, a.y, a.z);
    stepAvg += (mag - stepAvg) * 0.05;
    const now = performance.now();
    if (!stepHigh && mag > stepAvg + 1.6 && now - lastStepAt > 330) { stepHigh = true; lastStepAt = now; if (session) session.addStep(); }
    else if (stepHigh && mag < stepAvg + 0.4) stepHigh = false;
  }, true);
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
const muzzleGlow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0x9ffcff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
muzzleGlow.position.copy(muzzle.position);
muzzleGlow.visible = false;
blaster.add(muzzleGlow);
const blasterRest = new THREE.Vector3(0.2, -0.19, -0.42);
blaster.position.copy(blasterRest);
blaster.rotation.set(0.04, 0.12, 0);
camera.add(blaster);
let recoil = 0;
const gun = createGun(camera, { url: new URL(`models/rifle.glb?v=${VERSION}`, location.href).href, renderer, onLoad: (e) => { if (!e) document.body.dataset.rifle = 'detailed'; } });
gun.visible = false;

// ---------- Zombies, shrine, portal ----------
const skinTones = [0x7fa36b, 0x8fae7a, 0x6e9460, 0x9bb08a];
const shirtTones = [0x5b6b8c, 0x8c5b5b, 0x6b8c5b, 0x7a6a52, 0x4f5f6f, 0x8a7a9a];
const box = (w, h, d, mat, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; };
let zombieCount = 0;
function buildEnemy(type) {
  const T = CFG.types[type];
  const k = zombieCount++;
  const g = new THREE.Group();
  const rig = new THREE.Group(); // origin at the body centre; everything is built 1 unit tall-ish and scaled
  rig.scale.setScalar(T.scale);
  g.add(rig);
  const skinCol = type === 'boss' ? 0x5d7a4a : skinTones[k % skinTones.length];
  const skin = new THREE.MeshStandardMaterial({ color: skinCol, roughness: 0.9, flatShading: true });
  const shirt = new THREE.MeshStandardMaterial({ color: type === 'boss' ? 0x3a2a2a : type === 'brute' ? 0x4a3b2b : shirtTones[k % shirtTones.length], roughness: 1 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2f3442, roughness: 1 });
  const eye = new THREE.MeshBasicMaterial({ color: type === 'boss' ? 0xffd23f : 0xff2a2a });
  const wide = type === 'brute' || type === 'boss' ? 1.3 : 1;
  const torso = box(0.42 * wide, 0.6, 0.24 * wide, shirt, 0, 0.02, 0, rig);
  const head = new THREE.Group(); head.position.set(0, 0.48, 0.03); rig.add(head);
  box(0.27, 0.29, 0.27, skin, 0, 0, 0, head);
  box(0.06, 0.04, 0.02, eye, -0.065, 0.03, 0.14, head);
  box(0.06, 0.04, 0.02, eye, 0.065, 0.03, 0.14, head);
  box(0.12, 0.05, 0.02, new THREE.MeshBasicMaterial({ color: 0x2a0a0a }), 0, -0.07, 0.14, head); // mouth
  if (type === 'boss') { box(0.06, 0.18, 0.06, eye, -0.1, 0.22, 0, head).rotation.z = 0.4; box(0.06, 0.18, 0.06, eye, 0.1, 0.22, 0, head).rotation.z = -0.4; }
  const limb = (x, y, w, h, mat) => { const p = new THREE.Group(); p.position.set(x, y, 0); rig.add(p); box(w, h, w, mat, 0, -h / 2, 0, p); return p; };
  const armL = limb(-0.27 * wide, 0.28, 0.11, 0.6, skin), armR = limb(0.27 * wide, 0.28, 0.11, 0.6, skin);
  const legL = limb(-0.1 * wide, -0.28, 0.15, 0.66, pants), legR = limb(0.1 * wide, -0.28, 0.15, 0.66, pants);
  g.userData = { body: torso, rig, head, armL, armR, legL, legR, mats: [skin, shirt], flash: 0, phase: k * 1.7, type };
  return g;
}

function animateZombie(m, e, p, now) {
  const u = m.userData, T = CFG.types[e.type];
  const walk = (now / 1000) * T.speed * 5.5 + u.phase;
  if (!p.arrived) {
    u.legL.rotation.x = Math.sin(walk) * 0.55; u.legR.rotation.x = -Math.sin(walk) * 0.55;
    u.armL.rotation.x = -1.35 + Math.sin(walk) * 0.15; u.armR.rotation.x = -1.35 - Math.sin(walk) * 0.15;
    u.rig.rotation.z = Math.sin(walk) * 0.07; u.head.rotation.z = Math.sin(walk * 0.5) * 0.25;
  } else { // clawing at the shrine or at you
    const a = now / 120 + u.phase;
    u.legL.rotation.x = u.legR.rotation.x = 0;
    u.armL.rotation.x = -1.2 + Math.sin(a) * 0.6; u.armR.rotation.x = -1.2 - Math.sin(a) * 0.6;
    u.rig.rotation.x = 0.15;
  }
  const f = u.flash;
  for (const mt of u.mats) mt.emissive.setRGB(f * 0.9, f * 0.1, f * 0.1);
  if (f > 0) u.rig.rotation.x = -0.35 * f; // flinch back when hit
  u.flash = Math.max(0, f - 0.08);
}

const meshes = new Map();

// The shrine you protect: a stone base, a little gate and a glowing crystal.
const shrine = new THREE.Group();
{
  const stone = new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: 0.95, flatShading: true });
  const red = new THREE.MeshStandardMaterial({ color: 0xc8322d, roughness: 0.6 });
  box(0.9, 0.22, 0.9, stone, 0, 0.11, 0, shrine);
  box(0.6, 0.12, 0.6, stone, 0, 0.28, 0, shrine);
  box(0.07, 1.1, 0.07, red, -0.42, 0.55, 0, shrine); box(0.07, 1.1, 0.07, red, 0.42, 0.55, 0, shrine);
  box(1.15, 0.08, 0.12, red, 0, 1.12, 0, shrine); box(0.95, 0.06, 0.08, red, 0, 0.96, 0, shrine);
  const crystalMat = new THREE.MeshStandardMaterial({ color: 0x7ffcff, emissive: 0x2ff3e0, emissiveIntensity: 1.4, flatShading: true, transparent: true, opacity: 0.92 });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0), crystalMat);
  crystal.position.y = 0.62; crystal.scale.y = 1.5;
  shrine.add(crystal);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 0.95, 40), new THREE.MeshBasicMaterial({ color: 0x2ff3e0, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01;
  shrine.add(ring);
  shrine.userData = { crystal, crystalMat, ring, flash: 0 };
  shrine.visible = false;
  scene.add(shrine);
}
let shrinePlaced = false;
function placeShrine() {
  shrinePlaced = true;
  const h = headingOf(camera.quaternion);
  const x = Math.sin(h) * CFG.shrineDist, z = -Math.cos(h) * CFG.shrineDist;
  session.setShrine(x, z);
  shrine.position.set(x, CFG.floorY, z);
  shrine.lookAt(0, CFG.floorY, 0);
  shrine.visible = session.mode === 'shrine';
}
function animateShrine(now) {
  if (!shrine.visible) return;
  const u = shrine.userData;
  u.crystal.rotation.y = now / 700;
  u.crystal.position.y = 0.62 + Math.sin(now / 500) * 0.04;
  const hp = session.shrineHp / CFG.shrineHp;
  u.crystalMat.emissive.setRGB(0.18 + u.flash * 0.8 + (1 - hp) * 0.5, 0.95 * hp * (1 - u.flash), 0.88 * hp * (1 - u.flash));
  u.ring.material.opacity = 0.3 + 0.25 * Math.sin(now / 300) ** 2;
  u.flash = Math.max(0, u.flash - 0.05);
}

// The safety portal that opens when the squad has walked enough steps.
let portal = null;
function openPortal() {
  if (portal) { scene.remove(portal); portal = null; }
  const h = headingOf(camera.quaternion);
  const g = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.09, 12, 48), new THREE.MeshStandardMaterial({ color: 0xb07bff, emissive: 0x8a4dff, emissiveIntensity: 1.6 }));
  const swirl = new THREE.Mesh(new THREE.CircleGeometry(0.95, 40), new THREE.MeshBasicMaterial({ color: 0x6a2dff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(rim, swirl);
  g.position.set(Math.sin(h) * 3.2, CFG.floorY + 1.1, -Math.cos(h) * 3.2);
  g.lookAt(0, CFG.floorY + 1.1, 0);
  g.scale.setScalar(0.01);
  scene.add(g);
  portal = g;
  const t0 = performance.now();
  effects.push({ obj: new THREE.Object3D(), t0, life: 5500, step(k) {
    const s = Math.min(1, k * 6) * (k > 0.85 ? (1 - k) / 0.15 : 1);
    g.scale.setScalar(Math.max(0.01, s));
    swirl.rotation.z = k * 30; swirl.material.opacity = 0.35 + 0.25 * Math.sin(k * 40);
    if (k > 0.98) { scene.remove(g); if (portal === g) portal = null; }
  } });
  spark(g.position, 0xb07bff, 80, 4, 1200, 0.12);
}

// Short-lived effects: shots, sparks, blasts, falling zombies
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
// A bright beam you can always see, hit or miss.
const beamGeo = new THREE.CylinderGeometry(0.012, 0.025, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
const tracer = (from, to) => {
  const len = from.distanceTo(to);
  const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xbffcff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.copy(from); m.lookAt(to); m.scale.set(1, 1, len);
  m.isTracer = true; m.userData.to = to.clone();
  scene.add(m);
  effects.push({ obj: m, t0: performance.now(), life: 110, step(k) { m.material.opacity = 1 - k; m.scale.x = m.scale.y = 1 + k * 2; } });
};
// A zombie falls over and sinks into the floor.
function topple(m) {
  const dir = Math.random() < 0.5 ? 1 : -1;
  effects.push({ obj: m, t0: performance.now(), life: 1100, keep: false, step(k) {
    m.userData.rig.rotation.x = -Math.min(1, k * 2.2) * 1.45 * dir;
    m.position.y -= k > 0.55 ? 0.02 : 0;
    for (const mt of m.userData.mats) { mt.transparent = true; mt.opacity = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1; }
  } });
}
function stepEffects(now, dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const f = effects[i];
    const k = (now - f.t0) / f.life;
    if (k >= 1) { scene.remove(f.obj); if (f.obj.geometry && f.obj.geometry !== beamGeo) f.obj.geometry.dispose(); f.obj.material?.dispose?.(); effects.splice(i, 1); }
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
  shot: () => { tone(1500, 220, 0.1, 'square', 0.08); noise(0.06, 0.16, 4500); },
  hit: () => { noise(0.07, 0.25, 1800); tone(220, 120, 0.08, 'sine', 0.12); },
  boom: () => { noise(0.5, 0.45, 700); tone(160, 40, 0.4, 'sine', 0.25); },
  die: () => { groan(0.9, 70, 0.16); noise(0.25, 0.15, 500); },
  hurt: () => { tone(120, 50, 0.25, 'sawtooth', 0.18); },
  shrine: () => { tone(880, 300, 0.18, 'triangle', 0.1); },
  wave: () => { tone(520, 520, 0.12, 'triangle', 0.12); setTimeout(() => tone(780, 780, 0.18, 'triangle', 0.12), 130); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f, 0.22, 'triangle', 0.12), i * 120)); },
  portal: () => { tone(200, 1200, 0.9, 'sine', 0.12); setTimeout(() => tone(300, 1500, 0.7, 'triangle', 0.08), 200); },
  reload: () => { tone(300, 600, 0.12, 'triangle', 0.08); setTimeout(() => tone(600, 300, 0.1, 'triangle', 0.08), 900); },
  empty: () => tone(200, 180, 0.05, 'square', 0.05),
};
// A zombie groan: a low rough voice that slides down.
function groan(len = 1.2, base = 95, vol = 0.1) {
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), f = ac.createBiquadFilter(), g = ac.createGain();
  o.type = 'sawtooth';
  const b = base * (0.85 + Math.random() * 0.3);
  o.frequency.setValueAtTime(b * 1.3, t); o.frequency.exponentialRampToValueAtTime(b * 0.8, t + len);
  lfo.frequency.value = 7 + Math.random() * 5; lg.gain.value = b * 0.08;
  lfo.connect(lg).connect(o.frequency);
  f.type = 'bandpass'; f.frequency.value = 420 + Math.random() * 200; f.Q.value = 2.5;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(f).connect(g).connect(ac.destination);
  o.start(t); lfo.start(t); o.stop(t + len); lfo.stop(t + len);
}
let nextGroan = 0;
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };

// ---------- Buttons ----------
let firing = false, aiming = false;
// Buttons you hold. Works with several fingers at once (aim with one, fire with another), and a press is never
// lost: FIRE shoots the moment the finger lands, then keeps shooting while held.
const hold = (el, on, off) => {
  const fingers = new Set();
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    fingers.add(e.pointerId);
    try { el.setPointerCapture(e.pointerId); } catch {}
    el.classList.add('on');
    on();
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (!fingers.size) { el.classList.remove('on'); off(); }
  };
  for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, lift);
  el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); // no long-press menu, zoom or scroll
  el.addEventListener('contextmenu', (e) => e.preventDefault());
};
let fireTapAt = 0;
hold($('fire'), () => { firing = true; unlockAudio(); fireTapAt = pullTrigger() ? 0 : performance.now(); }, () => { firing = false; });
// One trigger pull. Returns true when there's no point retrying (shot fired, reloading, empty or not in a game).
function pullTrigger() {
  if (!session || $('hud').hidden || paused) return true;
  if (session.kind) return duelFire();
  const before = session.ammo;
  tryFire();
  return session.ammo !== before || session.reloading() || !session.canShoot();
}
document.addEventListener('contextmenu', (e) => { if (!$('hud').hidden) e.preventDefault(); });
hold($('aim'), () => { aiming = true; }, () => { aiming = false; });
$('reload').onclick = () => { if (session?.reload() && !session.kind) sfx.reload(); };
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

// Every press fires a visible shot. If no zombie is in the way, the shot hits the floor or flies off.
function tryFire() {
  const dir = aimDir();
  const r = session.fire(dir, aiming ? 0.12 : 0.28);
  if (r.empty) { sfx.empty(); sfx.reload(); return; }
  if (!r.shot) return;
  sfx.shot();
  buzz(10);
  recoil = 1;
  muzzle.visible = true; muzzleGlow.visible = true;
  setTimeout(() => { muzzle.visible = false; muzzleGlow.visible = false; }, 55);
  const from = muzzle.getWorldPosition(tmp).clone();
  let to;
  if (r.point) to = new THREE.Vector3(r.point.x, r.point.y, r.point.z);
  else if (dir.y < -0.06 && CFG.floorY / dir.y < 25) to = dir.clone().multiplyScalar(CFG.floorY / dir.y); // floor
  else to = dir.clone().multiplyScalar(25);
  tracer(from, to);
  if (r.hit) { sfx.hit(); spark(to, 0x8a1010, 14, 2, 400, 0.07); hitMark(false); const m = meshes.get(r.hit.id); if (m) m.userData.flash = 1; }
  else if (to.length() < 24.9) spark(to, 0xd8d0c0, 8, 1.2, 300, 0.05); // dust where it hit the floor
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
// the part I hit and the damage, popping up by the crosshair (e.g. HEADSHOT -250)
let hitTextT = 0;
function hitText(zone, dmg) {
  const el = $('hitText');
  if (!el) return;
  el.textContent = `${PART_NAMES[zone] || 'HIT'} -${dmg}`;
  el.className = `part-${zone || 'body'}`;
  void el.offsetWidth; // restart the pop animation
  el.classList.add('pop');
  clearTimeout(hitTextT);
  hitTextT = setTimeout(() => { el.className = ''; el.textContent = ''; }, 900);
}
function banner(text, sub = '', ms = 1800) {
  $('banner').innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
  bannerUntil = ms ? performance.now() + ms : Infinity;
}
const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const goalText = () => session.mode === 'shrine' ? 'Protect the shrine' : 'Walk to open the portal';

function handleEvents(evs) {
  for (const e of evs) {
    switch (e.type) {
      case 'countdown': enterGame(); placeShrine(); break;
      case 'joined': renderLobby(); break;
      case 'player': if (session.state === 'lobby') renderLobby(); else if (e.pid !== pid) banner(`${session.players.get(e.pid)?.name || 'A friend'} joined`, '', 1500); break;
      case 'cleared':
        for (const [id, m] of meshes) { meshes.delete(id); topple(m); }
        if (e.mode === 'portal') { openPortal(); sfx.portal(); banner('Portal open!', e.n >= CFG.waves ? 'You made it out' : 'Wave cleared, get ready for the next one', 3000); }
        else { sfx.win(); banner('Shrine held!', e.n >= CFG.waves ? 'The shrine is safe' : 'Wave cleared, get ready for the next one', 3000); }
        break;
      case 'wave': {
        if ($('hud').hidden) enterGame();
        if (session.mode === 'shrine' && !shrinePlaced) placeShrine();
        const wait = session.waveStart - session.now();
        if (wait <= 600) {
          if (session.n === CFG.waves) banner('Final wave', 'A giant zombie is coming', 2500);
          else banner(`Wave ${session.n}`, goalText(), 2200);
        }
        sfx.wave();
        break;
      }
      case 'kill': {
        const m = meshes.get(e.id);
        if (m) {
          meshes.delete(e.id);
          const big = m.userData.type === 'boss';
          spark(m.position, 0x7a0f0f, big ? 70 : 22, big ? 4 : 2.5, 700, 0.09);
          topple(m);
          sfx.die();
        }
        if (e.mine) hitMark(true);
        break;
      }
      case 'hit': { const m = meshes.get(e.id); if (m) m.userData.flash = 1; break; }
      case 'arrived': if (Math.random() < 0.6) groan(1.0, 85, 0.12); break;
      case 'shrineHit': shrine.userData.flash = 1; sfx.shrine(); break;
      case 'hurt': {
        sfx.hurt(); buzz(150);
        const v = $('vignette'); v.classList.add('on'); setTimeout(() => v.classList.remove('on'), 140);
        break;
      }
      case 'down': banner('You are down', mode === 'solo' ? '' : 'Your squad can bring you back next wave', 0); break;
      case 'revived': banner('Back in the fight', 'Revived with 50 health', 1800); break;
      case 'end': finish(e.result, e.why); break;
    }
  }
}

let lastHud = '';
function updateHud() {
  const s = session, me = s.me, t = s.now();
  const left = s.waveStart - t;
  if (s.state === 'countdown') banner(String(Math.max(1, Math.ceil((s.startAt - t) / 1000))), goalText(), 300);
  else if (s.state === 'play' && left > 0 && s.n > 1) banner(`Wave ${s.n}`, `Starts in ${Math.ceil(left / 1000)}`, 300);
  if (!(me.down && s.state === 'play') && bannerUntil === Infinity) bannerUntil = 0;
  if (performance.now() > bannerUntil) $('banner').innerHTML = '';
  const g = s.goal();
  const boss = s.enemies.find((e) => e.type === 'boss' && !e.dead && t >= e.t0);
  const key = [me.hp, me.down, s.ammo, s.reloading(), s.grenades, me.score, s.n, g.label, s.shrineHp, boss?.hp, s.team().map((p) => p.name + p.score + p.down).join()].join('|');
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
  $('waveInfo').textContent = boss ? `Giant zombie ${'█'.repeat(Math.ceil(boss.hp / 4))}` : `Wave ${Math.max(1, s.n)}/${CFG.waves}`;
  $('clock').textContent = g.label || (s.mode === 'shrine' ? 'Protect the shrine' : 'Walk to open the portal');
  $('goalBar').style.width = `${Math.round(Math.min(1, Math.max(0, g.p)) * 100)}%`;
  show('shrineBox', s.mode === 'shrine');
  $('shrineBar').style.width = `${Math.round((s.shrineHp / CFG.shrineHp) * 100)}%`;
  $('shrineBar').classList.toggle('low', s.shrineHp <= 30);
  $('squad').innerHTML = mode === 'solo' ? '' : s.team().sort((a, b) => b.score - a.score).map((p) => `<li class="${p.pid === pid ? 'me' : ''} ${p.down ? 'down' : ''}"><span>${esc(p.name)}</span><span>${p.score}</span></li>`).join('');
}

// Arrows at the screen edge point to zombies you can't see (red) and to the shrine (teal).
const arrowPool = [];
const vA = new THREE.Vector3(), vP = new THREE.Vector3();
function updateArrows() {
  const list = [];
  const add = (pos, kind, d) => {
    vA.copy(pos).applyMatrix4(camera.matrixWorldInverse);
    vP.copy(pos).project(camera);
    if (vA.z < 0 && Math.abs(vP.x) < 0.95 && Math.abs(vP.y) < 0.9) return;
    list.push({ v: vA.clone(), d, kind });
  };
  for (const e of session.aliveEnemies()) { const m = meshes.get(e.id); if (m) add(m.position, e.type === 'boss' ? 'boss' : '', m.position.length()); }
  list.sort((a, b) => a.d - b.d);
  list.splice(7);
  if (shrine.visible) { vP.copy(shrine.position); vP.y += 0.6; add(vP.clone(), 'shrine', 0); }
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
    el.style.transform = `rotate(${ang}rad) scale(${a.kind === 'shrine' ? 1.2 : Math.max(0.7, 1.6 - a.d / 10)})`;
    el.className = `arrow ${a.kind}`;
  }
}

function syncEnemies(now) {
  const t = session.now();
  const live = new Set();
  for (const e of session.enemies) {
    if (e.dead || t < e.t0) continue;
    live.add(e.id);
    const p = session.pos(e);
    let m = meshes.get(e.id);
    if (!m) {
      m = buildEnemy(e.type);
      scene.add(m);
      meshes.set(e.id, m);
      spark(new THREE.Vector3(p.x, CFG.floorY + 0.1, p.z), 0x3a2a1a, 18, 1.2, 600, 0.08); // climbs out of the ground
      if (Math.random() < 0.5) groan(1.3, e.type === 'boss' ? 55 : 95, e.type === 'boss' ? 0.2 : 0.09);
    }
    m.position.set(p.x, p.y, p.z);
    m.lookAt(p.tx, p.y, p.tz);
    animateZombie(m, e, p, now);
  }
  for (const [id, m] of meshes) if (!live.has(id)) { scene.remove(m); meshes.delete(id); }
  // now and then, a nearby zombie groans
  if (now > nextGroan && meshes.size) {
    nextGroan = now + 1800 + Math.random() * 2500;
    let near = null;
    for (const m of meshes.values()) if (!near || m.position.length() < near.position.length()) near = m;
    if (near) groan(1.1, near.userData.type === 'boss' ? 55 : 90, Math.max(0.03, 0.14 - near.position.length() * 0.008));
  }
  animateShrine(now);
}

function finish(result, why) {
  firing = false;
  show('hud', false); show('rotate', false);
  const team = session.team().sort((a, b) => b.score - a.score);
  $('endTitle').textContent = result === 'won' ? 'Victory!' : why === 'shrine' ? 'The shrine fell' : 'Squad down';
  $('endSub').textContent = result === 'won'
    ? `${mode === 'solo' ? 'You' : 'Your squad'} survived all ${CFG.waves} waves in ${fmt(session.now() - session.startAt)}.`
    : `You made it to wave ${session.n} of ${CFG.waves}.`;
  $('endList').innerHTML = team.map((p) => `<li class="${p.pid === pid ? 'me' : ''}"><span>${esc(p.name)}</span><span>${p.score.toLocaleString()} pts · ${p.kills || 0} zombies</span></li>`).join('');
  show('end');
}

// Gun and duel sounds, all made in code (original, no sound files).
function bandNoise(dur, vol, freq, q = 1.5, delay = 0, type = 'bandpass') {
  if (!ac) return;
  const t = ac.currentTime + delay, len = Math.max(1, Math.floor(ac.sampleRate * dur)), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  s.connect(f).connect(g).connect(ac.destination); s.start(t);
}
function thump(freq, to, dur, vol, delay = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
}
function gunshot() {
  if (!ac) return;
  // sharp crack, body blast with a falling filter, low boom, and a short room tail
  bandNoise(0.035, 0.9, 3500, 0.7, 0, 'highpass');
  const t = ac.currentTime, len = Math.floor(ac.sampleRate * 0.22), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.045));
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(7000, t); f.frequency.exponentialRampToValueAtTime(600, t + 0.2); g.gain.value = 0.75;
  s.connect(f).connect(g).connect(ac.destination); s.start(t);
  thump(150, 42, 0.18, 0.55);
  bandNoise(0.35, 0.08, 700, 0.8, 0.05, 'lowpass');
  bandNoise(0.02, 0.12, 5000, 3, 0.07); // the bolt cycling
}
const gsfx = {
  shot: gunshot,
  click: () => { bandNoise(0.012, 0.35, 4200, 4); bandNoise(0.01, 0.2, 2500, 4, 0.03); },
  magOut: () => { bandNoise(0.02, 0.4, 3000, 5); bandNoise(0.12, 0.18, 1400, 2, 0.03); },
  magIn: () => { bandNoise(0.05, 0.55, 1200, 2.5); thump(320, 180, 0.05, 0.2); bandNoise(0.015, 0.35, 3600, 5, 0.06); },
  charge: () => { bandNoise(0.07, 0.4, 2200, 3); bandNoise(0.04, 0.55, 1600, 3, 0.13); thump(260, 140, 0.05, 0.2, 0.13); },
  hit: () => { tone(1900, 1900, 0.035, 'square', 0.06); tone(2600, 2600, 0.03, 'sine', 0.08); },
  headshot: () => { tone(1500, 1500, 0.06, 'triangle', 0.14); setTimeout(() => tone(2300, 2300, 0.12, 'triangle', 0.14), 60); },
  hurt: () => { thump(110, 45, 0.25, 0.5); bandNoise(0.12, 0.3, 500, 1.2); },
  heart: () => { thump(70, 40, 0.12, 0.45); thump(65, 38, 0.12, 0.35, 0.18); },
  elim: () => { tone(900, 120, 0.6, 'sawtooth', 0.08); thump(120, 30, 0.5, 0.5, 0.05); bandNoise(0.5, 0.2, 400, 0.8, 0.05, 'lowpass'); },
  win: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, f, 0.25, 'triangle', 0.12), i * 110)); },
  lose: () => { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, f * 0.98, 0.35, 'triangle', 0.12), i * 180)); },
  fight: () => { tone(440, 440, 0.12, 'square', 0.06); setTimeout(() => tone(880, 880, 0.25, 'square', 0.07), 140); },
};
let nextHeart = 0;

// ---------- Where the shot came from, and getting dazed under fire ----------
// The phone's compass direction in degrees (clockwise from north), only when the sensor knows north.
function compassHeading() {
  if (!/compass/.test(motionSource)) return null;
  const t = sensorTarget();
  if (!t) return null;
  return (THREE.MathUtils.radToDeg(headingOf(t)) + 360) % 360;
}
const SILHOUETTE = '<svg viewBox="0 0 60 90" width="60" height="90" aria-hidden="true"><path d="M30 4a11 11 0 1 1 0 22a11 11 0 1 1 0-22zM14 32h32c5 0 8 3 8 8v22h-9v26H15V62H6V40c0-5 3-8 8-8z" fill="currentColor"/></svg>';
// A red figure on the edge of the screen, on the side the shot came from. Without a compass, the whole edge flashes.
function showHitFrom(shooterHeading) {
  const mine = compassHeading();
  const W = window.innerWidth, H = window.innerHeight;
  if (shooterHeading == null || mine == null) {
    const v = $('vignette'); v.classList.add('on'); setTimeout(() => v.classList.remove('on'), 260);
    return null;
  }
  // the shooter faces me, so they stand in the direction opposite to where their phone points
  const from = (shooterHeading + 180) % 360;
  const rel = THREE.MathUtils.degToRad(((from - mine + 540) % 360) - 180); // 0 = in front, + = to my right
  const el = document.createElement('div');
  el.className = 'hitfrom';
  el.innerHTML = SILHOUETTE + '<i></i>';
  const rx = W / 2 - 50, ry = H / 2 - 55;
  el.style.left = `${W / 2 + Math.sin(rel) * rx}px`;
  el.style.top = `${H / 2 - Math.cos(rel) * ry}px`;
  el.style.setProperty('--a', `${rel}rad`);
  $('hitDirs').appendChild(el);
  setTimeout(() => el.remove(), 1300);
  return rel;
}
// Daze builds with each hit and fades when the shooting stops: the screen goes dark red, blurs and sways.
let daze = 0, lastHurtAt = 0;
function updateDaze(now, dt) {
  if (performance.now() - lastHurtAt > 800) daze = Math.max(0, daze - dt * 0.22); // recovers once the shooting stops
  const d = daze;
  $('woozy').style.opacity = String(Math.min(0.85, d * 0.9));
  const sway = d > 0.15 ? `translate(${(Math.sin(now / 520) * d * 14).toFixed(1)}px, ${(Math.cos(now / 690) * d * 8).toFixed(1)}px) rotate(${(Math.sin(now / 800) * d * 2.2).toFixed(2)}deg) scale(${(1 + d * 0.04).toFixed(3)})` : '';
  video.style.transform = sway;
  canvas.style.transform = sway;
  video.style.filter = d > 0.15 ? `blur(${(d * 3.5).toFixed(1)}px) saturate(${(1 - d * 0.6).toFixed(2)})` : '';
  if (d > 0.5 && now > nextHeart) { nextHeart = now + 1000 - d * 350; gsfx.heart(); }
}

// ---------- Duel and Practice ----------
let detector = null, detStatus = 'off', boxes = [], boxesAt = 0, lockIdx = -1, lockZone = 'body', detBusy = false, lastDetAt = 0;
let poser = null, poseStatus = 'off', bodies = [], bodiesAt = 0, lastPoseAt = 0;
function startDetector() {
  if (detector || detStatus === 'loading') return;
  loadDetector(new URL('models/efficientdet_lite0.tflite', location.href).href, (st) => { detStatus = st; })
    .then((d) => { detector = d; startPose(); })
    .catch((e) => { detStatus = 'failed'; report(e); });
}
// the body-part finder loads after the person finder; until then the part is guessed from the person box
function startPose() {
  if (poser || poseStatus === 'loading') return;
  loadPose(new URL('models/pose_landmarker_lite.task', location.href).href, (st) => { poseStatus = st; })
    .then((p) => { poser = p; })
    .catch((e) => { poseStatus = 'failed'; console.warn('body-part finder did not load', e); });
}
function poseToScreen(people, vw, vh, W, H) {
  const sc = Math.max(W / vw, H / vh), ox = (W - vw * sc) / 2, oy = (H - vh * sc) / 2;
  return people.map((lm) => lm.map((q) => ({ x: ox + q.x * sc, y: oy + q.y * sc, v: q.v })));
}
const peoplePool = [];
function detectPeople(now) {
  const W = window.innerWidth, H = window.innerHeight;
  if (detector && !detBusy && now - lastDetAt > 110 && video.readyState >= 2 && video.videoWidth) {
    lastDetAt = now;
    detBusy = true;
    try {
      const found = detector.find(video, now);
      boxes = found.map((b) => videoToScreen(b, video.videoWidth, video.videoHeight, W, H));
      boxesAt = now;
    } catch (e) { report(e); }
    detBusy = false;
  }
  if (window.__fakePeople) { boxes = window.__fakePeople; boxesAt = now; } // used by the automated tests only
  if (now - boxesAt > 600) boxes = [];
  lockIdx = underCrosshair(boxes, W, H);
  // body parts: run the pose finder a few times a second while the crosshair is on someone
  if (poser && lockIdx >= 0 && now - lastPoseAt > 180 && video.readyState >= 2 && video.videoWidth) {
    lastPoseAt = now;
    try { bodies = poseToScreen(poser.find(video, now), video.videoWidth, video.videoHeight, W, H); bodiesAt = now; } catch (e) { report(e); }
  }
  if (window.__fakeBodies) { bodies = window.__fakeBodies; bodiesAt = now; } // used by the automated tests only
  if (now - bodiesAt > 500) bodies = [];
  const centre = { x: W / 2, y: H / 2 };
  lockZone = lockIdx < 0 ? 'body' : (bodies.length && partUnder(bodies, centre)) || partFromBox(boxes[lockIdx], centre.x, centre.y);
  const tag = $('partTag');
  if (tag) {
    const txt = lockIdx >= 0 ? `${PART_NAMES[lockZone]} ${DUEL.parts[lockZone]}` : '';
    if (tag.textContent !== txt) { tag.textContent = txt; tag.className = lockIdx >= 0 ? `part-${lockZone}` : ''; }
  }
  for (let i = 0; i < 4; i++) {
    let el = peoplePool[i];
    if (!el) { el = document.createElement('div'); el.className = 'person'; $('people').appendChild(el); peoplePool[i] = el; }
    const b = boxes[i];
    if (!b) { el.style.display = 'none'; continue; }
    el.style.display = 'block';
    el.style.left = `${b.x}px`; el.style.top = `${b.y}px`; el.style.width = `${b.w}px`; el.style.height = `${b.h}px`;
    el.classList.toggle('lock', i === lockIdx);
  }
  $('cross').classList.toggle('lock', lockIdx >= 0);
}

let lastClick = 0;
function duelFire() {
  const onPerson = lockIdx >= 0;
  const r = session.fire(onPerson, lockZone, compassHeading());
  if (!r.shot) {
    if ((r.why === 'reloading' || r.why === 'empty') && performance.now() - lastClick > 250) { lastClick = performance.now(); gsfx.click(); buzz(15); }
    return r.why !== 'cooldown';
  }
  gsfx.shot();
  buzz(18);
  gun.fire();
  if (r.tagged) hitMark(false);
  return true;
}

function duelEvents(evs) {
  for (const e of evs) {
    switch (e.type) {
      case 'countdown': enterGame(); break;
      case 'joined': case 'player': if (session.state === 'lobby') renderLobby(); break;
      case 'full':
        show('lobby', false); show('home');
        ['solo', 'host', 'join'].forEach((id) => ($(id).disabled = false));
        homeError('That duel already has two players. Ask for a new code, or start your own duel.');
        break;
      case 'fight': banner('Fight!', session.practice ? 'Point at a person and fire' : 'Empty your rival’s health bar', 1800); gsfx.fight(); break;
      case 'hurt': {
        gsfx.hurt(); buzz(e.zone === 'head' ? [200, 60, 200] : e.zone === 'body' ? [120, 60, 120] : [80]);
        showHitFrom(e.hd);
        daze = Math.min(1, daze + ({ head: 0.45, body: 0.3, arm: 0.2, leg: 0.2, foot: 0.12 }[e.zone] ?? 0.3)); lastHurtAt = performance.now();
        banner(e.zone === 'head' ? 'Head shot!' : `Hit in the ${({ body: 'body', arm: 'arm', leg: 'leg', foot: 'foot' })[e.zone] || 'body'}`, `${e.by} -${e.dmg} health`, 900);
        break;
      }
      case 'confirmed':
        hitMark(true);
        hitText(e.zone, e.dmg);
        if (e.zone === 'head') gsfx.headshot(); else gsfx.hit();
        if (e.hp === 0 && !session.practice) gsfx.elim();
        break;
      case 'targetDown': gsfx.elim(); banner('Target down!', 'The practice target is back to full health', 1500); break;
      case 'end': if (e.result === 'won') setTimeout(gsfx.win, 500); else if (e.result === 'lost') { gsfx.elim(); setTimeout(gsfx.lose, 600); } else setTimeout(gsfx.lose, 300); finishDuel(e.result); break;
    }
  }
}

let lastDuelHud = '';
function reloadK() { return session.reloading() ? Math.min(1, Math.max(0, 1 - (session.reloadUntil - session.clock()) / DUEL.reloadMs)) : -1; }
function duelHud() {
  const s = session, t = s.now();
  if (s.state === 'countdown') banner(String(Math.max(1, Math.ceil((s.startAt - t) / 1000))), s.practice ? 'Practice' : 'Get ready', 300);
  if (bannerUntil === Infinity) bannerUntil = 0;
  if (performance.now() > bannerUntil) $('banner').innerHTML = '';
  const rival = s.rival();
  const note = detStatus === 'ready' ? (s.practice && !boxes.length ? 'Point the camera at a person' : '')
    : detStatus === 'failed' ? 'The person finder could not load. Check your internet and reopen the game.'
    : 'Loading the person finder…';
  const k = reloadK();
  const shownAmmo = k >= 0 ? (k >= 0.62 ? DUEL.mag : 0) : s.ammo;
  const other = s.practice ? { name: 'Practice target', hp: s.target.hp } : rival ? { name: rival.name, hp: rival.hp } : { name: 'Waiting for rival', hp: DUEL.hp };
  const key = [s.me.hp, shownAmmo, k >= 0, Math.ceil(s.timeLeft() / 1000), other.name, other.hp, note].join('|');
  if (key === lastDuelHud) return;
  lastDuelHud = key;
  const pct = (hp) => `${Math.max(0, Math.min(100, (hp / DUEL.hp) * 100))}%`, low = (hp) => hp <= DUEL.hp * 0.3;
  $('hpBar').style.width = pct(s.me.hp);
  $('hpBar').classList.toggle('low', low(s.me.hp));
  $('hpNum').textContent = s.me.hp;
  $('vignette').classList.toggle('low', s.me.hp > 0 && low(s.me.hp));
  $('ammo').textContent = shownAmmo;
  $('ammo').nextElementSibling.textContent = `/${DUEL.mag}`;
  $('ammo').parentElement.classList.toggle('low', shownAmmo <= 3);
  $('reloadNote').hidden = k < 0;
  $('waveInfo').textContent = s.practice ? 'Practice' : 'Duel';
  $('clock').textContent = s.practice ? `${s.target.downs} targets down` : fmt(s.timeLeft());
  $('motion').textContent = note;
  $('rivalName').textContent = other.name;
  $('rivalBar').style.width = pct(other.hp);
  $('rivalBar').classList.toggle('low', low(other.hp));
  $('rivalHp').textContent = other.hp;
  $('squad').innerHTML = '';
}

function duelStep(now, dt) {
  duelEvents(session.update());
  if ($('hud').hidden) return;
  detectPeople(now);
  if ((firing || (fireTapAt && performance.now() - fireTapAt < 400)) && !paused && pullTrigger() && !firing) fireTapAt = 0;
  for (const cue of gun.update(now, dt, reloadK(), false)) gsfx[cue]();
  if (session.me.hp > 0 && session.me.hp <= DUEL.hp * 0.3 && session.state === 'play' && now > nextHeart) { nextHeart = now + 1000; gsfx.heart(); }
  updateDaze(now, dt);
  camera.fov += ((aiming ? baseFov * 0.6 : baseFov) - camera.fov) * 0.25;
  camera.updateProjectionMatrix();
  $('cross').classList.toggle('aim', aiming);
  camera.updateMatrixWorld();
  duelHud();
}

function finishDuel(result) {
  firing = false;
  show('hud', false); show('rotate', false);
  const s = session, rival = s.rival();
  $('endTitle').textContent = result === 'won' ? 'You win!' : result === 'draw' ? 'It’s a draw' : 'You lost';
  $('endSub').textContent = rival ? `You finished with ${s.me.hp} health; ${rival.name} finished with ${rival.hp}.` : '';
  $('endList').innerHTML = s.team().sort((a, b) => b.hp - a.hp).map((p) => `<li class="${p.pid === pid ? 'me' : ''}"><span>${esc(p.name)}</span><span>${p.hp} health · ${p.hits} hits</span></li>`).join('');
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
  if (session && session.kind && !(paused && mode === 'solo')) {
    duelStep(now, dt);
  } else if (session && !(paused && mode === 'solo')) {
    handleEvents(session.update());
    if (!$('hud').hidden) {
      updateCamera(now);
      camera.fov += ((aiming ? baseFov * 0.6 : baseFov) - camera.fov) * 0.25;
      camera.updateProjectionMatrix();
      $('cross').classList.toggle('aim', aiming);
      if ((firing || (fireTapAt && performance.now() - fireTapAt < 400)) && !paused && pullTrigger() && !firing) fireTapAt = 0;
      syncEnemies(now);
      recoil = Math.max(0, recoil - dt * 9);
      blaster.position.set(blasterRest.x, blasterRest.y + (aiming ? 0.04 : 0) + Math.sin(now / 400) * 0.004, blasterRest.z + recoil * 0.05);
      if (aiming) blaster.position.x = blasterRest.x * 0.35;
      camera.updateMatrixWorld();
      updateArrows();
      updateHud();
      $('motion').textContent = (sensorMode || flowWorks) ? (session.state === 'countdown' ? (session.mode === 'portal' ? 'Walk around to count steps' : 'Turn your phone to look around') : '') : (dragHint ? 'Point the camera at the room and turn your phone to look around' : '');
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
        if (o.userData && o.userData.body && o.parent === sc) {
          v2.copy(o.position).applyMatrix4(camInv);
          if (v2.z < -0.1) list.push({ o, d: -v2.z });
        } else if (o.isPoints && o.visible) {
          const a = o.geometry.attributes.position.array;
          ctx.globalAlpha = o.material.opacity; ctx.fillStyle = css(o.material.color);
          for (let i = 0; i < a.length; i += 3) { v2.set(a[i], a[i + 1], a[i + 2]); const q = toScreen(v2, cam); if (q.front) ctx.fillRect(q.x - 2, q.y - 2, 4, 4); }
          ctx.globalAlpha = 1;
        } else if (o.isTracer) {
          const p2 = toScreen(o.userData.to, cam);
          ctx.globalAlpha = o.material.opacity; ctx.strokeStyle = '#9ffcff'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(W * 0.62, H * 0.82); ctx.lineTo(p2.x, p2.y); ctx.stroke(); ctx.globalAlpha = 1;
        }
      });
      list.sort((a, b) => b.d - a.d);
      const f = H / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      for (const { o, d } of list) {
        const q = toScreen(o.position, cam), r = (CFG.types[o.userData.type]?.r || 0.5) * 0.7 * f / d;
        ctx.fillStyle = css(o.userData.body.material.color);
        ctx.fillRect(q.x - r, q.y - r * 1.2, r * 2, r * 3.4);
        ctx.fillStyle = '#7fa36b'; ctx.beginPath(); ctx.arc(q.x, q.y - r * 1.9, r * 0.75, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff2a2a'; ctx.fillRect(q.x - r * 0.4, q.y - r * 2.05, r * 0.25, r * 0.15); ctx.fillRect(q.x + r * 0.15, q.y - r * 2.05, r * 0.25, r * 0.15);
      }
      // simple gun shape
      if (!blaster.visible) { ctx.fillStyle = '#2b2e33'; ctx.fillRect(W * 0.58, H * 0.66, W * 0.12, H * 0.36); ctx.fillRect(W * 0.53, H * 0.6, W * 0.08, H * 0.05); return; }
      ctx.fillStyle = '#dfe6ee'; ctx.fillRect(W * 0.6, H * 0.72, W * 0.1, H * 0.3);
      ctx.fillStyle = '#2ff3e0'; ctx.fillRect(W * 0.61, H * 0.74, W * 0.01, H * 0.26);
    },
  };
}
