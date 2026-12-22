// Barkada Snowball Fight - the 3D snowy arena, controls, sounds and screens.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA, OBSTACLES, BODY, BALL, bodyShape, ballAt, lookDir, flyBall, rng, move, insideObstacle, aimAt } from './world.js?v=2';
import { Match, SNOW, COLORS } from './rules.js?v=2';
import { Bot } from './bots.js?v=2';
import { buildCharacter, animate } from './character.js?v=2';
import { loopback, relay, tabs } from './net.js?v=2';

const VERSION = 2;
const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const debug = location.hash.includes('debug');
const errors = [];
function report(e) {
  const msg = (e && (e.stack || e.message)) || String(e);
  errors.push(msg);
  console.error(e);
  if (debug) { $('dbg').hidden = false; $('dbg').textContent = errors.slice(-6).join('\n\n'); }
}
window.addEventListener('error', (e) => report(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => report(e.reason));
$('ver').textContent = `Version ${VERSION}`;

// ---------- 3D setup ----------
const canvas = $('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) { $('nogl').hidden = false; throw e; }
renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const SKY = 0xbfdcf2;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 26, 75);
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
camera.rotation.order = 'YXZ';
scene.add(camera);
scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x9fb7c9, 1.7));
const sun = new THREE.DirectionalLight(0xfff3df, 2.2);
sun.position.set(-14, 22, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1536, 1536);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 70 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.03;
scene.add(sun);

// Picture quality steps down by itself if the phone struggles (high -> medium -> low).
let quality = qs.has('lowgfx') ? 2 : 0, slowFor = 0;
function applyQuality() {
  const pr = Math.min(window.devicePixelRatio || 1, [1.75, 1, 0.6][quality]);
  renderer.setPixelRatio(pr);
  renderer.shadowMap.enabled = quality < 2;
  sun.castShadow = quality < 2;
  if (quality === 1) { sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  resize();
}
function watchSpeed(dt) {
  if (quality >= 2) return;
  slowFor = dt > 0.045 ? slowFor + dt : Math.max(0, slowFor - dt * 0.5);
  if (slowFor > 3) { quality++; slowFor = 0; applyQuality(); }
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w > h ? 62 : 78;
  camera.updateProjectionMatrix();
  $('rotate').hidden = !(h > w && 'ontouchstart' in window && !$('hud').hidden);
}
window.addEventListener('resize', resize);

// ---------- the arena ----------
const R = rng(7);
const mat = {
  snow: new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.95 }),
  wall: new THREE.MeshStandardMaterial({ color: 0xeaf4fc, roughness: 0.9 }),
  ice: new THREE.MeshStandardMaterial({ color: 0xbfe3f7, roughness: 0.35, metalness: 0.05 }),
  bark: new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 1 }),
  pine: new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.9, flatShading: true }),
  pineSnow: new THREE.MeshStandardMaterial({ color: 0xf2f8fd, roughness: 0.95, flatShading: true }),
  coal: new THREE.MeshStandardMaterial({ color: 0x1e1e22, roughness: 0.6 }),
  carrot: new THREE.MeshStandardMaterial({ color: 0xf07c1e, roughness: 0.7 }),
  stick: new THREE.MeshStandardMaterial({ color: 0x5a3d26, roughness: 1 }),
  ball: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, emissive: 0x9ab4c8, emissiveIntensity: 0.15 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xf0c49a, roughness: 0.7 }),
  cheek: new THREE.MeshStandardMaterial({ color: 0xf28c8c, roughness: 0.8 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x8b98a5, roughness: 1, flatShading: true }),
  mountain: new THREE.MeshStandardMaterial({ color: 0x9fb4c6, roughness: 1, flatShading: true }),
};
const shadowy = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

// ground: flat inside the arena, soft bumps outside
{
  const g = new THREE.PlaneGeometry(200, 200, 100, 100).rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), d = Math.max(Math.abs(x), Math.abs(z));
    const out = Math.max(0, d - ARENA - 1);
    p.setY(i, out > 0 ? Math.min(6, out * 0.25) + Math.sin(x * 0.3) * Math.cos(z * 0.25) * Math.min(1.2, out * 0.1) : 0);
  }
  g.computeVertexNormals();
  const ground = new THREE.Mesh(g, mat.snow);
  ground.receiveShadow = true;
  scene.add(ground);
  // little snow lumps on the floor
  const lump = new THREE.SphereGeometry(1, 8, 6);
  const lumps = new THREE.InstancedMesh(lump, mat.snow, 90);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 90; i++) {
    const x = (R() - 0.5) * 2 * (ARENA - 1), z = (R() - 0.5) * 2 * (ARENA - 1), s = 0.2 + R() * 0.45;
    m4.compose(new THREE.Vector3(x, -s * 0.55, z), new THREE.Quaternion(), new THREE.Vector3(s * 1.6, s, s * 1.3));
    lumps.setMatrixAt(i, m4);
  }
  lumps.receiveShadow = true;
  scene.add(lumps);
  // a snowbank and a little wooden fence around the edge
  for (const [x, z, w, d] of [[0, -ARENA - 0.6, 2 * ARENA + 2.4, 1.4], [0, ARENA + 0.6, 2 * ARENA + 2.4, 1.4], [-ARENA - 0.6, 0, 1.4, 2 * ARENA], [ARENA + 0.6, 0, 1.4, 2 * ARENA]]) {
    const b = new THREE.Mesh(new RoundedBoxGeometry(w, 1.0, d, 3, 0.45), mat.snow);
    b.position.set(x, 0.25, z);
    scene.add(shadowy(b));
  }
  const post = new THREE.CylinderGeometry(0.06, 0.07, 1.1, 6);
  const posts = new THREE.InstancedMesh(post, mat.stick, 4 * 21);
  let n = 0;
  for (let i = -10; i <= 10; i++) for (const [x, z] of [[i * 2, -ARENA - 0.6], [i * 2, ARENA + 0.6], [-ARENA - 0.6, i * 2], [ARENA + 0.6, i * 2]]) {
    m4.makeTranslation(x, 0.85, z); posts.setMatrixAt(n++, m4);
  }
  posts.castShadow = true;
  scene.add(posts);
  // mountains far away
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + R() * 0.3, d = 70 + R() * 25, h = 14 + R() * 22, r = 14 + R() * 12;
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), mat.mountain);
    mtn.position.set(Math.cos(a) * d, h / 2 - 2, Math.sin(a) * d);
    scene.add(mtn);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.38, h * 0.38, 7), mat.pineSnow);
    cap.position.set(mtn.position.x, h - 2 - h * 0.19 + 0.05, mtn.position.z);
    scene.add(cap);
  }
}

function buildTree(ob) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.4, 8), mat.bark);
  trunk.position.y = 0.7;
  g.add(shadowy(trunk));
  for (let i = 0; i < 4; i++) {
    const r = 1.55 - i * 0.32, h = 1.7 - i * 0.18, y = 1.1 + i * 1.05;
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), mat.pine);
    c.position.y = y + h / 2; c.rotation.y = R() * 3;
    g.add(shadowy(c));
    const s = new THREE.Mesh(new THREE.ConeGeometry(r * 0.62, h * 0.45, 9), mat.pineSnow);
    s.position.y = y + h * 0.78; s.rotation.y = c.rotation.y;
    g.add(shadowy(s));
  }
  g.position.set(ob.x, 0, ob.z);
  return g;
}
function buildSnowman(ob) {
  const g = new THREE.Group();
  [[0.55, 0.5], [0.4, 1.2], [0.28, 1.7]].forEach(([r, y]) => { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat.wall); s.position.y = y; g.add(shadowy(s)); });
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 8), mat.carrot);
  nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.7, 0.32); g.add(nose);
  for (const x of [-0.09, 0.09]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), mat.coal); e.position.set(x, 1.8, 0.24); g.add(e); }
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), mat.coal); b.position.set(0, 1.05 + i * 0.14, 0.39 - Math.abs(i - 1) * 0.02); g.add(b); }
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 14), mat.coal); hat.position.y = 2.05; g.add(shadowy(hat));
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 16), mat.coal); brim.position.y = 1.93; g.add(brim);
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.8, 5), mat.stick); arm.position.set(s * 0.65, 1.35, 0); arm.rotation.z = s * -1.0; g.add(shadowy(arm)); }
  g.position.set(ob.x, 0, ob.z);
  g.rotation.y = Math.atan2(-ob.x, -ob.z);
  return g;
}
function buildWall(ob) {
  const g = new THREE.Group();
  const m = ob.look === 'tall' ? mat.ice : mat.wall;
  // stacked snow blocks with a soft top
  const long = Math.max(ob.w, ob.d), alongX = ob.w >= ob.d, thick = Math.min(ob.w, ob.d);
  const rows = ob.look === 'tall' ? 4 : 2, bh = ob.h / rows;
  for (let r = 0; r < rows; r++) {
    const n = Math.max(1, Math.round(long / 1.0)), bl = long / n, off = r % 2 ? bl / 2 : 0;
    for (let i = 0; i < n + (r % 2 ? 1 : 0); i++) {
      let a = -long / 2 + i * bl - off, b2 = a + bl;
      a = Math.max(a, -long / 2); b2 = Math.min(b2, long / 2);
      if (b2 - a < 0.15) continue;
      const geo = new RoundedBoxGeometry(alongX ? b2 - a - 0.03 : thick, bh - 0.03, alongX ? thick : b2 - a - 0.03, 2, 0.08);
      const blk = new THREE.Mesh(geo, m);
      const c = (a + b2) / 2;
      blk.position.set(alongX ? c : 0, bh * r + bh / 2, alongX ? 0 : c);
      g.add(shadowy(blk));
    }
  }
  const cap = new THREE.Mesh(new RoundedBoxGeometry(ob.w + 0.12, 0.16, ob.d + 0.12, 2, 0.07), mat.snow);
  cap.position.y = ob.h + 0.02;
  g.add(shadowy(cap));
  g.position.set(ob.x, 0, ob.z);
  return g;
}
const statics = new THREE.Group();
for (const ob of OBSTACLES) statics.add(ob.look === 'tree' ? buildTree(ob) : ob.look === 'snowman' ? buildSnowman(ob) : buildWall(ob));
// trees outside the arena, for a forest feel
for (let i = 0; i < 60; i++) {
  const a = R() * Math.PI * 2, d = ARENA + 4 + R() * 26;
  const t = buildTree({ x: Math.cos(a) * d, z: Math.sin(a) * d });
  t.scale.setScalar(0.9 + R() * 0.8);
  t.traverse((o) => { o.castShadow = false; });
  statics.add(t);
}
// Phones draw faster with a few big pieces than hundreds of small ones: join everything that never moves, by material.
mergeStatic(statics);
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}`;
    if (!groups.has(key)) groups.set(key, { mat: o.material, cast: o.castShadow, geos: [] });
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    groups.get(key).geos.push(g);
  });
  for (const { mat: m, cast, geos } of groups.values()) {
    const merged = new THREE.Mesh(mergeGeometries(geos), m);
    merged.castShadow = cast; merged.receiveShadow = true;
    scene.add(merged);
    geos.forEach((g) => g.dispose());
  }
}

// falling snow
const flakes = (() => {
  const N = 1400, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { p[i * 3] = (R() - 0.5) * 50; p[i * 3 + 1] = R() * 22; p[i * 3 + 2] = (R() - 0.5) * 50; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.09, map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.9 }));
  pts.frustumCulled = false;
  scene.add(pts);
  return { pts, p, N };
})();
function stepSnow(dt, t) {
  const { p, N } = flakes, cx = camera.position.x, cz = camera.position.z;
  for (let i = 0; i < N; i++) {
    let y = p[i * 3 + 1] - dt * (0.8 + (i % 7) * 0.12);
    let x = p[i * 3] + Math.sin(t * 0.6 + i) * dt * 0.25, z = p[i * 3 + 2];
    if (y < 0) y += 22;
    if (x - cx > 25) x -= 50; else if (x - cx < -25) x += 50;
    if (z - cz > 25) z -= 50; else if (z - cz < -25) z += 50;
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
  }
  flakes.pts.geometry.attributes.position.needsUpdate = true;
}

// ---------- players ----------
function nameTag(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = '800 34px "Baloo 2", system-ui, sans-serif';
  const w = Math.min(240, x.measureText(text).width + 30);
  x.fillStyle = 'rgba(16,40,64,.6)'; x.beginPath(); x.roundRect((256 - w) / 2, 8, w, 46, 20); x.fill();
  x.fillStyle = '#' + color.toString(16).padStart(6, '0'); x.beginPath(); x.arc((256 - w) / 2 + 16, 31, 7, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128 + 6, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
  s.scale.set(1.2, 0.3, 1);
  s.renderOrder = 10;
  return s;
}
const avatars = new Map();
function buildAvatar(p) {
  const rig = buildCharacter(p.color);
  const g = new THREE.Group();
  g.add(rig.root);
  const tag = nameTag(p.name, p.color); tag.position.y = 2.05; g.add(tag);
  scene.add(g);
  return { g, rig, tag, name: p.name, color: p.color, shown: { x: p.x, z: p.z, y: p.y || 0, yaw: p.yaw }, speed: 0, throwAt: -1e9, hit: 0, dead: 0, stepAcc: 0, wasAir: false, wasSlide: false };
}
// what each avatar is doing, for its animation
function avatarState(p, a, dt, mine) {
  return {
    speed: a.speed, air: (p.y || 0) > 0.03, vy: p.vy || 0, slide: !!p.slide, crouch: !!p.crouch,
    scoop: mine ? !!input.scoopDown && p.ammo < SNOW.maxBalls : false,
    charge: mine && input.throwDown ? Math.max(0.05, charge()) : 0,
    sinceThrow: (performance.now() - a.throwAt) / 1000, hit: a.hit, dead: a.dead, t: performance.now() / 1000,
    hasBall: (p.ammo ?? 1) > 0,
  };
}
function syncAvatars(dt) {
  for (const p of match.players.values()) {
    const mine = p.pid === match.pid;
    let a = avatars.get(p.pid);
    if (!a || a.name !== p.name || a.color !== p.color) { if (a) scene.remove(a.g); a = buildAvatar(p); avatars.set(p.pid, a); }
    const fresh = p.local || match.clock() - p.seen < 8000;
    a.g.visible = fresh && (!mine || view === 3) && (p.alive || a.dead < 2.5);
    a.tag.visible = !mine && p.alive;
    // glide toward the latest position (my own and bots' are exact)
    const k = p.local ? 1 : Math.min(1, dt * 12);
    const px = a.shown.x, pz = a.shown.z;
    a.shown.x += (p.x - a.shown.x) * k; a.shown.z += (p.z - a.shown.z) * k; a.shown.y += ((p.y || 0) - a.shown.y) * (p.local ? 1 : Math.min(1, dt * 15));
    let dy = p.yaw - a.shown.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.shown.yaw += dy * (p.local ? 1 : Math.min(1, dt * 12));
    const sp = dt > 0 ? Math.hypot(a.shown.x - px, a.shown.z - pz) / dt : 0;
    a.speed += (Math.min(9, sp) - a.speed) * Math.min(1, dt * 10);
    a.g.position.set(a.shown.x, a.shown.y, a.shown.z);
    a.g.rotation.y = a.shown.yaw;
    a.hit = Math.max(0, a.hit - dt * 3);
    a.dead = p.alive ? 0 : a.dead + dt * 1.6;
    animate(a.rig, avatarState(p, a, dt, mine), dt);
    a.tag.position.y = (p.slide ? 1.0 : p.crouch ? 1.5 : 2.08) + a.shown.y;
    // blink while safe after coming back
    a.rig.root.visible = !(p.alive && match.now() < (p.safeUntil || 0) && Math.floor(performance.now() / 120) % 2);
    // snow kicked up by feet
    const air = (p.y || 0) > 0.03;
    if (a.g.visible) {
      if (a.wasAir && !air) { kickSnow(a.shown.x, a.shown.z, 10, 1.4); if (mine) sfx.land(); }
      if (p.slide) { a.stepAcc += dt; if (a.stepAcc > 0.03) { a.stepAcc = 0; kickSnow(a.shown.x - Math.sin(a.shown.yaw) * 0.3, a.shown.z - Math.cos(a.shown.yaw) * 0.3, 2, 1.1); } }
      else if (!air && a.speed > 1.5) { a.stepAcc += a.speed * dt; if (a.stepAcc > 0.8) { a.stepAcc = 0; kickSnow(a.shown.x, a.shown.z, 2, 0.5); footprint(a.shown.x, a.shown.z, a.shown.yaw); } }
    }
    if (!a.wasSlide && p.slide && mine) sfx.slide();
    a.wasAir = air; a.wasSlide = !!p.slide;
  }
  for (const [pid, a] of avatars) if (!match.players.has(pid)) { scene.remove(a.g); avatars.delete(pid); }
}
// footprints that fade
const printGeo = new THREE.CircleGeometry(0.07, 8);
const printMat = new THREE.MeshBasicMaterial({ color: 0xc9d9e8, transparent: true, opacity: 0.55, depthWrite: false });
let printSide = 1;
function footprint(x, z, yaw) {
  printSide = -printSide;
  const m = new THREE.Mesh(printGeo, printMat.clone());
  m.rotation.x = -Math.PI / 2; m.scale.set(0.8, 1.5, 1);
  m.position.set(x + Math.cos(yaw) * 0.1 * printSide, 0.012, z - Math.sin(yaw) * 0.1 * printSide);
  m.rotation.z = yaw;
  scene.add(m);
  puffs.push({ m, mark: true, age: 0, life: 7, own: true });
}
function kickSnow(x, z, n, power) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(puffGeo, mat.ball);
    m.position.set(x + (Math.random() - 0.5) * 0.3, 0.05, z + (Math.random() - 0.5) * 0.3);
    const a = Math.random() * Math.PI * 2, sp = (0.4 + Math.random()) * power;
    puffs.push({ m, v: new THREE.Vector3(Math.cos(a) * sp, (0.8 + Math.random()) * power * 1.5, Math.sin(a) * sp), age: 0, life: 0.45 + Math.random() * 0.3 });
    m.scale.setScalar(0.5 + Math.random() * 0.9);
    scene.add(m);
  }
}

// ---------- my hands ----------
const hand = new THREE.Group();
const myCoat = new THREE.MeshStandardMaterial({ color: 0x2f7de1, roughness: 0.8 });
const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.045, 14, 10), myCoat);
mitten.scale.set(1, 0.85, 1.2);
const myBall = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), mat.ball);
myBall.position.set(0, 0.045, -0.015);
const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.3, 12), myCoat);
sleeve.rotation.x = Math.PI / 2 - 0.3; sleeve.position.set(0.02, -0.05, 0.15);
hand.add(mitten, myBall, sleeve);
camera.add(hand);
const handRest = new THREE.Vector3(0.3, -0.27, -0.6);
hand.position.copy(handRest);

// ---------- snowballs and splats ----------
const ballMeshes = new Map();
const ballGeo = new THREE.SphereGeometry(BALL.r, 12, 10);
const puffGeo = new THREE.SphereGeometry(0.05, 6, 5);
const puffs = [];
function splatFx(at, big = false) {
  for (let i = 0; i < (big ? 14 : 9); i++) {
    const m = new THREE.Mesh(puffGeo, mat.ball);
    m.position.set(at.x, Math.max(0.05, at.y), at.z);
    const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2.2;
    puffs.push({ m, v: new THREE.Vector3(Math.cos(a) * s, 1.5 + Math.random() * 2.5, Math.sin(a) * s), age: 0, life: 0.5 + Math.random() * 0.3 });
    m.scale.setScalar(0.6 + Math.random() * 1.2);
    scene.add(m);
  }
  // a flat white mark on the snow or wall
  const mark = new THREE.Mesh(new THREE.CircleGeometry(0.18 + Math.random() * 0.08, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
  mark.position.set(at.x, Math.max(0.015, at.y), at.z);
  if (at.y < 0.1) mark.rotation.x = -Math.PI / 2; else mark.lookAt(camera.position);
  scene.add(mark);
  puffs.push({ m: mark, mark: true, age: 0, life: 6 });
}
function stepFx(dt) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const f = puffs[i];
    f.age += dt;
    if (!f.mark) { f.v.y -= 9 * dt; f.m.position.addScaledVector(f.v, dt); f.m.scale.multiplyScalar(1 - dt * 1.2); }
    else f.m.material.opacity = Math.max(0, (f.own ? 0.55 : 0.9) * (1 - f.age / f.life));
    if (f.age > f.life) { scene.remove(f.m); if (f.mark) { if (!f.own) f.m.geometry.dispose(); f.m.material.dispose(); } puffs.splice(i, 1); }
  }
}
function syncBalls() {
  const t = match.now();
  for (const b of match.balls.values()) {
    let m = ballMeshes.get(b.id);
    if (b.done || t < b.t0) { if (m) { scene.remove(m); ballMeshes.delete(b.id); } continue; }
    if (!m) { m = new THREE.Mesh(ballGeo, mat.ball); m.castShadow = true; scene.add(m); ballMeshes.set(b.id, m); }
    const p = ballAt(b.o, b.v, (t - b.t0) / 1000);
    m.position.set(p.x, p.y, p.z);
  }
  for (const [id, m] of ballMeshes) if (!match.balls.has(id)) { scene.remove(m); ballMeshes.delete(id); }
}
// the dotted path my throw will take while I hold THROW
const arcDots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }), 40);
arcDots.frustumCulled = false;
scene.add(arcDots);
const arcLand = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 20), new THREE.MeshBasicMaterial({ color: 0xff5a64, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
arcLand.rotation.x = -Math.PI / 2;
scene.add(arcLand);
function showArc(o, v) {
  const m4 = new THREE.Matrix4();
  let n = 0, end = null;
  const hit = flyBall({ o, v, owner: match.pid }, 0, 3, []);
  const T = hit ? hit.t : 3;
  for (let i = 1; i <= 40; i++) {
    const t = (i / 40) * T, p = ballAt(o, v, t);
    if (Math.hypot(p.x - o.x, p.z - o.z) < 1.6) continue; // the first bit would be right in your face
    m4.makeTranslation(p.x, p.y, p.z); arcDots.setMatrixAt(n++, m4);
  }
  arcDots.count = n;
  arcDots.instanceMatrix.needsUpdate = true;
  arcDots.visible = true;
  end = hit?.at;
  arcLand.visible = !!end && hit.what === 'ground';
  if (end) arcLand.position.set(end.x, 0.03, end.z);
}
function hideArc() { arcDots.visible = false; arcLand.visible = false; }

// ---------- sounds (all made in code) ----------
let ac = null;
function audio() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
  if (ac && ac.state === 'suspended') ac.resume();
  return ac;
}
function noise(dur) {
  const a = audio(); if (!a) return null;
  const b = a.createBuffer(1, Math.max(1, Math.floor(a.sampleRate * dur)), a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(); s.buffer = b; return s;
}
function burst({ dur = 0.2, f0 = 800, f1 = 400, q = 1, type = 'lowpass', vol = 0.4, at = 0 }) {
  const a = audio(); const s = noise(dur); if (!a || !s) return;
  const t = a.currentTime + at, f = a.createBiquadFilter(), g = a.createGain();
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + dur + 0.02);
}
function tone({ f = 440, f1 = f, dur = 0.15, type = 'sine', vol = 0.2, at = 0 }) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  throw: (p = 0.5) => burst({ dur: 0.22, f0: 600 + p * 900, f1: 2400, type: 'bandpass', q: 1.2, vol: 0.35 }),
  splat: (near = 1) => { burst({ dur: 0.16, f0: 2600, f1: 300, vol: 0.45 * near }); burst({ dur: 0.08, f0: 400, f1: 120, vol: 0.4 * near }); },
  hit: () => { burst({ dur: 0.14, f0: 1800, f1: 200, vol: 0.5 }); tone({ f: 880, f1: 1320, dur: 0.12, type: 'triangle', vol: 0.18, at: 0.02 }); },
  head: () => { burst({ dur: 0.14, f0: 1800, f1: 200, vol: 0.5 }); tone({ f: 1046, dur: 0.1, type: 'triangle', vol: 0.22 }); tone({ f: 1568, dur: 0.18, type: 'triangle', vol: 0.22, at: 0.08 }); },
  ouch: () => { burst({ dur: 0.18, f0: 900, f1: 150, vol: 0.6 }); tone({ f: 260, f1: 140, dur: 0.22, type: 'sawtooth', vol: 0.08 }); },
  ko: () => [523, 659, 784, 1046].forEach((f, i) => tone({ f, dur: 0.14, type: 'square', vol: 0.09, at: i * 0.08 })),
  out: () => [392, 330, 262].forEach((f, i) => tone({ f, f1: f * 0.97, dur: 0.22, type: 'triangle', vol: 0.18, at: i * 0.16 })),
  scoop: () => burst({ dur: 0.12, f0: 1200, f1: 500, q: 2, type: 'bandpass', vol: 0.35 }),
  made: () => tone({ f: 660, f1: 990, dur: 0.1, type: 'sine', vol: 0.15 }),
  step: () => burst({ dur: 0.06, f0: 1500, f1: 700, q: 1.5, type: 'bandpass', vol: 0.07 }),
  beep: (hi) => tone({ f: hi ? 1046 : 660, dur: hi ? 0.35 : 0.12, type: 'square', vol: 0.08 }),
  empty: () => tone({ f: 220, f1: 180, dur: 0.08, type: 'square', vol: 0.06 }),
  jump: () => { burst({ dur: 0.18, f0: 500, f1: 1500, type: 'bandpass', q: 1, vol: 0.22 }); tone({ f: 330, f1: 520, dur: 0.14, type: 'sine', vol: 0.06 }); },
  land: () => { burst({ dur: 0.12, f0: 900, f1: 200, vol: 0.35 }); burst({ dur: 0.06, f0: 300, f1: 90, vol: 0.3 }); },
  slide: () => burst({ dur: 0.6, f0: 2200, f1: 600, type: 'bandpass', q: 0.8, vol: 0.28 }),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ f, dur: 0.22, type: 'triangle', vol: 0.18, at: i * 0.12 })),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone({ f, dur: 0.3, type: 'triangle', vol: 0.16, at: i * 0.18 })),
};
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

// ---------- controls ----------
const input = { mx: 0, mz: 0, look: { x: 0, y: 0 }, throwDown: 0, scoopDown: 0, duck: false, keys: new Set() };
let stickId = null, stickO = { x: 0, y: 0 }, lookId = null, lookLast = null;
const LOOK_SPEED = 0.0052;
function onDown(e) {
  if (!playingScreen()) return;
  const t = e.target;
  if (t.closest && t.closest('button')) return;
  audio();
  if (e.clientX < window.innerWidth * 0.42 && stickId === null && e.pointerType !== 'mouse') {
    stickId = e.pointerId; stickO = { x: e.clientX, y: e.clientY };
    const s = $('stick'); s.style.left = `${e.clientX}px`; s.style.top = `${e.clientY}px`; s.classList.add('on');
    s.firstElementChild.style.transform = '';
  } else if (lookId === null) {
    lookId = e.pointerId; lookLast = { x: e.clientX, y: e.clientY };
    if (e.pointerType === 'mouse' && e.button === 0 && !qs.has('noMouseThrow')) startThrow();
  }
}
function onMove(e) {
  if (e.pointerId === stickId) {
    let dx = e.clientX - stickO.x, dy = e.clientY - stickO.y;
    const d = Math.hypot(dx, dy), max = 48;
    if (d > max) { dx *= max / d; dy *= max / d; }
    $('stick').firstElementChild.style.transform = `translate(${dx}px,${dy}px)`;
    input.mx = dx / max; input.mz = dy / max;
  } else if (e.pointerId === lookId) {
    input.look.x += e.clientX - lookLast.x; input.look.y += e.clientY - lookLast.y;
    lookLast = { x: e.clientX, y: e.clientY };
  } else if (document.pointerLockElement === canvas) {
    input.look.x += e.movementX; input.look.y += e.movementY;
  }
}
function onUp(e) {
  if (e.pointerId === stickId) { stickId = null; input.mx = input.mz = 0; $('stick').classList.remove('on'); }
  if (e.pointerId === lookId) { lookId = null; if (e.pointerType === 'mouse' && input.throwDown) releaseThrow(); }
}
window.addEventListener('pointerdown', onDown);
window.addEventListener('pointermove', onMove);
window.addEventListener('pointerup', onUp);
window.addEventListener('pointercancel', onUp);
window.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('touchstart', (e) => { if (playingScreen() && e.touches.length > 1) e.preventDefault(); }, { passive: false });

function holdButton(id, down, up) {
  const el = $(id), pressed = new Set();
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); pressed.add(e.pointerId); try { el.setPointerCapture(e.pointerId); } catch {} if (pressed.size === 1) down(); });
  const end = (e) => { if (!pressed.delete(e.pointerId)) return; if (pressed.size === 0) up(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
}
// THROW: hold to charge, drag your thumb on it to aim, let go to throw
{
  const el = $('throw');
  let id = null, lastX = 0, lastY = 0;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); audio();
    if (id !== null) return;
    id = e.pointerId; lastX = e.clientX; lastY = e.clientY;
    try { el.setPointerCapture(id); } catch {}
    startThrow();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    input.look.x += (e.clientX - lastX) * THROW_AIM; input.look.y += (e.clientY - lastY) * THROW_AIM;
    lastX = e.clientX; lastY = e.clientY;
  });
  const end = (e) => { if (e.pointerId !== id) return; id = null; releaseThrow(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
}
const THROW_AIM = 1.15;
const tapButton = (bid, f) => $(bid).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); audio(); f(); });
tapButton('jump', () => doJump());
tapButton('slideBtn', () => doSlide());
tapButton('view', () => { view = view === 3 ? 1 : 3; localStorage.setItem('bsnow_view', String(view)); $('view').textContent = view === 3 ? '1st' : '3rd'; });
holdButton('scoop', () => { input.scoopDown = performance.now(); }, () => { input.scoopDown = 0; });
$('duck').addEventListener('pointerdown', (e) => { e.preventDefault(); input.duck = !input.duck; $('duck').classList.toggle('on', input.duck); });
window.addEventListener('keydown', (e) => {
  if (!playingScreen() || e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (input.keys.has(k)) return;
  input.keys.add(k);
  if (k === 'f') startThrow();
  if (k === ' ') doJump();
  if (k === 'shift' || k === 'q') doSlide();
  if (k === 'v') $('view').dispatchEvent(new PointerEvent('pointerdown'));
  if (k === 'r' || k === 'e') input.scoopDown = performance.now();
  if (k === 'c' || k === 'control') { input.duck = !input.duck; $('duck').classList.toggle('on', input.duck); }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  input.keys.delete(k);
  if (k === 'f') releaseThrow();
  if (k === 'r' || k === 'e') input.scoopDown = 0;
});
canvas.addEventListener('dblclick', () => { if (playingScreen() && canvas.requestPointerLock) canvas.requestPointerLock(); });

// ---------- throwing ----------
let lastThrowAt = 0;
function startThrow() {
  if (!match || !match.me.alive) return;
  if (match.me.ammo <= 0) { sfx.empty(); flashEmpty(); return; }
  input.throwDown = performance.now();
}
// a quick tap is the short throw; holding longer throws farther
function charge() { return input.throwDown ? Math.min(1, Math.max(0, performance.now() - input.throwDown - 150) / (SNOW.chargeMs - 150)) : 0; }
// Where the crosshair points: the first wall, snow or player along the line from the camera (up to 40 m).
function aimPoint() {
  const p = me(), d = lookDir(p.yaw, p.pitch), c = camera.position;
  const others = [...match.players.values()].filter((q) => q.pid !== match.pid && q.alive);
  for (let t = 0.5; t <= 40; t += 0.25) {
    const x = c.x + d.x * t, y = c.y + d.y * t, z = c.z + d.z * t;
    if (y <= 0.05 || insideObstacle(x, y, z)) return { x, y: Math.max(0.05, y), z };
    for (const q of others) {
      const sh = bodyShape(q);
      if (y > sh.feet && y < sh.headY + BODY.headR && Math.hypot(x - q.x, z - q.z) < BODY.hitRadius) return { x, y, z };
    }
  }
  return { x: c.x + d.x * 40, y: c.y + d.y * 40, z: c.z + d.z * 40 };
}
// The throw goes where the crosshair points, if it can reach; holding longer throws harder (flatter and farther).
function throwVelocity(c) {
  const speed = SNOW.minSpeed + (SNOW.maxSpeed - SNOW.minSpeed) * c;
  const o = throwOrigin(), t = aimPoint();
  const v = aimAt(o, t, speed);
  if (v) return v;
  // too far for this throw: throw at the angle that goes farthest, toward the crosshair
  const yaw = Math.atan2(-(t.x - o.x), -(t.z - o.z)), d = lookDir(yaw, 0.68);
  return { x: d.x * speed, y: d.y * speed, z: d.z * speed };
}
function throwOrigin() {
  const p = me(), eye = (p.slide ? 0.75 : p.crouch ? BODY.crouchEye : BODY.eye) + (p.y || 0);
  const d = lookDir(p.yaw, p.pitch), right = { x: Math.cos(p.yaw), z: -Math.sin(p.yaw) };
  return { x: p.x + d.x * 0.35 + right.x * 0.22, y: eye - 0.12 + d.y * 0.35, z: p.z + d.z * 0.35 + right.z * 0.22 };
}
function releaseThrow() {
  if (!input.throwDown) return;
  const c = charge();
  input.throwDown = 0;
  hideArc();
  const r = match.throwBall(match.pid, throwOrigin(), throwVelocity(c));
  if (r.thrown) { sfx.throw(c); buzz(12); lastThrowAt = performance.now(); const a = avatars.get(match.pid); if (a) a.throwAt = performance.now(); }
  else if (r.why === 'empty') { sfx.empty(); flashEmpty(); }
  else if (r.why === 'cooldown') { input.throwDown = performance.now() - SNOW.chargeMs * c; setTimeout(() => input.throwDown && releaseThrow(), SNOW.throwMs); }
}
function doJump() { if (match && match.jump(match.pid)) { sfx.jump(); buzz(10); } }
function doSlide() {
  if (!match) return;
  const p = me();
  let mx = input.mx, mz = input.mz;
  if (input.keys.has('w')) mz -= 1; if (input.keys.has('s')) mz += 1; if (input.keys.has('a')) mx -= 1; if (input.keys.has('d')) mx += 1;
  if (Math.hypot(mx, mz) < 0.2) { mx = 0; mz = -1; } // no stick: slide forward
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
  if (match.slide(match.pid, fx * -mz + rx * mx, fz * -mz + rz * mx)) buzz(15);
}
function flashEmpty() { banner('Out of snowballs', 'Hold MAKE to make more', 1200); }

// ---------- HUD ----------
let bannerUntil = 0;
function banner(text, sub = '', ms = 1600) {
  $('banner').innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
  bannerUntil = performance.now() + ms;
}
function pop(text, cls = '') {
  const el = $('pop');
  el.className = ''; el.textContent = text; void el.offsetWidth; el.className = `go ${cls}`;
}
function hitMark() { const h = $('hitmark'); h.classList.add('on'); setTimeout(() => h.classList.remove('on'), 120); }
function showHitFrom(by) {
  const src = match.players.get(by), p = me();
  if (!src) return;
  const ang = Math.atan2(-(src.x - p.x), -(src.z - p.z)) - p.yaw; // 0 = in front, +: to my left
  const deg = -ang * 180 / Math.PI;
  const W = window.innerWidth, H = window.innerHeight;
  const rx = W / 2 - 60, ry = H / 2 - 60, a = -ang - Math.PI / 2;
  const el = document.createElement('div'); el.className = 'hitfrom';
  el.style.left = `${W / 2 + Math.cos(a) * rx}px`; el.style.top = `${H / 2 + Math.sin(a) * ry}px`;
  el.innerHTML = `<i style="--a:${deg}deg"></i>`;
  $('hitDirs').appendChild(el);
  setTimeout(() => el.remove(), 1200);
}
let frost = 0;
let lastHud = '';
function hud() {
  const m = match, p = me();
  if (performance.now() > bannerUntil) $('banner').innerHTML = '';
  if (m.state === 'countdown') {
    const n = Math.max(1, Math.ceil((m.startAt - m.now()) / 1000));
    if ($('banner').dataset.n !== String(n)) { $('banner').dataset.n = String(n); sfx.beep(false); }
    $('banner').innerHTML = `${n}<small>${m.practice ? 'Practice' : 'Get ready'}</small>`; bannerUntil = performance.now() + 300;
  }
  const t = Math.ceil(m.timeLeft() / 1000);
  const board = m.standings();
  const key = [p.hp, p.ammo, t, p.alive, board.map((b) => `${b.name}:${b.kos}:${m.players.get(b.pid)?.alive}`).join(',')].join('|');
  if (key !== lastHud) {
    lastHud = key;
    $('hpBar').style.width = `${(p.hp / SNOW.hp) * 100}%`;
    $('hpBar').classList.toggle('low', p.hp <= 40);
    $('hpNum').textContent = `${p.hp}`;
    $('balls').innerHTML = Array.from({ length: SNOW.maxBalls }, (_, i) => `<i class="${i < p.ammo ? '' : 'gone'}"></i>`).join('');
    $('throw').classList.toggle('empty', p.ammo <= 0);
    $('clock').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    $('mySplats').textContent = `${p.kos} ${p.kos === 1 ? 'splat' : 'splats'}`;
    $('board').innerHTML = board.map((b) => `<li class="${b.pid === m.pid ? 'me' : ''} ${m.players.get(b.pid)?.alive ? '' : 'down'}"><i style="background:#${b.color.toString(16).padStart(6, '0')}"></i>${esc(b.name)}<b>${b.kos}</b></li>`).join('');
  }
  // power ring and scoop ring
  const c = charge();
  $('powerRing').style.strokeDashoffset = String(106.8 * (1 - c));
  const sc = input.scoopDown && p.ammo < SNOW.maxBalls ? Math.min(1, (performance.now() - scoopFrom) / SNOW.scoopMs) : 0;
  $('scoopRing').style.strokeDashoffset = String(106.8 * (1 - sc));
  $('scoop').classList.toggle('on', !!input.scoopDown);
  // being splatted
  $('out').hidden = p.alive || m.state !== 'play';
  if (!p.alive) $('outIn').textContent = `Back in ${Math.max(1, Math.ceil(((p.respawnAt || m.now()) - m.now()) / 1000))}…`;
  frost = Math.max(0, frost - 0.016 * 0.6);
  $('frost').style.opacity = String(Math.min(0.95, frost + (p.hp <= 40 && p.alive ? 0.25 : 0)));
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- the game ----------
let match = null, bots = [], transport = null, mode = 'practice', code = '';
let view = Number(qs.get('view') || localStorage.getItem('bsnow_view') || 3); // 3 = see your own player, 1 = through your eyes
let shake = 0;
const me = () => match.me;
const playingScreen = () => match && !$('hud').hidden;
const pid = (() => { let p = sessionStorage.getItem('bsnow_pid'); if (!p) { p = Math.random().toString(36).slice(2, 8); sessionStorage.setItem('bsnow_pid', p); } return p; })();
$('name').value = localStorage.getItem('bsnow_name') || '';
const myName = () => ($('name').value.trim() || 'Test Player 1').slice(0, 16);

function show(id) { for (const s of ['home', 'lobby', 'end']) $(s).hidden = s !== id; $('hud').hidden = id !== 'hud'; resize(); }
function homeError(t) { $('homeErr').hidden = !t; $('homeErr').textContent = t || ''; }

async function begin(m, joinCode = '') {
  homeError('');
  localStorage.setItem('bsnow_name', $('name').value.trim());
  audio();
  mode = m;
  if (transport) try { transport.close(); } catch {}
  if (m === 'practice') {
    transport = loopback();
    match = new Match({ pid, name: myName(), practice: true, bots: 3, transport });
    bots = ['bot1', 'bot2', 'bot3'].map((b) => new Bot(b));
    match.startMatch();
    return;
  }
  code = joinCode || Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
  ['practice', 'host', 'join'].forEach((id) => ($(id).disabled = true));
  try {
    transport = qs.has('tabs') ? tabs(code) : await relay(code, pid, (st) => { $('netNote').textContent = st === 'online' ? '' : st === 'connecting' ? 'Connecting…' : 'Connection lost, trying again…'; });
  } catch (e) {
    report(e);
    ['practice', 'host', 'join'].forEach((id) => ($(id).disabled = false));
    homeError('Could not connect to the game server. Check your internet and try again.');
    return;
  } finally { ['practice', 'host', 'join'].forEach((id) => ($(id).disabled = false)); }
  bots = [];
  match = new Match({ pid, name: myName(), host: m === 'host', transport });
  $('lobbyCode').textContent = code;
  $('lobbyHint').innerHTML = m === 'host' ? 'Ask your friends to tap <b>Join a friend</b> and type this code.' : 'Waiting for the player who started the game…';
  show('lobby');
  renderLobby();
}
function renderLobby() {
  if (!match || $('lobby').hidden) return;
  const team = match.team();
  $('lobbyList').innerHTML = team.map((p) => `<li><i style="background:#${p.color.toString(16).padStart(6, '0')}"></i>${esc(p.name)}${p.pid === match.pid ? '<span>you</span>' : ''}</li>`).join('');
  const b = $('startMatch');
  b.hidden = !match.host;
  b.disabled = !match.canStart();
  b.textContent = match.canStart() ? `Start the snowball fight (${team.length} players)` : 'Waiting for a friend to join…';
  if (!match.host) $('lobbyHint').textContent = match.synced ? 'You\u2019re in! Waiting for the game to start…' : 'Looking for that game…';
}
$('practice').onclick = () => begin('practice');
$('host').onclick = () => begin('host');
$('join').onclick = () => {
  const c = $('code').value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  if (c.length !== 4) { homeError('Type the 4-letter code from your friend\u2019s screen.'); return; }
  begin('join', c);
};
$('startMatch').onclick = () => { match.startMatch(); };
$('leaveLobby').onclick = () => { if (transport) transport.close(); match = null; show('home'); };
$('leave').addEventListener('pointerdown', (e) => { e.stopPropagation(); if (confirmLeave()) { if (transport && mode !== 'practice') transport.close(); match = null; show('home'); } });
function confirmLeave() { return true; }
$('again').onclick = () => { if (mode === 'practice') begin('practice'); else begin('host'); };
$('home2').onclick = () => { if (transport) transport.close(); match = null; show('home'); };

function enterGame() {
  show('hud');
  myCoat.color.setHex(me().color);
  $('view').textContent = view === 3 ? '1st' : '3rd';
  input.duck = false; $('duck').classList.remove('on');
  hideArc();
  frost = 0;
}

let scoopFrom = 0, stepAcc = 0, myOutBy = '';
function events(evs) {
  for (const e of evs) {
    switch (e.type) {
      case 'player': case 'joined': renderLobby(); break;
      case 'full': show('home'); homeError('That game already has 4 players. Ask for a new code, or start your own.'); break;
      case 'countdown': enterGame(); banner('3', '', 400); break;
      case 'fight': banner('Snowball fight!', match.practice ? 'Splat the bots' : 'Splat your friends', 1500); sfx.beep(true); break;
      case 'thrown': { const a = avatars.get(e.pid); if (a) a.throwAt = performance.now(); const p = match.players.get(e.pid); if (p) { const d = Math.hypot(p.x - me().x, p.z - me().z); if (d < 18) sfx.throw(0.3); } break; }
      case 'splat': if (e.at) { splatFx(e.at); const d = Math.hypot(e.at.x - me().x, e.at.z - me().z); sfx.splat(Math.max(0.15, 1 - d / 25)); } break;
      case 'hit': {
        if (e.at) splatFx(e.at, true);
        const victim = match.players.get(e.victim), by = match.players.get(e.by);
        const va = avatars.get(e.victim); if (va) va.hit = 1;
        if (e.me) {
          sfx.ouch(); buzz(e.head ? [120, 50, 120] : 90); shake = e.head ? 0.5 : 0.3;
          frost = Math.min(1, frost + (e.head ? 0.7 : 0.4));
          if (e.head) { const f = $('faceSplat'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 60); }
          showHitFrom(e.by);
          if (e.ko) { sfx.out(); myOutBy = by?.name || 'someone'; $('outBy').textContent = `${myOutBy} got you`; input.throwDown = 0; hideArc(); }
          else banner(e.head ? 'Snow in the face!' : '', `${by?.name || 'Someone'} hit you  -${e.dmg}`, 900);
        } else if (e.mine) {
          hitMark();
          if (e.ko) { sfx.ko(); pop(`SPLAT! ${victim?.name || ''}`, 'ko'); }
          else if (e.head) { sfx.head(); pop(`HEADSHOT +${e.dmg}`, 'head'); }
          else { sfx.hit(); pop(`HIT +${e.dmg}`); }
        } else if (e.ko && victim && by) banner('', `${by.name} splatted ${victim.name}`, 1200);
        break;
      }
      case 'back': if (e.pid === match.pid) { banner('You\u2019re back!', 'Get them', 900); frost = 0; } break;
      case 'end': finish(e); break;
    }
  }
}
function finish(e) {
  const s = match.standings();
  const won = e.winner === match.pid, draw = e.draw;
  $('endTitle').textContent = draw ? 'It\u2019s a tie!' : won ? 'You win!' : `${esc(match.players.get(e.winner)?.name || 'Someone')} wins!`;
  $('endSub').textContent = `You splatted ${me().kos} and got splatted ${me().outs} ${me().outs === 1 ? 'time' : 'times'}.`;
  $('endList').innerHTML = s.map((b) => `<li><i style="background:#${b.color.toString(16).padStart(6, '0')}"></i>${esc(b.name)}<span>${b.kos} ${b.kos === 1 ? 'splat' : 'splats'} · out ${b.outs}</span></li>`).join('');
  $('again').textContent = mode === 'practice' ? 'Play again' : 'New game';
  if (won) sfx.win(); else sfx.lose();
  setTimeout(() => show('end'), 600);
  input.throwDown = 0; hideArc();
}

function controlMe(dt, rawDt = dt) {
  const p = me();
  // look
  p.yaw -= input.look.x * LOOK_SPEED;
  p.pitch = Math.max(-1.2, Math.min(1.25, p.pitch - input.look.y * LOOK_SPEED));
  input.look.x = input.look.y = 0;
  match.stepBody(match.pid, rawDt);
  if (!p.alive || match.state !== 'play') { p.crouch = false; return; }
  // make snowballs while holding MAKE (you crouch while you do it)
  const scooping = !!input.scoopDown && p.ammo < SNOW.maxBalls;
  if (scooping) {
    if (!scoopFrom) { scoopFrom = performance.now(); sfx.scoop(); }
    if (performance.now() - scoopFrom >= SNOW.scoopMs) { if (match.scoop(match.pid)) sfx.made(); scoopFrom = performance.now(); if (p.ammo < SNOW.maxBalls) sfx.scoop(); }
  } else scoopFrom = 0;
  p.crouch = input.duck || scooping;
  // move
  let mx = input.mx, mz = input.mz;
  if (input.keys.has('w') || input.keys.has('arrowup')) mz -= 1;
  if (input.keys.has('s') || input.keys.has('arrowdown')) mz += 1;
  if (input.keys.has('a') || input.keys.has('arrowleft')) mx -= 1;
  if (input.keys.has('d') || input.keys.has('arrowright')) mx += 1;
  const l = Math.hypot(mx, mz);
  if (l > 0.12 && !scooping && !p.slide) {
    if (l > 1) { mx /= l; mz /= l; }
    const sp = (p.crouch ? SNOW.crouchWalk : SNOW.walk) * dt;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    match.walk(match.pid, (fx * -mz + rx * mx) * sp, (fz * -mz + rz * mx) * sp);
    stepAcc += sp;
    if (stepAcc > 0.7) { stepAcc = 0; sfx.step(); }
  }
}

let eyeY = BODY.eye, last = performance.now(), bob = 0, camDist = 3.0;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(), rawDt = Math.min(0.3, (now - last) / 1000), dt = Math.min(0.05, rawDt);
  last = now;
  try {
    if (match) {
      if (!$('hud').hidden) controlMe(dt, rawDt);
      if (match.practice) bots.forEach((b) => b.update(match, rawDt));
      events(match.update());
      if (!$('lobby').hidden) renderLobby();
      if (!$('hud').hidden) {
        const p = me();
        eyeY += ((p.slide ? 0.75 : p.crouch ? BODY.crouchEye : BODY.eye) - eyeY) * Math.min(1, dt * 12);
        const moving = !p.slide && (Math.hypot(input.mx, input.mz) > 0.12 || ['w', 'a', 's', 'd'].some((k) => input.keys.has(k)));
        bob += moving ? dt * 9 : 0;
        shake = Math.max(0, shake - dt * 1.6);
        const sx = (Math.random() - 0.5) * shake * 0.12, sy = (Math.random() - 0.5) * shake * 0.12;
        const py = eyeY + (p.y || 0);
        if (view === 3) {
          // over the shoulder: behind and a little to the right, pulled in if a wall is in the way
          const pitch = p.alive ? p.pitch : -0.35;
          const d = lookDir(p.yaw, pitch), right = { x: Math.cos(p.yaw), z: -Math.sin(p.yaw) };
          const pivot = { x: p.x + right.x * 0.75, y: py + 0.3, z: p.z + right.z * 0.75 };
          let dist = p.alive ? 3.0 : 4;
          for (let tries = 0; tries < 12 && dist > 0.6; tries++) {
            const cx = pivot.x - d.x * dist, cy = pivot.y - d.y * dist, cz = pivot.z - d.z * dist;
            if (!insideObstacle(cx, cy, cz, 0.2) && cy > 0.25) break;
            dist -= 0.25;
          }
          camDist += (dist - camDist) * Math.min(1, dt * (dist < camDist ? 20 : 4));
          camera.position.set(pivot.x - d.x * camDist + sx, Math.max(0.3, pivot.y - d.y * camDist) + sy, pivot.z - d.z * camDist);
          camera.rotation.set(pitch, p.yaw, 0);
        } else {
          camera.position.set(p.x + sx, py + (moving ? Math.sin(bob) * 0.03 : 0) + sy, p.z);
          camera.rotation.set(p.alive ? p.pitch : -0.5, p.yaw, p.alive ? 0 : 0.35);
        }
        // run faster, see wider
        const fovT = (window.innerWidth > window.innerHeight ? 62 : 78) + (p.slide ? 8 : 0);
        camera.fov += (fovT - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
        // hand: wind up while charging, punch forward right after a throw
        const c = charge(), since = (now - lastThrowAt) / 1000;
        const fling = since < 0.25 ? Math.sin((since / 0.25) * Math.PI) : 0;
        hand.position.set(handRest.x - c * 0.05, handRest.y + c * 0.08 + (input.scoopDown ? -0.25 : 0), handRest.z + c * 0.18 - fling * 0.25);
        hand.rotation.set(c * 0.5 - fling * 0.6, 0, -c * 0.2);
        myBall.visible = p.ammo > 0 && since > 0.18;
        hand.visible = p.alive && view === 1;
        if (input.throwDown && p.alive) showArc(throwOrigin(), throwVelocity(c)); else hideArc();
        hud();
      }
      syncAvatars(dt);
      syncBalls();
    }
    stepFx(dt);
    if (quality < 2 || Math.floor(now / 50) % 2) stepSnow(dt, now / 1000);
    if (!$('hud').hidden) watchSpeed(dt);
    if (!match || $('hud').hidden) { // a slow look around the arena behind the menus
      hand.visible = false; hideArc();
      const a = now / 9000;
      camera.position.set(Math.cos(a) * 17, 6.5, Math.sin(a) * 17);
      camera.lookAt(0, 1, 0);
    }
    renderer.render(scene, camera);
  } catch (e) { report(e); }
}
show('home');
applyQuality();
requestAnimationFrame(frame);

// for the automated tests
window.__game = { get match() { return match; }, get quality() { return quality; }, get bots() { return bots; }, avatars, input, begin, releaseThrow, startThrow, VERSION, errors, renderer, camera };
