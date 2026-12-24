// Barkada Snowball Fight - the 3D snowy arena, controls, sounds and screens.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA, OBSTACLES, BODY, BALL, bodyShape, ballAt, lookDir, flyBall, rng, move, insideObstacle, aimAt, aimStraight, MAPS, setMap, setExtras, extrasKey, mapById, clearLine } from './world.js?v=12';
import { Match, SNOW, COLORS, TEAMS, POWERUPS, GEAR, SUPERS, packLoadout, MODES, MODE_IDS, FFA_TARGETS } from './rules.js?v=12';
import { CATEGORIES, ITEMS, item, wallet, EARN, randomLoadout, tryOwnerCode, LEVEL_ITEMS, claimLevelItems, nextLevelItem } from './store.js?v=12';
import { Bot } from './bots.js?v=12';
import { makeProgress, DAILY_GIFTS, xpForLevel as xpNeed } from './progress.js?v=12';
import { buildCharacter, animate } from './character.js?v=12';
import { CHARACTERS, charIndex, makeCharacter, animateCharacter, stickSnow, preloadAll, setVersion, setOutline, OUTLINE, dressCharacter, buildGear, animateGear } from './characters.js?v=12';
import { loopback, relay, tabs } from './net.js?v=12';
import { makeMusic } from './music.js?v=12';
const progress = makeProgress(); // daily gift, challenges, levels and badges (saved in this browser)

const VERSION = 12;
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
const SKY = 0xc9e2f5;
scene.fog = new THREE.Fog(SKY, 30, 95);
// a soft sky: deep blue overhead, pale near the snowy hills, warm near the sun
{
  const g = new THREE.SphereGeometry(160, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: new THREE.Vector3(-14, 22, 10).normalize() }, cTop: { value: new THREE.Color(0x5294e0) }, cMid: { value: new THREE.Color(0xb8d9f5) }, cLow: { value: new THREE.Color(0xdbebfa) }, sunK: { value: 1 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 sunDir; uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cLow; uniform float sunK;
      void main(){
        float h = clamp(vP.y, -0.1, 1.0);
        vec3 top = cTop, mid = cMid, low = cLow;
        vec3 c = mix(low, mid, smoothstep(0.0, 0.18, h));
        c = mix(c, top, smoothstep(0.18, 0.85, h));
        float s = max(dot(vP, sunDir), 0.0);
        c += vec3(1.0,0.86,0.62) * (pow(s, 24.0) * 0.55 + pow(s, 400.0) * 1.2) * sunK;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(g, m);
  sky.renderOrder = -1;
  scene.add(sky);
  scene.userData.sky = sky;
}
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);
camera.rotation.order = 'YXZ';
scene.add(camera);
const hemi = new THREE.HemisphereLight(0xeaf6ff, 0x9fb7c9, 1.7);
scene.add(hemi);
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
  OUTLINE.res.value.set(w, h); OUTLINE.px.value = 3;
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
// a soft snow texture with little sparkles, made in code
function snowTexture(size = 256, blocks = false) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d');
  x.fillStyle = '#f2f7fc'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const r = Math.random() * 9 + 2, px = Math.random() * size, py = Math.random() * size;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    const shade = Math.random() < 0.5 ? '210,225,240' : '255,255,255';
    g.addColorStop(0, `rgba(${shade},${0.18 + Math.random() * 0.2})`); g.addColorStop(1, `rgba(${shade},0)`);
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
  }
  for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(255,255,255,${0.6 + Math.random() * 0.4})`; x.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5); }
  if (blocks) {
    x.strokeStyle = 'rgba(150,180,205,.55)'; x.lineWidth = 3;
    for (let r = 0; r < 4; r++) { const y = (r * size) / 4; x.beginPath(); x.moveTo(0, y); x.lineTo(size, y); x.stroke();
      for (let k = 0; k < 3; k++) { const bx = ((k + (r % 2) * 0.5) * size) / 3; x.beginPath(); x.moveTo(bx, y); x.lineTo(bx, y + size / 4); x.stroke(); } }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
{
  const gt = snowTexture(256); gt.repeat.set(40, 40);
  mat.snow.map = gt; mat.snow.color.set(0xffffff);
  const wt = snowTexture(256, true); wt.repeat.set(1, 1);
  mat.wall.map = wt; mat.wall.color.set(0xf4f9ff);
  mat.ice.color.set(0xa9d6f2); mat.ice.roughness = 0.25; mat.ice.metalness = 0.1;
}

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
function mergeStatic(root, target = scene) {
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
    target.add(merged);
    geos.forEach((g) => g.dispose());
  }
}

// ---------- the maps: pieces, looks and switching ----------
Object.assign(mat, {
  stone: new THREE.MeshStandardMaterial({ color: 0x8e96a3, roughness: 0.95 }),
  stoneDark: new THREE.MeshStandardMaterial({ color: 0x6d7482, roughness: 0.95 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.95 }),
  roofRed: new THREE.MeshStandardMaterial({ color: 0xa8443a, roughness: 0.8 }),
  windowGlow: new THREE.MeshStandardMaterial({ color: 0xffd58a, emissive: 0xffb347, emissiveIntensity: 1.5 }),
  caneRed: new THREE.MeshStandardMaterial({ color: 0xe2283a, roughness: 0.45 }),
  caneWhite: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }),
  ginger: new THREE.MeshStandardMaterial({ color: 0xb06a33, roughness: 0.85 }),
  icing: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }),
  gum: [0xff5fa2, 0x5fd3ff, 0x8be36b, 0xffd23f, 0xb38bff].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 })),
  lake: new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.08, metalness: 0.25 }),
  flag: new THREE.MeshStandardMaterial({ color: 0x2f7de1, roughness: 0.8, side: THREE.DoubleSide }),
});
const box = (w, h, d, m, x, y, z, r = 0.06) => { const k = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m); k.position.set(x, y, z); return shadowy(k); };
function buildBlocks(ob, m, rows) { // stacked blocks, like the snow walls but in any material
  const g = new THREE.Group();
  const long = Math.max(ob.w, ob.d), alongX = ob.w >= ob.d, thick = Math.min(ob.w, ob.d), bh = ob.h / rows;
  for (let r = 0; r < rows; r++) {
    const n = Math.max(1, Math.round(long / 1.1)), bl = long / n, off = r % 2 ? bl / 2 : 0;
    for (let i = 0; i < n + (r % 2 ? 1 : 0); i++) {
      let a = -long / 2 + i * bl - off, b2 = a + bl;
      a = Math.max(a, -long / 2); b2 = Math.min(b2, long / 2);
      if (b2 - a < 0.15) continue;
      const c = (a + b2) / 2;
      g.add(box(alongX ? b2 - a - 0.04 : thick, bh - 0.04, alongX ? thick : b2 - a - 0.04, (r + i) % 3 ? m : (m === mat.stone ? mat.stoneDark : m), alongX ? c : 0, bh * r + bh / 2, alongX ? 0 : c, 0.05));
    }
  }
  return g;
}
function buildPiece(ob) {
  let g;
  switch (ob.look) {
    case 'tree': return buildTree(ob);
    case 'snowman': return buildSnowman(ob);
    case 'guard': { // the snowman to protect in Snowman Defense: big, with a red scarf
      const g2 = buildSnowman(ob); g2.scale.setScalar(1.45); g2.rotation.y = 0;
      const sc = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.08, 8, 20), new THREE.MeshStandardMaterial({ color: 0xe2283a, roughness: 0.8 }));
      sc.rotation.x = Math.PI / 2; sc.position.y = 1.5; g2.add(sc);
      return g2;
    }
    case 'wall': case 'tall': return buildWall(ob);
    case 'castle': case 'stone': {
      g = buildBlocks(ob, mat.stone, ob.look === 'castle' ? 4 : 2);
      if (ob.look === 'castle') { // battlements on top
        const long = Math.max(ob.w, ob.d), alongX = ob.w >= ob.d, n = Math.floor(long / 0.9);
        for (let i = 0; i < n; i += 2) { const c = -long / 2 + 0.45 + i * 0.9; g.add(box(alongX ? 0.6 : Math.min(ob.w, ob.d), 0.45, alongX ? Math.min(ob.w, ob.d) : 0.6, mat.stone, alongX ? c : 0, ob.h + 0.22, alongX ? 0 : c)); }
      }
      g.add(box(ob.w + 0.08, 0.12, ob.d + 0.08, mat.snow, 0, ob.h + (ob.look === 'castle' ? 0.48 : 0.02), 0));
      break;
    }
    case 'log': {
      g = new THREE.Group();
      const long = Math.max(ob.w, ob.d), alongX = ob.w >= ob.d;
      for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, long, 10), i % 2 ? mat.woodDark : mat.wood); l.rotation.set(alongX ? 0 : Math.PI / 2, 0, alongX ? Math.PI / 2 : 0); l.position.y = 0.17 + i * 0.3; g.add(shadowy(l)); }
      g.add(box(alongX ? long : 0.36, 0.1, alongX ? 0.36 : long, mat.snow, 0, ob.h + 0.03, 0));
      break;
    }
    case 'fence': {
      g = new THREE.Group();
      const long = Math.max(ob.w, ob.d), alongX = ob.w >= ob.d;
      for (let i = 0; i <= Math.round(long / 0.6); i++) { const c = -long / 2 + i * (long / Math.round(long / 0.6)); g.add(box(0.12, ob.h, 0.12, mat.wood, alongX ? c : 0, ob.h / 2, alongX ? 0 : c, 0.03)); }
      for (const y of [0.35, 0.75]) g.add(box(alongX ? long : 0.08, 0.1, alongX ? 0.08 : long, mat.woodDark, 0, y, 0, 0.03));
      break;
    }
    case 'house': {
      g = new THREE.Group();
      const wallH = ob.h - 1.1;
      g.add(box(ob.w, wallH, ob.d, mat.wood, 0, wallH / 2, 0));
      const alongX = ob.w >= ob.d, span = alongX ? ob.d : ob.w, long = (alongX ? ob.w : ob.d) + 0.4;
      for (const s of [-1, 1]) {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(alongX ? long : span * 0.62, 0.14, alongX ? span * 0.62 : long), mat.roofRed);
        roof.position.set(alongX ? 0 : s * span * 0.24, wallH + 0.55, alongX ? s * span * 0.24 : 0);
        roof.rotation.set(alongX ? s * 0.72 : 0, 0, alongX ? 0 : -s * 0.72);
        g.add(shadowy(roof));
        const snow = roof.clone(); snow.material = mat.snow; snow.scale.set(alongX ? 1 : 0.85, 0.9, alongX ? 0.85 : 1); snow.position.y += 0.1; g.add(snow);
      }
      for (const s of [-1, 1]) for (const k of [-0.25, 0.25]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), mat.windowGlow);
        if (alongX) { w.position.set(k * ob.w, wallH * 0.55, s * (ob.d / 2 + 0.01)); w.rotation.y = s > 0 ? 0 : Math.PI; } else { w.position.set(s * (ob.w / 2 + 0.01), wallH * 0.55, k * ob.d); w.rotation.y = s * Math.PI / 2; }
        g.add(w);
      }
      break;
    }
    case 'ginger': {
      g = new THREE.Group();
      g.add(box(ob.w, ob.h, ob.d, mat.ginger, 0, ob.h / 2, 0, 0.12));
      g.add(box(ob.w + 0.06, 0.14, ob.d + 0.06, mat.icing, 0, ob.h, 0, 0.06));
      const long = Math.max(ob.w, ob.d), alongX = ob.w >= ob.d;
      for (let i = 0; i < Math.round(long / 0.7); i++) for (const s of [-1, 1]) { const c = -long / 2 + 0.35 + i * 0.7; const dot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat.gum[i % 5]); dot.position.set(alongX ? c : s * (ob.w / 2 + 0.03), ob.h * 0.5, alongX ? s * (ob.d / 2 + 0.03) : c); g.add(dot); }
      break;
    }
    case 'pillar': {
      g = new THREE.Group();
      const c = new THREE.Mesh(new THREE.CylinderGeometry(ob.r * 0.85, ob.r, ob.h, 8), mat.ice); c.position.y = ob.h / 2; g.add(shadowy(c));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(ob.r * 1.05, ob.r * 0.9, 0.2, 8), mat.snow); cap.position.y = ob.h + 0.05; g.add(shadowy(cap));
      break;
    }
    case 'rock': {
      g = new THREE.Group();
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(ob.r, 0), mat.rock); r.scale.set(1.1, ob.h / ob.r / 1.6, 1); r.position.y = ob.h * 0.42; r.rotation.y = R() * 3; g.add(shadowy(r));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(ob.r * 0.75, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat.snow); cap.position.y = ob.h * 0.72; cap.scale.y = 0.45; g.add(cap);
      break;
    }
    case 'tower': {
      g = new THREE.Group();
      const c = new THREE.Mesh(new THREE.CylinderGeometry(ob.r, ob.r * 1.08, ob.h, 14), mat.stone); c.position.y = ob.h / 2; g.add(shadowy(c));
      const roof = new THREE.Mesh(new THREE.ConeGeometry(ob.r * 1.3, 2, 14), mat.roofRed); roof.position.y = ob.h + 1; g.add(shadowy(roof));
      const snow = new THREE.Mesh(new THREE.ConeGeometry(ob.r * 0.8, 1.1, 14), mat.snow); snow.position.y = ob.h + 1.5; g.add(snow);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), mat.woodDark); pole.position.y = ob.h + 2.5; g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4), mat.flag); flag.position.set(0.36, ob.h + 2.9, 0); g.add(flag);
      for (let i = 0; i < 4; i++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.55), mat.windowGlow); const a = (i / 4) * Math.PI * 2 + 0.4; w.position.set(Math.cos(a) * (ob.r + 0.03), ob.h * 0.65, Math.sin(a) * (ob.r + 0.03)); w.rotation.y = Math.PI / 2 - a; g.add(w); }
      break;
    }
    case 'cane': {
      g = new THREE.Group();
      const n = 8, seg = ob.h / n;
      for (let i = 0; i < n; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(ob.r, ob.r, seg, 12), i % 2 ? mat.caneWhite : mat.caneRed); c.position.y = seg * i + seg / 2; c.rotation.y = i * 0.4; g.add(shadowy(c)); }
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.5, ob.r, 10, 16, Math.PI), mat.caneRed); hook.position.set(0.5, ob.h, 0); g.add(shadowy(hook));
      g.rotation.y = R() * Math.PI * 2;
      break;
    }
    case 'gumdrop': {
      g = new THREE.Group();
      const d = new THREE.Mesh(new THREE.SphereGeometry(ob.r, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat.gum[Math.floor(R() * 5)]); d.scale.y = ob.h / ob.r; g.add(shadowy(d));
      break;
    }
    case 'bigtree': {
      g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.4, 10), mat.bark); trunk.position.y = 0.7; g.add(shadowy(trunk));
      for (let i = 0; i < 4; i++) { const r = 2.6 - i * 0.55, h = 2.2; const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 12), mat.pine); c.position.y = 1.4 + i * 1.3 + h / 2; g.add(shadowy(c)); const sc = new THREE.Mesh(new THREE.ConeGeometry(r * 0.6, h * 0.45, 12), mat.pineSnow); sc.position.y = 1.4 + i * 1.3 + h * 0.8; g.add(sc); }
      const colors = [0xff4d4d, 0xffd84d, 0x4dd2ff, 0x7dff6a, 0xff7ae0];
      for (let i = 0; i < 40; i++) { const h = R(), y = 1.6 + h * 5, rr = (2.5 - h * 2.2) * 0.95, a = R() * Math.PI * 2; const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: colors[i % 5] })); b.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr); g.add(b); }
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.4), new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffcc00, emissiveIntensity: 1.5 })); star.position.y = 7.3; g.add(star);
      break;
    }
    default: return buildWall(ob);
  }
  g.position.set(ob.x, 0, ob.z);
  return g;
}
// The frozen lake, the stars at night, and switching the whole look of the arena.
const lakeDisk = new THREE.Mesh(new THREE.CircleGeometry(7.2, 48).rotateX(-Math.PI / 2), mat.lake);
lakeDisk.position.y = 0.012; lakeDisk.receiveShadow = true; lakeDisk.visible = false; scene.add(lakeDisk);
const stars = (() => {
  const n = 500, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = 0.12 + Math.random() * 1.35; pos.set([Math.cos(a) * Math.cos(e) * 150, Math.sin(e) * 150, Math.sin(a) * Math.cos(e) * 150], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false }));
  p.visible = false; scene.add(p); return p;
})();
let arenaGroup = null, arenaMap = '', baseHemi = 1.7;
function buildArena(id, forGame = false) {
  if (!forGame) setExtras([]); // the menus show the plain map
  const map = setMap(id);
  if (arenaGroup) { scene.remove(arenaGroup); arenaGroup.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
  arenaGroup = new THREE.Group();
  const pieces = new THREE.Group();
  for (const ob of OBSTACLES) pieces.add(buildPiece(ob));
  mergeStatic(pieces, arenaGroup);
  scene.add(arenaGroup);
  arenaMap = map.id + extrasKey();
  const L = map.look;
  const sky = scene.userData.sky.material.uniforms;
  sky.cTop.value.setHex(L.sky[0]); sky.cMid.value.setHex(L.sky[1]); sky.cLow.value.setHex(L.sky[2]); sky.sunK.value = L.night ? 0 : 1;
  scene.fog.color.setHex(L.fog); scene.fog.near = L.fogNear || 30; scene.fog.far = L.fogFar || 95;
  baseHemi = 1.7 * L.light; hemi.intensity = baseHemi; sun.intensity = 2.2 * L.light * (L.night ? 0.8 : 1); sun.color.setHex(L.sun);
  mat.snow.color.setHex(L.ground);
  lakeDisk.visible = !!L.lake; stars.visible = !!L.night;
  mat.windowGlow.emissiveIntensity = L.night ? 2.4 : 1.5;
  placeShowcase();
}

// ---------- decorations around the arena ----------
{
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a4b2a, roughness: 0.9 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x4e2f1a, roughness: 0.95 });
  const roofSnow = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffd58a, emissive: 0xffb347, emissiveIntensity: 1.6 });
  const cabin = (x, z, ry) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), wood); body.position.y = 1.5; g.add(shadowy(body));
    { const logs = []; for (let i = 0; i < 6; i++) { const lg = new THREE.CylinderGeometry(0.13, 0.13, 5.1, 8); lg.rotateZ(Math.PI / 2); lg.translate(0, 0.25 + i * 0.5, 2.02); logs.push(lg); } g.add(new THREE.Mesh(mergeGeometries(logs), darkWood)); }
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 3.6, 2.2, 4, 1), roofSnow); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.85); roof.position.y = 4.1; g.add(shadowy(roof));
    for (const wx of [-1.3, 1.3]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.8), glow); w.position.set(wx, 1.7, 2.16); g.add(w); }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.7), darkWood); door.position.set(0, 0.85, 2.16); g.add(door);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.6, 0.6), new THREE.MeshStandardMaterial({ color: 0x8c5a4a, roughness: 1 })); chimney.position.set(1.4, 4.6, -0.6); g.add(chimney);
    g.position.set(x, 0, z); g.rotation.y = ry;
    scene.add(g);
  };
  cabin(-27, -6, Math.PI / 2); cabin(27, 8, -Math.PI / 2); cabin(6, -28, 0); cabin(-8, 28, Math.PI);
  // a big tree with coloured lights and a star, outside the north fence
  const big = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 2, 10), mat.bark); trunk.position.y = 1; big.add(shadowy(trunk));
  for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(3.2 - i * 0.55, 2.6, 12), mat.pine); c.position.y = 2.6 + i * 1.6; big.add(shadowy(c)); const sc = new THREE.Mesh(new THREE.ConeGeometry((3.2 - i * 0.55) * 0.6, 1.1, 12), mat.pineSnow); sc.position.y = 3.4 + i * 1.6; big.add(sc); }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffcc00, emissiveIntensity: 1.5 })); star.position.y = 11.2; big.add(star);
  const bulbColors = [0xff4d4d, 0xffd84d, 0x4dd2ff, 0x7dff6a, 0xff7ae0];
  const bulbGeo = new THREE.SphereGeometry(0.11, 8, 6);
  const bulbs = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), 70);
  for (let i = 0; i < 70; i++) {
    const h = Math.random(), y = 2.2 + h * 8.2, r = (3.1 - h * 2.8) * 0.95, a = Math.random() * Math.PI * 2;
    bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r));
    bulbs.setColorAt(i, new THREE.Color(bulbColors[i % bulbColors.length]).multiplyScalar(1.3));
  }
  big.add(bulbs);
  big.position.set(7, 0, -26.5);
  scene.add(big);
  scene.userData.star = star;
  // string lights along the fences
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2 }), 240);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  let n = 0;
  for (let i = 0; i < 60; i++) for (const [x, z] of [[-ARENA - 0.6 + (i / 59) * (2 * ARENA + 1.2), -ARENA - 0.6], [-ARENA - 0.6 + (i / 59) * (2 * ARENA + 1.2), ARENA + 0.6], [-ARENA - 0.6, -ARENA + (i / 59) * 2 * ARENA], [ARENA + 0.6, -ARENA + (i / 59) * 2 * ARENA]]) {
    const sag = Math.abs(Math.sin((i / 59) * Math.PI * 20)) * 0.12;
    m4.makeTranslation(x, 1.38 - sag, z); lights.setMatrixAt(n, m4); lights.setColorAt(n, col.setHex(bulbColors[n % bulbColors.length])); n++;
  }
  scene.add(lights);
  // lamp posts at the four corners, with a warm glow
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,220,150,.9)'); g.addColorStop(1, 'rgba(255,200,120,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  for (const [x, z] of [[-ARENA - 1.5, -ARENA - 1.5], [ARENA + 1.5, -ARENA - 1.5], [-ARENA - 1.5, ARENA + 1.5], [ARENA + 1.5, ARENA + 1.5]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4, 8), new THREE.MeshStandardMaterial({ color: 0x2b2f38, roughness: 0.5, metalness: 0.4 })); pole.position.set(x, 2, z); scene.add(shadowy(pole));
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), glow); lamp.position.set(x, 4.1, z); scene.add(lamp);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.set(3, 3, 1); halo.position.set(x, 4.1, z); scene.add(halo);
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
const ALLY = 0x2ee87e, ENEMY = 0xff2d46; // green outline = your team, red outline = the other team
function nameTag(text, color, rel = '') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.font = '800 34px "Baloo 2", system-ui, sans-serif';
  const w = Math.min(240, x.measureText(text).width + 30);
  x.fillStyle = rel === 'ally' ? 'rgba(18,140,75,.82)' : rel === 'enemy' ? 'rgba(200,24,48,.85)' : 'rgba(16,40,64,.6)';
  x.beginPath(); x.roundRect((256 - w) / 2, 8, w, 46, 20); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 3; x.stroke();
  x.fillStyle = '#' + color.toString(16).padStart(6, '0'); x.beginPath(); x.arc((256 - w) / 2 + 16, 31, 7, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128 + 6, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true, sizeAttenuation: false }));
  s.scale.set(0.26, 0.065, 1); // a fixed size on screen, so names stay readable far away
  s.renderOrder = 10;
  return s;
}
const avatars = new Map();
function dressAvatar(a, p) {
  if (!a.ch) return;
  const key = packLoadout(p.ld);
  if (a.ldKey === key) return;
  a.ldKey = key;
  dressCharacter(a.ch, p.ld);
  a.ch.ball.material = p.ld?.ball && p.ld.ball !== 'classic' ? (ballLooks[p.ld.ball] || ballLooks.classic)() : a.ch.ball.material;
}
const relOf = (p) => (!match || p.pid === match.pid ? '' : match.foes(match.me, p) ? 'enemy' : 'ally');
let allyArrowTex = null;
function allyArrow() {
  if (allyArrowTex) return allyArrowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#2ee87e'; x.strokeStyle = '#ffffff'; x.lineWidth = 5; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(10, 14); x.lineTo(54, 14); x.lineTo(32, 52); x.closePath(); x.stroke(); x.fill();
  return (allyArrowTex = new THREE.CanvasTexture(c));
}
const ringGeo = new THREE.RingGeometry(0.42, 0.55, 28);
function buildAvatar(p) {
  const rig = buildCharacter(p.color);
  const g = new THREE.Group();
  g.add(rig.root);
  const rel = relOf(p);
  const tag = nameTag(p.big > 1 ? 'Giant Yeti' : p.name, p.color, rel); tag.position.y = 2.05; g.add(tag);
  // a small arrow over teammates' heads that shows through walls, so you always know where your team is
  const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: allyArrow(), depthTest: false, transparent: true }));
  mark.material.sizeAttenuation = false; mark.scale.set(0.035, 0.035, 1); mark.position.y = 2.45; mark.renderOrder = 11; g.add(mark);
  // a team-coloured ring on the snow under each player
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: rel === 'enemy' ? ENEMY : ALLY, transparent: true, opacity: 0.8, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
  scene.add(g);
  const a = { g, rig, ring, tag, mark, rel, big: p.big > 1, name: p.name, color: p.color, char: p.char, ch: null, shown: { x: p.x, z: p.z, y: p.y || 0, yaw: p.yaw }, speed: 0, back: false, throwAt: -1e9, hit: 0, dead: 0, stepAcc: 0, wasAir: false, wasSlide: false };
  makeCharacter(p.char || 'knight', p.color).then((ch) => {
    if (avatars.get(p.pid) !== a) return;
    g.remove(rig.root); g.add(ch.holder); a.ch = ch;
    dressAvatar(a, match.players.get(p.pid) || p);
    if (a.rel) setOutline(ch, a.rel === 'ally' ? ALLY : ENEMY);
  }).catch((e) => console.warn('character did not load; keeping the simple one', e));
  return a;
}
// what each avatar is doing, for its animation
function avatarState(p, a, dt, mine) {
  return {
    speed: a.speed, air: (p.y || 0) > 0.03, vy: p.vy || 0, slide: !!p.slide, crouch: !!p.crouch,
    scoop: mine ? !!input.scoopDown && p.ammo < match.maxBalls(p) : false,
    charge: mine && input.throwDown ? Math.max(0.05, charge()) : 0,
    sinceThrow: (performance.now() - a.throwAt) / 1000, hit: a.hit, dead: a.dead, t: performance.now() / 1000,
    hasBall: (p.ammo ?? 1) > 0, back: a.back,
    cheer: match.state === 'over' && match.result && !match.result.draw && match.result.winTeam === p.team,
    sad: match.state === 'over' && match.result && !match.result.draw && match.result.winTeam !== p.team,
  };
}
function syncAvatars(dt) {
  for (const p of match.players.values()) {
    const mine = p.pid === match.pid;
    let a = avatars.get(p.pid);
    if (!a || a.name !== p.name || a.color !== p.color || a.char !== p.char || a.big !== p.big > 1 || a.rel !== relOf(p)) { if (a) scene.remove(a.g); a = buildAvatar(p); avatars.set(p.pid, a); }
    a.mark.visible = a.rel === 'ally' && p.alive;
    dressAvatar(a, p);
    // a glowing ring for a power-up, and a bubble for a shield
    const kinds = Object.keys(POWERUPS).filter((k) => POWERUPS[k].ms && match.boosted(p, k));
    if (!a.aura) {
      a.aura = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 32), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
      a.aura.rotation.x = -Math.PI / 2; a.aura.position.y = 0.04; a.g.add(a.aura);
      a.bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: POWERUPS.shield.color, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
      a.bubble.scale.set(0.75, 1.05, 0.75); a.bubble.position.y = 0.95; a.g.add(a.bubble);
    }
    if (!a.ice) { a.ice = new THREE.Mesh(frozenGeo, frozenMat); a.ice.position.y = 0.42; a.g.add(a.ice); }
    a.ice.visible = p.alive && match.slowed(p) && !(mine && view === 1);
    // a flame over anyone with 3 or more splats in a row (ending it pays extra)
    const hot = p.alive && p.streak >= 3 ? p.streak : 0;
    if (a.hot !== hot) {
      a.hot = hot;
      if (a.fire) { a.g.remove(a.fire); a.fire.material.map.dispose(); a.fire.material.dispose(); a.fire = null; }
      if (hot) { a.fire = textSprite(`🔥${hot}`, '#ffd23f', 0.7); a.fire.position.y = 2.75; a.g.add(a.fire); }
    }
    if (a.fire) a.fire.visible = !(mine && view === 1);
    a.g.scale.setScalar(p.big || 1);
    a.aura.visible = p.alive && kinds.length > 0;
    if (a.aura.visible) { const k = kinds[Math.floor(performance.now() / 700) % kinds.length]; a.aura.material.color.setHex(POWERUPS[k].color); a.aura.scale.setScalar(1 + Math.sin(performance.now() / 150) * 0.1); }
    a.bubble.visible = p.alive && kinds.includes('shield') && !(mine && view === 1);
    const fresh = p.local || match.clock() - p.seen < 8000;
    a.g.visible = fresh && !p.gone && (!mine || view === 3) && (p.alive || a.dead < 2.5);
    a.tag.visible = !mine && p.alive;
    // glide toward the latest position (my own and bots' are exact)
    const k = p.local ? 1 : Math.min(1, dt * 12);
    const px = a.shown.x, pz = a.shown.z;
    a.shown.x += (p.x - a.shown.x) * k; a.shown.z += (p.z - a.shown.z) * k; a.shown.y += ((p.y || 0) - a.shown.y) * (p.local ? 1 : Math.min(1, dt * 15));
    let dy = p.yaw - a.shown.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); a.shown.yaw += dy * (p.local ? 1 : Math.min(1, dt * 12));
    const mvx = a.shown.x - px, mvz = a.shown.z - pz;
    const sp = dt > 0 ? Math.hypot(mvx, mvz) / dt : 0;
    a.speed += (Math.min(9, sp) - a.speed) * Math.min(1, dt * 10);
    if (sp > 0.3) a.back = mvx * -Math.sin(a.shown.yaw) + mvz * -Math.cos(a.shown.yaw) < -0.3 * Math.hypot(mvx, mvz);
    a.g.position.set(a.shown.x, a.shown.y, a.shown.z);
    a.g.rotation.y = a.shown.yaw;
    a.hit = Math.max(0, a.hit - dt * 3);
    a.dead = p.alive ? 0 : a.dead + dt * 1.6;
    const st = avatarState(p, a, dt, mine);
    if (a.ch) animateCharacter(a.ch, st, dt); else animate(a.rig, st, dt);
    a.ring.visible = p.alive;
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
const frozenGeo = new THREE.IcosahedronGeometry(0.62, 0);
const frozenMat = new THREE.MeshBasicMaterial({ color: 0x8fe0ff, transparent: true, opacity: 0.42, depthWrite: false });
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
let fpGearId = 'hands', fpGear = null, fpPinch = null, fpDraw = 0, slingCam = 0;
function setFpGear(id) {
  if (id === fpGearId) return;
  fpGearId = id;
  if (fpGear) hand.remove(fpGear);
  hand.scale.setScalar(1);
  fpGear = null;
  if (id !== 'hands') { fpGear = buildGear(id); fpGear.scale.setScalar(0.16); fpGear.rotation.set(-0.15, Math.PI, 0); fpGear.position.set(0, -0.02, 0.02); hand.add(fpGear); }
  if (id === 'sling') { // the front mitten holds the frame; a second mitten pinches the pouch and draws it back
    fpGear.scale.setScalar(0.3); fpGear.rotation.set(0, Math.PI, -0.1); fpGear.position.set(0, -0.03, 0);
    fpPinch = new THREE.Mesh(mitten.geometry, myCoat); fpPinch.scale.set(0.8 / 0.3, 0.7 / 0.3, 0.9 / 0.3); fpGear.add(fpPinch);
  } else fpPinch = null;
  if (id === 'shovel') { fpGear.scale.setScalar(0.26); fpGear.rotation.set(-0.5, 0, 0.25); fpGear.position.set(0, 0.03, -0.02); }
  sleeve.visible = id !== 'sling';
  myBall.visible = id === 'hands';
}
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
// A big snowy hit: chunks flying, a white puff ring, the damage number floating up, and stars for a head hit.
const ringFxGeo = new THREE.RingGeometry(0.2, 0.42, 24);
function textSprite(text, color, size = 1) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const x = c.getContext('2d');
  x.font = '900 64px "Baloo 2", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 10; x.strokeStyle = 'rgba(20,50,90,.85)'; x.strokeText(text, 128, 50);
  x.fillStyle = color; x.fillText(text, 128, 50);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  s.scale.set(1.6 * size, 0.6 * size, 1); s.renderOrder = 12;
  return s;
}
function splatStyle(fx, at, ko) {
  const n = ko ? 40 : 18;
  if (fx === 'confetti') for (let i = 0; i < n; i++) { const c = [0xff4d6d, 0xffd23f, 0x4dd2ff, 0x7dff6a, 0xb38bff][i % 5]; const m = new THREE.Mesh(confettiGeo, sparkMat(c)); m.position.set(at.x, at.y, at.z); const a = Math.random() * 6.3, sp = 1 + Math.random() * (ko ? 4 : 2.5); puffs.push({ m, slow: true, v: new THREE.Vector3(Math.cos(a) * sp, 2 + Math.random() * 3, Math.sin(a) * sp), age: 0, life: 1.2 + Math.random() * 0.6 }); m.rotation.set(Math.random() * 3, Math.random() * 3, 0); scene.add(m); }
  else if (fx === 'candy') { sparkle(at, 0xe2283a, n / 2, 0.9); sparkle(at, 0xffffff, n / 2, 0.9); }
  else if (fx === 'fireworks') { for (const c of [0xff4d6d, 0x4dd2ff, 0xffd23f]) sparkle({ x: at.x, y: at.y + (ko ? 1 : 0.3), z: at.z }, c, ko ? 22 : 10, 1.0); const ring = new THREE.Mesh(ringFxGeo, new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })); ring.position.set(at.x, at.y + 0.3, at.z); ring.lookAt(camera.position); scene.add(ring); puffs.push({ m: ring, ring: true, age: 0, life: 0.5 }); }
  else if (fx === 'lightning') {
    sparkle(at, 0x7fd8ff, ko ? 20 : 8, 0.6);
    if (ko) { // a bolt from the sky
      const pts = []; let x = at.x, z = at.z;
      for (let y = 14; y > at.y; y -= 1.4) { pts.push(new THREE.Vector3(x, y, z)); x += (Math.random() - 0.5) * 0.9; z += (Math.random() - 0.5) * 0.9; }
      pts.push(new THREE.Vector3(at.x, at.y, at.z));
      const bolt = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xbfefff, transparent: true }));
      scene.add(bolt); puffs.push({ m: bolt, bolt: true, age: 0, life: 0.35 });
      flash = 0.6; sfx.zap();
    }
  }
}
// a burst (the Candy Cannon, the Mega Snowball): a ring racing over the snow as wide as it reaches, a dome and flying snow
const boomRingGeo = new THREE.RingGeometry(0.82, 1, 48), boomDomeGeo = new THREE.SphereGeometry(1, 24, 12);
function boomFx(at, R, mega) {
  const ring = new THREE.Mesh(boomRingGeo, new THREE.MeshBasicMaterial({ color: mega ? 0x9fdcff : 0xff8fa8, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(at.x, 0.06, at.z); ring.scale.setScalar(0.1); scene.add(ring);
  puffs.push({ m: ring, boom: R, age: 0, life: mega ? 0.6 : 0.4 });
  const dome = new THREE.Mesh(boomDomeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
  dome.position.set(at.x, Math.max(0, at.y - 0.2), at.z); dome.scale.setScalar(0.1); scene.add(dome);
  puffs.push({ m: dome, boom: R * 0.75, age: 0, life: mega ? 0.4 : 0.28, k: 0.5 });
  const n = Math.round((mega ? 46 : 20) * (quality >= 2 ? 0.5 : 1));
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(puffGeo, mega || i % 2 ? mat.ball : sparkMat(0xff5a70));
    m.position.set(at.x, Math.max(0.1, at.y), at.z);
    const a = Math.random() * Math.PI * 2, sp = R * (0.6 + Math.random() * 1.2);
    puffs.push({ m, v: new THREE.Vector3(Math.cos(a) * sp, 2 + Math.random() * (mega ? 6 : 3.5), Math.sin(a) * sp), age: 0, life: 0.6 + Math.random() * 0.6 });
    m.scale.setScalar((mega ? 1.6 : 1) * (0.8 + Math.random() * 1.6));
    scene.add(m);
  }
}
const confettiGeo = new THREE.PlaneGeometry(0.08, 0.05);
let flash = 0;
function hitFx(at, head, dmg, ko, fx = 'classic') {
  splatFx(at, true);
  if (fx && fx !== 'classic') splatStyle(fx, at, ko);
  // a burst of snow chunks
  for (let i = 0; i < (ko ? 34 : 20); i++) {
    const m = new THREE.Mesh(puffGeo, mat.ball);
    m.position.set(at.x, at.y, at.z);
    const a = Math.random() * Math.PI * 2, el = Math.random() * 1.2, sp = 2 + Math.random() * (ko ? 6 : 4);
    puffs.push({ m, v: new THREE.Vector3(Math.cos(a) * Math.cos(el) * sp, Math.sin(el) * sp + 1.5, Math.sin(a) * Math.cos(el) * sp), age: 0, life: 0.6 + Math.random() * 0.5 });
    m.scale.setScalar(0.8 + Math.random() * 1.6);
    scene.add(m);
  }
  // a quick white ring facing the camera
  const ring = new THREE.Mesh(ringFxGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
  ring.position.set(at.x, at.y, at.z); ring.lookAt(camera.position);
  scene.add(ring);
  puffs.push({ m: ring, ring: true, age: 0, life: 0.35 });
  // the damage, floating up
  const num = textSprite(ko ? 'SPLAT!' : `-${dmg}`, ko ? '#ff5a64' : head ? '#ffd23f' : '#ffffff', ko ? 1.5 : head ? 1.2 : 1);
  num.position.set(at.x, at.y + 0.5, at.z);
  scene.add(num);
  puffs.push({ m: num, rise: true, age: 0, life: 1.0 });
  // stars for a head hit
  if (head) for (let i = 0; i < 5; i++) {
    const st = textSprite('★', '#ffe066', 0.7);
    st.position.set(at.x, at.y + 0.2, at.z);
    scene.add(st);
    puffs.push({ m: st, star: true, cx: at.x, cy: at.y + 0.25, cz: at.z, a0: (i / 5) * Math.PI * 2, age: 0, life: 1.1 });
  }
}
function stepFx(dt) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const f = puffs[i];
    f.age += dt;
    if (f.bolt) { f.m.material.opacity = 1 - f.age / f.life; }
    else if (f.boom) { const k = f.age / f.life; f.m.scale.setScalar(Math.max(0.1, f.boom * (1 - (1 - k) ** 3))); f.m.material.opacity = (f.k || 0.95) * (1 - k); }
    else if (f.ring) { const k = f.age / f.life; f.m.scale.setScalar(1 + k * 3.5); f.m.material.opacity = 0.95 * (1 - k); }
    else if (f.rise) { f.m.position.y += dt * 1.3; f.m.material.opacity = Math.min(1, 2.2 * (1 - f.age / f.life)); }
    else if (f.star) { const a = f.a0 + f.age * 7, r = 0.32; f.m.position.set(f.cx + Math.cos(a) * r, f.cy + Math.sin(f.age * 9) * 0.04, f.cz + Math.sin(a) * r); f.m.material.opacity = Math.min(1, 2 * (1 - f.age / f.life)); }
    else if (f.float) { f.m.position.addScaledVector(f.v, dt); f.m.scale.multiplyScalar(1 - dt * 2.2); }
    else if (!f.mark) { f.v.y -= (f.slow ? 2.5 : 9) * dt; f.m.position.addScaledVector(f.v, dt); if (f.m.position.y < 0.03) { f.m.position.y = 0.03; f.v.y *= -0.3; f.v.x *= 0.6; f.v.z *= 0.6; } f.m.scale.multiplyScalar(1 - dt * 1.2); }
    else f.m.material.opacity = Math.max(0, (f.own ? 0.55 : 0.9) * (1 - f.age / f.life));
    if (f.age > f.life) { scene.remove(f.m); if (f.boom) f.m.material.dispose(); if (f.mark || f.ring) { if (!f.own && !f.ring) f.m.geometry.dispose(); f.m.material.dispose(); } if (f.rise || f.star) { f.m.material.map.dispose(); f.m.material.dispose(); } if (f.bolt) { f.m.geometry.dispose(); f.m.material.dispose(); } puffs.splice(i, 1); }
  }
}
// what each snowball looks like (from the store), and what it leaves behind
const ballLooks = {
  classic: () => mat.ball,
  ice: () => new THREE.MeshStandardMaterial({ color: 0xa8e4ff, emissive: 0x3aa8ff, emissiveIntensity: 0.5, roughness: 0.1, metalness: 0.3, flatShading: true }),
  fire: () => new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff4d00, emissiveIntensity: 1.2, roughness: 0.6 }),
  rainbow: () => new THREE.MeshStandardMaterial({ color: 0xff5fa2, emissive: 0x333333, roughness: 0.4 }),
  gold: () => new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0x7a5200, emissiveIntensity: 0.4, metalness: 0.85, roughness: 0.25 }),
};
const iceGeo = new THREE.IcosahedronGeometry(BALL.r * 1.15, 0);
const frostBallMat = new THREE.MeshStandardMaterial({ color: 0xbdf0ff, emissive: 0x1fb4ff, emissiveIntensity: 0.9, roughness: 0.2 });
const megaMat = new THREE.MeshStandardMaterial({ color: 0xeaf8ff, emissive: 0x5cc4ff, emissiveIntensity: 0.45, roughness: 0.6, flatShading: true });
const megaGeo = new THREE.IcosahedronGeometry(BALL.r * 1.08, 2);
function makeBallMesh(kind = 'classic', pw = false, r = BALL.r, fz = false, su = '') {
  if (su === 'mega') { const g = new THREE.Mesh(megaGeo, megaMat); g.castShadow = true; g.scale.setScalar(r / BALL.r); return g; }
  const m = new THREE.Mesh(kind === 'ice' ? iceGeo : ballGeo, pw ? powerBallMat : fz ? frostBallMat : (ballLooks[kind] || ballLooks.classic)());
  m.castShadow = true;
  m.scale.setScalar((r / BALL.r) * (pw ? 1.35 : kind === 'fire' ? 1.15 : 1));
  return m;
}
const TRAIL = { sparkle: [0xffffff, 0xfff2a8], flakes: [0xe8f6ff, 0xffffff], stars: [0xffd23f, 0xffe98a], rainbow: [0xff4d4d, 0xffa64d, 0xffe14d, 0x5be36b, 0x4dc3ff, 0xa36bff] };
function ballTrail(q, look, pw, t) {
  if (quality >= 2 && Math.random() < 0.5) return; // fewer bits on a slow phone
  if (pw && Math.random() < 0.6) trailBit(q, 0xff7a2a, 1.2, 0.35);
  if (look.ball === 'fire') { trailBit(q, Math.random() < 0.5 ? 0xff5a10 : 0xffc23f, 1.6, 0.4); if (Math.random() < 0.4) trailBit(q, 0x555555, 1.3, 0.6); }
  const c = TRAIL[look.trail];
  if (c) trailBit(q, c[Math.floor((look.trail === 'rainbow' ? t / 60 : Math.random() * 99)) % c.length], look.trail === 'stars' ? 1.4 : 1, 0.55);
}
const powerBallMat = new THREE.MeshStandardMaterial({ color: 0xffc9a0, emissive: 0xff5a10, emissiveIntensity: 0.9, roughness: 0.4 });
// ---------- power-ups on the field ----------
const puMeshes = new Map();
const puGeo = new THREE.OctahedronGeometry(0.32, 0);
const puRingGeo = new THREE.RingGeometry(0.55, 0.75, 32);
const beamGeo = new THREE.CylinderGeometry(0.25, 0.45, 6, 16, 1, true);
const iconTex = new Map();
function puIcon(kind) {
  if (iconTex.has(kind)) return iconTex.get(kind);
  const d = POWERUPS[kind], c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#' + d.color.toString(16).padStart(6, '0'); x.beginPath(); x.arc(64, 64, 56, 0, 7); x.fill();
  x.lineWidth = 8; x.strokeStyle = '#fff'; x.stroke();
  x.font = '64px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#fff'; x.fillText(d.icon, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  iconTex.set(kind, t);
  return t;
}
function makePowerUp(u) {
  const d = POWERUPS[u.kind], g = new THREE.Group();
  const gem = new THREE.Mesh(puGeo, new THREE.MeshStandardMaterial({ color: d.color, emissive: d.color, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.2 }));
  gem.position.y = 0.75; gem.castShadow = true; g.add(gem);
  const ring = new THREE.Mesh(puRingGeo, new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  beam.position.y = 3; g.add(beam);
  const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: puIcon(u.kind), transparent: true, depthWrite: false }));
  icon.scale.set(0.7, 0.7, 1); icon.position.y = 1.55; g.add(icon);
  g.position.set(u.x, 0, u.z);
  g.userData = { gem, ring, icon, born: performance.now() };
  scene.add(g);
  return g;
}
function syncPowerUps(now) {
  for (const u of match.pus.values()) if (!puMeshes.has(u.id)) puMeshes.set(u.id, makePowerUp(u));
  for (const [id, g] of puMeshes) {
    if (!match.pus.has(id)) { scene.remove(g); puMeshes.delete(id); continue; }
    const { gem, ring, icon, born } = g.userData, t = now / 1000, grow = Math.min(1, (now - born) / 400);
    gem.rotation.y = t * 2; gem.position.y = 0.75 + Math.sin(t * 3) * 0.12; gem.scale.setScalar(grow);
    icon.position.y = 1.55 + Math.sin(t * 3) * 0.12; icon.scale.setScalar(0.7 * grow);
    ring.scale.setScalar(1 + Math.sin(t * 4) * 0.08);
  }
}
// ---------- game modes: flags and the snowman ----------
const modeGroup = new THREE.Group(); scene.add(modeGroup);
let flagMeshes = [], smBar = null, smShown = -1, smWarned = false;
function makeFlag(team) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.3, 8), mat.stick); pole.position.y = 1.15; g.add(shadowy(pole));
  const c = TEAMS[team].color;
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.6, 6, 1), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.7 }));
  cloth.position.set(0.5, 1.95, 0); g.add(shadowy(cloth));
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffd23f, metalness: 0.5, roughness: 0.3 })); knob.position.y = 2.33; g.add(knob);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 3, 16, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  glow.position.y = 1.5; g.add(glow);
  g.userData = { cloth, glow };
  return g;
}
function barSprite() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 48;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }));
  sp.scale.set(2.6, 0.49, 1); sp.renderOrder = 5; sp.userData.cv = cv;
  return sp;
}
function drawBar(sp, frac, label) {
  const cv = sp.userData.cv, x = cv.getContext('2d');
  x.clearRect(0, 0, 256, 48);
  x.fillStyle = 'rgba(10,30,50,.65)'; x.beginPath(); x.roundRect(2, 2, 252, 44, 14); x.fill();
  x.fillStyle = frac > 0.5 ? '#2ee87e' : frac > 0.25 ? '#ffc93c' : '#ff4d5a'; x.beginPath(); x.roundRect(8, 8, Math.max(0, 240 * frac), 32, 10); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 22px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, 128, 25);
  sp.material.map.needsUpdate = true;
}
function setupMode() {
  modeGroup.clear(); flagMeshes = []; smBar = null; smShown = -1; smWarned = false;
  if (match.mode === 'ctf') for (const f of match.flags) {
    const fl = makeFlag(f.team); modeGroup.add(fl); flagMeshes.push(fl);
    const base = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.35, 32), new THREE.MeshBasicMaterial({ color: TEAMS[f.team].color, transparent: true, opacity: 0.7, depthWrite: false }));
    base.rotation.x = -Math.PI / 2; base.position.set(f.home.x, 0.03, f.home.z); modeGroup.add(base);
  }
  if (match.mode === 'defense' && match.snowman) { smBar = barSprite(); smBar.position.set(match.snowman.x, 4.9, match.snowman.z); modeGroup.add(smBar); }
  $('hud').dataset.mode = match.mode;
}
function syncMode(now) {
  if (!match) return;
  if (match.mode === 'ctf') match.flags.forEach((f, i) => {
    const g = flagMeshes[i]; if (!g) return;
    const a = f.carrier && avatars.get(f.carrier);
    if (a) { const y = a.shown.yaw; g.position.set(a.shown.x + Math.sin(y) * 0.32, a.shown.y + 0.55, a.shown.z + Math.cos(y) * 0.32); g.rotation.y = y; g.scale.setScalar(0.62); g.userData.glow.visible = false; }
    else { g.position.set(f.x, 0, f.z); g.rotation.y = now / 900; g.scale.setScalar(1); g.userData.glow.visible = true; }
    g.userData.cloth.rotation.y = Math.sin(now / 260 + i) * 0.25;
  });
  if (smBar && match.snowman && smShown !== match.snowman.hp) {
    smShown = match.snowman.hp;
    drawBar(smBar, smShown / SNOW.snowmanHp, `Snowman ${smShown}`);
  }
}
function clearPowerUps() { for (const g of puMeshes.values()) scene.remove(g); puMeshes.clear(); }
// coloured sparks (power-up pickup, double-damage trail)
const sparkMats = new Map();
const sparkMat = (color) => { if (!sparkMats.has(color)) sparkMats.set(color, new THREE.MeshBasicMaterial({ color })); return sparkMats.get(color); };
// one small glowing bit that hangs in the air and fades (snowball trails)
function trailBit(at, color, size = 1, life = 0.45) {
  const m = new THREE.Mesh(puffGeo, sparkMat(color));
  m.position.set(at.x + (Math.random() - 0.5) * 0.08, at.y + (Math.random() - 0.5) * 0.08, at.z + (Math.random() - 0.5) * 0.08);
  m.scale.setScalar(size * (0.8 + Math.random() * 0.5));
  puffs.push({ m, float: true, v: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4), age: 0, life });
  scene.add(m);
}
function sparkle(at, color, n = 24, life = 0.8) {
  const m0 = sparkMat(color);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(puffGeo, m0);
    m.position.set(at.x, at.y ?? 0.8, at.z);
    const a = Math.random() * Math.PI * 2, sp = 1 + Math.random() * 3.5;
    puffs.push({ m, v: new THREE.Vector3(Math.cos(a) * sp, 1.5 + Math.random() * 4, Math.sin(a) * sp), age: 0, life: life * (0.6 + Math.random() * 0.6) });
    m.scale.setScalar(0.6 + Math.random());
    scene.add(m);
  }
}
function syncBalls() {
  const t = match.now();
  for (const b of match.balls.values()) {
    let m = ballMeshes.get(b.id);
    if (b.done || t < b.t0) { if (m) { scene.remove(m); ballMeshes.delete(b.id); } continue; }
    const look = b.lo || {};
    if (!m) { m = makeBallMesh(look.ball, b.pw, b.r, b.fz, b.su); scene.add(m); ballMeshes.set(b.id, m); }
    const q = ballAt(b.o, b.v, (t - b.t0) / 1000);
    ballTrail(q, look, b.pw, t);
    if (b.fz && Math.random() < 0.5) trailBit(q, 0x7fdcff, 1.1, 0.4);
    if (b.su === 'mega') { trailBit(q, 0xffffff, 4, 0.6); trailBit(q, 0x9fdcff, 3, 0.7); }
    if (look.ball === 'rainbow' && !b.pw && !b.fz && b.su !== 'mega') m.material.color.setHSL(((t / 600) % 1), 0.9, 0.6);
    m.rotation.x += 0.2; m.rotation.y += 0.13;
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
  const hit = flyBall({ o, v, owner: match.pid }, 0, 4, [...match.players.values()].filter((q) => q.pid !== match.pid && q.alive));
  const T = hit ? hit.t : 4;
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
let ac = null, muted = !!localStorage.getItem('bsnow_mute');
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
function burst(o) { if (!muted) burstNow(o); }
function burstNow({ dur = 0.2, f0 = 800, f1 = 400, q = 1, type = 'lowpass', vol = 0.4, at = 0 }) {
  const a = audio(); const s = noise(dur); if (!a || !s) return;
  const t = a.currentTime + at, f = a.createBiquadFilter(), g = a.createGain();
  f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + dur + 0.02);
}
function tone(o) { if (!muted) toneNow(o); }
function toneNow({ f = 440, f1 = f, dur = 0.15, type = 'sine', vol = 0.2, at = 0 }) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
// background music (made in code): calm in the menus, fast in games
const music = makeMusic(() => audio());
music.setVolume(Number(localStorage.getItem('bsnow_music') ?? 0.5));
const MUSIC_STEPS = [0.5, 1, 0]; // quiet, loud, off
function setMusicLabel() {
  for (const id of ['musicBtn', 'musicHud']) { const b = $(id); if (!b) continue; b.classList.toggle('off', !music.on); b.setAttribute('aria-label', music.on ? `Music ${music.volume >= 1 ? 'loud' : 'on'}` : 'Music off'); b.textContent = music.on ? (music.volume >= 1 ? '🎶' : '🎵') : '🎵'; }
}
function cycleMusic() {
  const i = MUSIC_STEPS.indexOf(music.volume), v = MUSIC_STEPS[(i + 1) % MUSIC_STEPS.length];
  music.setVolume(v); localStorage.setItem('bsnow_music', String(v)); setMusicLabel();
  audio(); musicFor();
  cheer(v === 0 ? 'Music off' : v >= 1 ? 'Music loud' : 'Music on');
}
// the right song for what's on screen
function musicFor() {
  if (!ac) return; // browsers only allow sound after a tap
  music.play(!music.on ? null : match && !$('hud').hidden && (match.state === 'play' || match.state === 'countdown') ? 'game' : 'menu');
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
  chime: (v = 0.3) => [1318, 1760].forEach((f, i) => tone({ f, dur: 0.18, type: 'sine', vol: 0.12 * v / 0.3, at: i * 0.07 })),
  powerUp: () => [523, 784, 1046, 1568].forEach((f, i) => tone({ f, dur: 0.16, type: 'triangle', vol: 0.16, at: i * 0.06 })),
  zap: () => { burst({ dur: 0.35, f0: 4000, f1: 300, type: 'highpass', vol: 0.4 }); tone({ f: 90, f1: 40, dur: 0.4, type: 'sawtooth', vol: 0.12 }); },
  boom: (near = 1) => { burst({ dur: 0.5, f0: 1400, f1: 60, vol: 0.7 * near }); tone({ f: 120, f1: 38, dur: 0.45, type: 'sine', vol: 0.4 * near }); burst({ dur: 0.9, f0: 3000, f1: 500, type: 'bandpass', q: 0.6, vol: 0.18 * near, at: 0.05 }); },
  superReady: () => [659, 988, 1318].forEach((f, i) => tone({ f, dur: 0.18, type: 'triangle', vol: 0.16, at: i * 0.07 })),
  superGo: () => { burst({ dur: 0.5, f0: 300, f1: 3200, type: 'bandpass', q: 0.8, vol: 0.45 }); [330, 494, 659, 988].forEach((f, i) => tone({ f, f1: f * 1.5, dur: 0.22, type: 'sawtooth', vol: 0.06, at: i * 0.04 })); },
  freeze: () => [2093, 1568, 2637].forEach((f, i) => tone({ f, f1: f * 0.8, dur: 0.16, type: 'sine', vol: 0.12, at: i * 0.05 })),
  // each splat in a quick row plays a higher little tune
  multi: (n) => [0, 4, 7, 12].forEach((s, i) => tone({ f: 523 * 2 ** ((s + Math.min(n, 5) * 2) / 12), dur: 0.13, type: 'square', vol: 0.08, at: 0.18 + i * 0.06 })),
  frenzy: () => [784, 784, 1046, 1318].forEach((f, i) => tone({ f, dur: 0.14, type: 'square', vol: 0.09, at: i * 0.11 })),
  cane: () => [880, 1320].forEach((f, i) => tone({ f, dur: 0.1, type: 'triangle', vol: 0.1, at: i * 0.05 })),
  buy: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ f, dur: 0.12, type: 'square', vol: 0.06, at: i * 0.05 })),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ f, dur: 0.22, type: 'triangle', vol: 0.18, at: i * 0.12 })),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone({ f, dur: 0.3, type: 'triangle', vol: 0.16, at: i * 0.18 })),
};
const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

// ---------- controls ----------
const input = { mx: 0, mz: 0, look: { x: 0, y: 0 }, throwDown: 0, scoopDown: 0, duck: false, keys: new Set() };
let stickId = null, stickO = { x: 0, y: 0 }, lookId = null, lookLast = null;
const LOOK_SPEED = 0.0052;
const MOUSE_SPEED = 0.45; // the mouse moves more pixels than a thumb, so it turns you a bit less per pixel
// On a computer (a real mouse, no touch screen) the game uses mouse look and keys.
let isPC = !('ontouchstart' in window) && !matchMedia('(pointer: coarse)').matches && !qs.has('touch');
const locked = () => document.pointerLockElement === canvas;
document.body.classList.toggle('pc', isPC);
function setPC(on) { isPC = on; document.body.classList.toggle('pc', on); updateLockNote(); }
function lockMouse() { if (isPC && canvas.requestPointerLock && !locked()) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} } }
function updateLockNote() { $('lockNote').hidden = !(isPC && playingScreen() && !locked() && !qs.has('noLockNote')); }
document.addEventListener('pointerlockchange', () => { if (!locked()) { input.throwDown && releaseThrow(); input.scoopDown = 0; } updateLockNote(); });
function onDown(e) {
  if (e.pointerType === 'touch' && isPC) setPC(false);
  if (!playingScreen()) return;
  const t = e.target;
  if (t.closest && t.closest('button')) return;
  audio();
  if (e.pointerType === 'mouse' && isPC) {
    // first click grabs the mouse; after that left button throws, right button makes snowballs
    if (!locked()) { lockMouse(); if (canvas.requestPointerLock) return; }
    if (e.button === 0) startThrow();
    else if (e.button === 2) input.scoopDown = performance.now();
    return;
  }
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
  } else if (locked()) {
    // some browsers send one huge jump right after the mouse is grabbed; skip it
    if (Math.abs(e.movementX) < 250 && Math.abs(e.movementY) < 250) { input.look.x += e.movementX * MOUSE_SPEED; input.look.y += e.movementY * MOUSE_SPEED; }
  }
}
function onUp(e) {
  if (e.pointerType === 'mouse' && isPC && locked()) {
    if (e.button === 0 && input.throwDown) releaseThrow();
    if (e.button === 2) input.scoopDown = 0;
    return;
  }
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
tapButton('superBtn', () => doSuper());
tapButton('view', () => { view = view === 3 ? 1 : 3; localStorage.setItem('bsnow_view', String(view)); $('view').textContent = view === 3 ? '1st' : '3rd'; });
holdButton('scoop', () => { input.scoopDown = performance.now(); }, () => { input.scoopDown = 0; });
$('duck').addEventListener('pointerdown', (e) => { e.preventDefault(); input.duck = !input.duck; $('duck').classList.toggle('on', input.duck); });
// Keys go by their place on the keyboard, so they work the same with Caps Lock or another layout.
function keyName(e) {
  const c = e.code || '';
  if (c.startsWith('Key')) return c.slice(3).toLowerCase();
  if (c.startsWith('Digit')) return c.slice(5);
  if (c === 'Space') return ' ';
  if (c.startsWith('Shift')) return 'shift';
  if (c.startsWith('Arrow')) return c.toLowerCase();
  return (e.key || '').toLowerCase();
}
const GAME_KEYS = new Set(['w', 'a', 's', 'd', ' ', 'shift', 'q', 'e', 'r', 'f', 'c', 'v', 'm', 'x', 'g', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);
function setDuck(on) { input.duck = on; $('duck').classList.toggle('on', on); }
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (!playingScreen()) { if (e.key === 'Enter' && !$('home').hidden) $('practice').click(); return; }
  if (!isPC && !('ontouchstart' in window)) setPC(true);
  const k = keyName(e);
  if (GAME_KEYS.has(k)) e.preventDefault(); // Space would scroll the page
  if (input.keys.has(k)) return;
  input.keys.add(k);
  if (k === 'f') startThrow();
  if (k === ' ') doJump();
  if (k === 'shift' || k === 'q') doSlide();
  if (k === 'x' || k === 'g') doSuper();
  if (k === 'v') $('view').dispatchEvent(new PointerEvent('pointerdown'));
  if (k === 'r' || k === 'e') input.scoopDown = performance.now();
  if (k === 'c') setDuck(!input.duck);
  if (k === 'm') cycleMusic();
});
window.addEventListener('keyup', (e) => {
  const k = keyName(e);
  input.keys.delete(k);
  if (k === 'f' && input.throwDown) releaseThrow();
  if (k === "r" || k === "e") input.scoopDown = 0;
});
window.addEventListener('blur', () => { input.keys.clear(); input.scoopDown = 0; });
$('lockNote').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); lockMouse(); if (!canvas.requestPointerLock) $('lockNote').hidden = true; });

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
// The throw flies straight to where the crosshair points. Holding longer throws faster and farther before it drops.
function throwVelocity(c) {
  const gear = match.gearOf(me()), k = gear.charge === false ? 1 : c;
  const speed = gear.speed[0] + (gear.speed[1] - gear.speed[0]) * k, range = gear.range[0] + (gear.range[1] - gear.range[0]) * k;
  return aimStraight(throwOrigin(), aimPoint(), speed, range);
}
function throwOrigin() {
  const p = me(), eye = (p.slide ? 0.75 : p.crouch ? BODY.crouchEye : BODY.eye) + (p.y || 0);
  const d = lookDir(p.yaw, p.pitch), right = { x: Math.cos(p.yaw), z: -Math.sin(p.yaw) };
  return { x: p.x + d.x * 0.35 + right.x * 0.22, y: eye - 0.12 + d.y * 0.35, z: p.z + d.z * 0.35 + right.z * 0.22 };
}
function releaseThrow() {
  if (!input.throwDown) return;
  if (match && match.gearOf(me()).charge === false) { // the blaster: letting go just stops firing (a quick tap still fires once)
    const pressed = input.throwDown; input.throwDown = 0; hideArc();
    if (lastThrowAt < pressed) { input.throwDown = pressed; lastThrowAt = 0; blasterAuto(); input.throwDown = 0; }
    return;
  }
  const c = charge();
  input.throwDown = 0;
  hideArc();
  const r = match.throwBall(match.pid, throwOrigin(), throwVelocity(c));
  if (r.thrown) { sfx.throw(c); buzz(12); lastThrowAt = performance.now(); const a = avatars.get(match.pid); if (a) a.throwAt = performance.now(); }
  else if (r.why === 'empty') { sfx.empty(); flashEmpty(); }
  else if (r.why === 'cooldown') { input.throwDown = performance.now() - SNOW.chargeMs * c; setTimeout(() => input.throwDown && releaseThrow(), match.gearOf(me()).cd); }
}
// The blaster keeps firing while you hold THROW.
function blasterAuto() {
  if (!match || !input.throwDown || match.state !== 'play' || !me().alive) return;
  const g = match.gearOf(me());
  if (g.charge !== false || performance.now() - lastThrowAt < g.cd + 20) return;
  const r = match.throwBall(match.pid, throwOrigin(), throwVelocity(0));
  if (r.thrown) { sfx.throw(0.2); buzz(8); lastThrowAt = performance.now(); const a = avatars.get(match.pid); if (a) a.throwAt = performance.now(); }
  else if (r.why === 'empty') { input.throwDown = 0; hideArc(); sfx.empty(); flashEmpty(); }
}
// The SUPER: one big move when the button is full
function doSuper() {
  if (!match || match.state !== 'play' || !me().alive) return;
  if (!match.superReady(me())) { sfx.empty(); pop(`SUPER ${Math.floor(me().super)}%`); return; }
  const o = throwOrigin();
  const r = match.useSuper(match.pid, o, aimStraight(o, aimPoint(), 18, 20));
  if (!r.used) return;
  input.throwDown = 0; hideArc();
  sfx.superGo(); buzz([40, 30, 80]); shake = 0.25; lastThrowAt = performance.now();
  const a = avatars.get(match.pid); if (a) a.throwAt = performance.now();
  grant(progress.count('supers'));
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
  $('banner').innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`; // names come from other players, so never as HTML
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
  el.innerHTML = `<i style="--a:${deg}deg"></i><b style="--a:${deg}deg"></b><em style="--a:${deg}deg"></em>`;
  $('hitDirs').appendChild(el);
  setTimeout(() => el.remove(), 2300);
}
let frost = 0, dizzy = 0;
let lastHud = '', lastBoosts = '';
function hud() {
  const m = match, p = me();
  if (performance.now() > bannerUntil) $('banner').innerHTML = '';
  if (m.state === 'countdown') {
    const n = Math.max(1, Math.ceil((m.startAt - m.now()) / 1000));
    if ($('banner').dataset.n !== String(n)) { $('banner').dataset.n = String(n); sfx.beep(false); }
    $('banner').innerHTML = `${n}<small>${esc(MODES[m.mode].name)} · ${esc(mapById(m.map).name)}${m.botLv ? ` · Bots level ${m.botLv} of 5` : ''}</small>`; bannerUntil = performance.now() + 300;
  }
  const t = m.mode === 'defense' ? 0 : Math.ceil(m.timeLeft() / 1000);
  const board = m.standings();
  const ts = m.teamScores();
  const key = [p.hp, p.ammo, m.maxBalls(p), t, p.alive, ts.join(':'), m.wave, m.snowman?.hp, m.carrying(m.pid) ? 1 : 0, board.map((b) => `${b.name}:${b.kos}:${b.streak}:${m.players.get(b.pid)?.alive}`).join(',')].join('|');
  if (key !== lastHud) {
    lastHud = key;
    $('hpBar').style.width = `${(p.hp / SNOW.hp) * 100}%`;
    $('hpBar').classList.toggle('low', p.hp <= 40);
    $('hpNum').textContent = `${p.hp}`;
    $('balls').innerHTML = Array.from({ length: Math.max(m.maxBalls(p), p.ammo) }, (_, i) => `<i class="${i < p.ammo ? '' : 'gone'}"></i>`).join('');
    $('throw').classList.toggle('empty', p.ammo <= 0);
    $('clock').textContent = m.mode === 'defense' ? `Wave ${Math.max(1, m.wave)}` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const top = board[0]?.kos || 0;
    $('mySplats').textContent = m.mode === 'ffa' ? `First to ${m.target} · you ${p.kos} · top ${top}`
      : m.mode === 'ctf' ? `Flags · first to ${SNOW.flagCaps}${m.carrying(m.pid) ? ' · you have their flag!' : ''}`
      : m.mode === 'defense' ? `Snowman ${m.snowman?.hp ?? 0} · ${p.kos} ${p.kos === 1 ? 'splat' : 'splats'}`
      : `${p.kos} ${p.kos === 1 ? 'splat' : 'splats'}`;
    if (m.mode === 'ffa') { $('redScore').textContent = p.kos; $('blueScore').textContent = m.target; }
    else if (m.mode === 'defense') { $('redScore').textContent = m.snowman ? Math.ceil((m.snowman.hp / SNOW.snowmanHp) * 100) + '%' : ''; $('blueScore').textContent = `${Math.max(1, m.wave)}/${SNOW.waves}`; }
    else { $('redScore').textContent = ts[0]; $('blueScore').textContent = ts[1]; }
    const shown = board.length > 6 ? board.slice(0, 6) : board; // keep the list short on a phone
    $('board').innerHTML = shown.map((b) => `<li class="t${b.team} ${b.pid === m.pid ? 'me' : ''} ${m.players.get(b.pid)?.alive ? '' : 'down'}"><i${m.mode === 'ffa' ? ` style="background:#${b.color.toString(16).padStart(6, '0')}"` : ''}></i>${esc(b.name)}${b.streak >= 3 ? ' 🔥' : ''}<b>${b.kos}</b></li>`).join('');
  }
  // power-ups I have, with the seconds left
  const bl = Object.keys(POWERUPS).filter((k) => POWERUPS[k].ms && m.boosted(p, k));
  const slow = m.slowed(p) ? Math.ceil((p.slowUntil - m.now()) / 1000) : 0;
  const bkey = `${slow};` + bl.map((k) => `${k}${Math.ceil(m.boostLeft(p, k) / 1000)}${k === 'shield' ? p.shieldLeft : ''}`).join(',');
  if (bkey !== lastBoosts) {
    lastBoosts = bkey;
    $('boosts').innerHTML = bl.map((k) => { const d = POWERUPS[k], left = m.boostLeft(p, k); return `<li style="--c:#${d.color.toString(16).padStart(6, '0')};--f:${(left / d.ms).toFixed(3)}"><span>${d.icon}</span>${k === 'shield' ? `Shield ${p.shieldLeft}` : esc(d.text)}<b>${Math.ceil(left / 1000)}</b></li>`; }).join('') + (slow ? `<li style="--c:#8fe0ff;--f:1"><span>❄</span>Frozen: slow<b>${slow}</b></li>` : '');
  }
  // the SUPER button fills up; ready = it glows
  const ready = m.superReady(p), sb = $('superBtn'), pct = Math.floor(p.super);
  if (sb.dataset.pct !== `${pct}${ready}`) {
    sb.dataset.pct = `${pct}${ready}`;
    $('superRing').style.strokeDashoffset = String(106.8 * (1 - p.super / SNOW.superMax));
    if (ready && !sb.classList.contains('ready') && m.state === 'play') { sfx.superReady(); cheer(isPC ? 'SUPER ready! Press X' : 'SUPER ready!'); }
    sb.classList.toggle('ready', ready);
    sb.setAttribute('aria-label', ready ? 'SUPER ready' : `SUPER ${pct}%`);
  }
  $('hud').classList.toggle('frenzy', m.frenzy());
  // power ring and scoop ring
  const c = charge();
  $('powerRing').style.strokeDashoffset = String(106.8 * (1 - c));
  const sc = input.scoopDown && p.ammo < m.maxBalls(p) ? Math.min(1, (performance.now() - scoopFrom) / SNOW.scoopMs) : 0;
  $('scoopRing').style.strokeDashoffset = String(106.8 * (1 - sc));
  $('scoop').classList.toggle('on', !!input.scoopDown);
  // being splatted
  $('out').hidden = p.alive || m.state !== 'play';
  if (!p.alive) $('outIn').textContent = `Back in ${Math.max(1, Math.ceil(((p.respawnAt || m.now()) - m.now()) / 1000))}…`;
  frost = Math.max(0, frost - 0.016 * 0.45);
  // red around the edges when you're hit; it builds up and gets darker if hits keep coming
  const hurt = Math.min(1, frost + (p.hp <= 40 && p.alive ? 0.3 : 0));
  $('frost').style.opacity = String(hurt);
  $('hurtDark').style.opacity = String(Math.max(0, frost - 0.45) * 1.6);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- the game ----------
let match = null, bots = [], transport = null, mode = 'practice', code = '';
let myChar = CHARACTERS.some((c) => c.id === localStorage.getItem('bsnow_char')) ? localStorage.getItem('bsnow_char') : 'migs'; // new players start as Migs, from the Barkada crew
const SHOW = { x: 2.5, z: -15.8 }; // a quiet snowy spot for the menu character (moved to suit each map)
let view = Number(qs.get('view') || localStorage.getItem('bsnow_view') || 3); // 3 = see your own player, 1 = through your eyes
let shake = 0;
const me = () => match.me;
const playingScreen = () => match && !$('hud').hidden;
const pid = (() => { let p = sessionStorage.getItem('bsnow_pid'); if (!p) { p = Math.random().toString(36).slice(2, 8); sessionStorage.setItem('bsnow_pid', p); } return p; })();
$('name').value = localStorage.getItem('bsnow_name') || '';
const myName = () => ($('name').value.trim() || 'Test Player 1').slice(0, 16);

function show(id) {
  for (const s of ['home', 'lobby', 'end', 'store', 'maps', 'goals']) $(s).hidden = s !== id;
  if (id === 'home') renderProg();
  $('hud').hidden = id !== 'hud';
  musicFor();
  if (id !== 'hud' && locked()) document.exitPointerLock();
  resize(); updateLockNote();
}
function homeError(t) { $('homeErr').hidden = !t; $('homeErr').textContent = t || ''; }

async function begin(m, joinCode = '') {
  homeError('');
  localStorage.setItem('bsnow_name', $('name').value.trim());
  audio();
  mode = m;
  if (transport) try { transport.close(); } catch {}
  if (m === 'practice') {
    transport = loopback();
    const ids = CHARACTERS.map((c) => c.id);
    // who plays: in Snowman Defense one bot helps you and 8 come in waves; otherwise 5 bots
    const lv = modeChoice === 'defense' ? 3 : progress.botLv; // the other team's level goes up when you win and down when you lose
    const botTeams = modeChoice === 'defense' ? [0, 1, 1, 1, 1, 1, 1, 1, 1] : [0, 0, 1, 1, 1];
    const botChars = botTeams.map((_, i) => ids[(charIndex(myChar) + 1 + i) % ids.length]);
    match = new Match({ pid, name: myName(), practice: true, bots: botTeams.length, botTeams, botChars, char: myChar, transport, loadout: wallet.loadout, botLoadouts: botTeams.map(() => randomLoadout()), map: pickMap(), mode: modeChoice, target: ffaTarget });
    bots = botTeams.map((bt, i) => new Bot(`bot${i + 1}`, Math.random, bt === 0 && modeChoice !== 'ffa' ? 3 : lv));
    match.botLv = modeChoice === 'defense' ? 0 : lv;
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
  match = new Match({ pid, name: myName(), host: m === 'host', char: myChar, transport, loadout: wallet.loadout, map: m === 'host' ? pickMap() : 'park', mode: m === 'host' ? modeChoice : 'team', target: ffaTarget });
  $('lobbyCode').textContent = code;
  $('lobbyHint').innerHTML = m === 'host' ? 'Friends open the game, type this code and tap <b>Join</b>. Up to 5 on each team.' : 'Waiting for the player who started the game…';
  show('lobby');
  renderLobby();
}
const charName = (id) => CHARACTERS[charIndex(id)].name;
function renderLobby() {
  if (!match || $('lobby').hidden) return;
  const team = match.team();
  for (const [t, list, count] of [[0, 'redList', 'redCount'], [1, 'blueList', 'blueCount']]) {
    const ps = match.members(t);
    $(count).textContent = `${ps.length}/${SNOW.teamSize}`;
    $(list).innerHTML = ps.map((p) => `<li>${esc(p.name)}${p.pid === match.pid ? ' <span>you</span>' : ''}<small>${esc(charName(p.char))}</small></li>`).join('')
      + Array.from({ length: SNOW.teamSize - ps.length }, () => '<li class="empty">open spot</li>').join('');
  }
  const other = 1 - me().team;
  const sw = $('switchTeam');
  sw.disabled = match.members(other).length >= SNOW.teamSize;
  sw.textContent = `Switch to ${TEAMS[other].name}`;
  sw.className = `big ghost sw${other}`;
  $('lobbyMap').textContent = `${MODES[match.mode].name}${match.mode === 'ffa' ? ` (first to ${match.target})` : ''} · ${mapById(match.map).name}`;
  $('lobbyMapBtn').hidden = !match.host;
  if (match.mode === 'ffa' || match.mode === 'defense') { sw.disabled = true; sw.textContent = match.mode === 'ffa' ? 'No teams in Free for All' : 'Everyone defends together'; }
  const b = $('startMatch');
  b.hidden = !match.host;
  b.disabled = !match.canStart();
  b.dataset.mode = match.mode;
  b.textContent = match.canStart() ? `Start (${team.length} players)` : 'Waiting for a friend…';
  if (!match.host) $('lobbyHint').textContent = match.synced ? 'You\u2019re in! Waiting for the game to start…' : 'Looking for that game…';
}
$('practice').onclick = () => { begin('practice'); lockMouse(); };
$('host').onclick = () => begin('host');
$('join').onclick = () => {
  const c = $('code').value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  if (c.length !== 4) { homeError('Type the 4-letter code from your friend\u2019s screen.'); return; }
  begin('join', c);
};
$('startMatch').onclick = () => {
  match.removeBots(); bots = [];
  if (match.mode === 'defense') bots = match.addBots(8, 1).map((id) => new Bot(id)); // the attackers, run by this phone
  match.startMatch(); lockMouse();
};
$('switchTeam').onclick = () => { if (match) { match.switchTeam(); renderLobby(); } };
$('howBtn').onclick = () => { $('how').hidden = false; };
$('howClose').onclick = () => { $('how').hidden = true; };
const setSoundLabel = () => { $('soundBtn').textContent = muted ? '🔇' : '🔊'; $('soundBtn').setAttribute('aria-label', muted ? 'Sound off' : 'Sound on'); };
$('soundBtn').onclick = () => { muted = !muted; localStorage.setItem('bsnow_mute', muted ? '1' : ''); setSoundLabel(); if (!muted) sfx.made(); };
setSoundLabel();
$('ver').textContent = `Version ${VERSION}`;

// ---------- character picker and the character on the menu ----------
function setChar(id) {
  myChar = id; localStorage.setItem('bsnow_char', id);
  const i = charIndex(id);
  $('charName').textContent = CHARACTERS[i].name;
  $('charDots').innerHTML = CHARACTERS.map((c, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
  showcase.cheerUntil = performance.now() + 1700;
  buildShowcase();
}
function stepChar(d) { const i = charIndex(myChar); setChar(CHARACTERS[(i + d + CHARACTERS.length) % CHARACTERS.length].id); sfx.made(); }
$('prevChar').onclick = () => stepChar(-1);
$('nextChar').onclick = () => stepChar(1);
const showcase = { g: new THREE.Group(), ch: null, id: '', cheerUntil: 0, token: 0 };
showcase.g.position.set(SHOW.x, 0, SHOW.z);
showcase.g.rotation.y = Math.PI + 0.3;
scene.add(showcase.g);
const showRing = new THREE.Mesh(new THREE.CircleGeometry(0.75, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
showRing.rotation.x = -Math.PI / 2; showRing.position.y = 0.02; showcase.g.add(showRing);
function buildShowcase() {
  const id = myChar, token = ++showcase.token;
  makeCharacter(id, TEAMS[0].color).then((ch) => {
    if (token !== showcase.token) return;
    if (showcase.ch) showcase.g.remove(showcase.ch.holder);
    showcase.ch = ch; showcase.id = id; showcase.g.add(ch.holder);
    dressShowcase();
  }).catch(report);
}
function dressShowcase() {
  if (!showcase.ch) return;
  const ld = lookNow();
  dressCharacter(showcase.ch, ld);
  showcase.ch.ball.material = (ballLooks[ld.ball] || ballLooks.classic)();
}
// the menu character needs a clear spot with a clear view on every map
function placeShowcase() {
  const tries = [[2.5, -15.8], [-9, -15.8], [10, -15.8], [-4.5, -15.8], [6, -15.8], [2.5, 15.8]];
  for (const [x, z] of tries) {
    const cz = z + (z < 0 ? 3.7 : -3.7);
    const ok = !insideObstacle(x, 0.5, z, 0.9) && [-1.05, 0].every((side) => !insideObstacle(x + side, 1.35, cz, 0.4) && clearLine({ x: x + side, y: 1.35, z: cz }, { x, y: 1.1, z }));
    if (ok) { SHOW.x = x; SHOW.z = z; SHOW.dir = z < 0 ? 1 : -1; break; }
  }
  if (typeof showcase !== 'undefined') { showcase.g.position.set(SHOW.x, 0, SHOW.z); showcase.g.rotation.y = (SHOW.dir || 1) > 0 ? Math.PI + 0.3 : 0.3; }
}
preloadAll().then(() => { $('loadNote').hidden = true; }).catch((e) => { report(e); $('loadNote').textContent = 'Characters did not load. The game still works with simple ones.'; });
setChar(myChar);

// ---------- the store ----------
let storeCat = 'gear';
// Try before you buy: the item shows on your character in the Store (it turns slowly so you see all sides);
// gear, snowballs, splats and trails do a little throw so you see them in action
let tryOn = null, tryAt = 0, storeSpin = 0;
const THROW_CATS = ['gear', 'ball', 'splat', 'trail'];
function lookNow() { const ld = { ...wallet.loadout }; if (tryOn && !$('store').hidden) ld[tryOn.cat] = tryOn.id; return ld; }
function setTry(cat, id) {
  tryOn = wallet.loadout[cat] === id ? null : { cat, id };
  tryAt = performance.now(); demoThrown = false; sfx.made();
  dressShowcase(); renderStore();
}
function stopTry() { tryOn = null; if (showcase.ch) showcase.ch.holder.rotation.y = 0; dressShowcase(); }
// the little throw in the Store: wind up, let go, splat on the snow in front
let demoThrown = false;
const demoBalls = [];
function storeDemo(now) {
  const t = ((now - tryAt) / 1000) % 3.4;
  if (t < 0.5) { demoThrown = false; return { charge: 0, sinceThrow: 9 }; }
  if (t < 1.7) return { charge: (t - 0.5) / 1.2, sinceThrow: 9 };
  if (!demoThrown) { demoThrown = true; demoThrow(); }
  return { charge: 0, sinceThrow: t - 1.7 };
}
function demoThrow() {
  const ch = showcase.ch; if (!ch) return;
  const ld = lookNow(), look = { ball: ld.ball, trail: ld.trail, splat: ld.splat };
  const from = ((ch.gearId === 'blaster' || ch.gearId === 'cannon') && ch.gear ? ch.gear : ch.ball).getWorldPosition(new THREE.Vector3());
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(ch.model.getWorldQuaternion(new THREE.Quaternion())); dir.y = 0; dir.normalize();
  const fast = ch.gearId === 'blaster' || ch.gearId === 'sling';
  if (ch.gearId === 'shovel') for (const [sx, sz] of [[-0.35, 0.3], [0.35, 0.3], [0, 0.7]]) { const k = makeBallMesh(look.ball); k.position.copy(from); scene.add(k); demoBalls.push({ m: k, look: { ...look, trail: 'none' }, v: dir.clone().multiplyScalar(3 + sz).add(new THREE.Vector3(sx, 2.1, 0)), age: 0 }); }
  const m = makeBallMesh(look.ball); m.position.copy(from); scene.add(m);
  demoBalls.push({ m, look, v: dir.multiplyScalar(fast ? 4.2 : 3.2).setY(fast ? 1.2 : 2.2), age: 0 });
  sfx.throw(0.6);
}
function stepDemoBalls(dt, now) {
  for (let i = demoBalls.length - 1; i >= 0; i--) {
    const b = demoBalls[i]; b.age += dt;
    b.v.y -= 9.8 * dt; b.m.position.addScaledVector(b.v, dt);
    b.m.rotation.x += 0.2; b.m.rotation.y += 0.13;
    if (b.look.ball === 'rainbow') b.m.material.color.setHSL((now / 600) % 1, 0.9, 0.6);
    ballTrail(b.m.position, b.look, false, now);
    if (b.m.position.y < 0.12 || b.age > 1.6) {
      const at = { x: b.m.position.x, y: 0.15, z: b.m.position.z };
      splatFx(at, true); if (b.look.splat && b.look.splat !== 'classic') splatStyle(b.look.splat, at, false);
      sfx.made();
      scene.remove(b.m); demoBalls.splice(i, 1);
    }
  }
}
function renderStore() {
  updateCanes();
  $('storeTabs').innerHTML = CATEGORIES.map((c) => `<button data-cat="${c.id}" class="${c.id === storeCat ? 'on' : ''}">${esc(c.name)}</button>`).join('');
  const ld = wallet.loadout;
  $('storeItems').classList.toggle('info', storeCat === 'gear' || storeCat === 'super'); // these change how you play, so always say how
  $('storeItems').innerHTML = ITEMS.filter((i) => i.cat === storeCat).map((i) => {
    const own = wallet.owned(i.cat, i.id), on = ld[i.cat] === i.id;
    const trying = tryOn && tryOn.cat === i.cat && tryOn.id === i.id;
    const tryBtn = on || i.cat === 'super' ? '' : `<button class="try ${trying ? 'now' : ''}" data-try="${i.id}">${trying ? 'Trying' : THROW_CATS.includes(i.cat) ? 'Try it' : 'Try on'}</button>`;
    const btn = on ? '<button class="equipped" disabled>Using</button>' : own ? `<button class="equip" data-equip="${i.id}">Use</button>`
      : `<button data-buy="${i.id}" ${wallet.canes < i.price ? 'disabled' : ''}>Buy for ${i.price}</button>`;
    return `<div class="item ${on ? 'on' : ''} ${trying ? 'trying' : ''}" data-item="${i.id}"><div class="ic">${i.swatch ? `<span class="sw" style="background:${i.swatch}"></span>` : i.icon}</div><b>${esc(i.name)}</b><p>${esc(i.text)}</p><div class="btns">${tryBtn}${btn}</div></div>`;
  }).join('');
}
$('storeTabs').addEventListener('click', (e) => { const c = e.target.closest('button')?.dataset.cat; if (c) { storeCat = c; renderStore(); } });
$('storeItems').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) { const card = e.target.closest('.item'); if (card && storeCat !== 'super' && !card.classList.contains('on')) setTry(storeCat, card.dataset.item); return; } // tap a card to try it
  if (b.dataset.try) { setTry(storeCat, b.dataset.try); return; }
  tryOn = null;
  if (b.dataset.buy) { if (wallet.buy(storeCat, b.dataset.buy)) { wallet.equip(storeCat, b.dataset.buy); sfx.buy(); showcase.cheerUntil = performance.now() + 1700; grant(progress.count('bought')); } }
  else if (b.dataset.equip) { wallet.equip(storeCat, b.dataset.equip); sfx.made(); }
  dressShowcase(); renderStore();
});
$('storeBtn').onclick = () => { audio(); tryOn = null; storeSpin = 0; renderStore(); show('store'); };
$('storeBack').onclick = () => { updateCanes(); show('home'); stopTry(); };
updateCanes();
// the owner's link unlocks everything on this browser
if (qs.get('owner')) {
  tryOwnerCode(qs.get('owner')).then((ok) => {
    const u = new URL(location.href); u.searchParams.delete('owner'); history.replaceState(null, '', u.pathname + u.search + u.hash);
    homeError(ok ? 'Owner mode is on: every Store item is unlocked on this browser.' : 'That owner code did not match.');
    $('homeErr').classList.toggle('ok', ok);
    renderStore(); dressShowcase();
  });
}
if (wallet.owner) $('storeCanes').title = 'Owner mode: everything unlocked';

// ---------- maps ----------
let mapChoice = localStorage.getItem('bsnow_map') || 'park', mapsBack = 'home';
let modeChoice = MODES[localStorage.getItem('bsnow_mode')] ? localStorage.getItem('bsnow_mode') : 'team';
let ffaTarget = FFA_TARGETS.includes(+localStorage.getItem('bsnow_target')) ? +localStorage.getItem('bsnow_target') : 10;
const mapLabel = (c) => c === 'random' ? 'Random' : c === 'mix' ? 'A new one each game' : mapById(c).name;
// what to play this time: the chosen map, a random one, or the next in the list
function pickMap() {
  if (mapChoice === 'random') return MAPS[Math.floor(Math.random() * MAPS.length)].id;
  if (mapChoice === 'mix') { const i = (Number(localStorage.getItem('bsnow_mixi') || -1) + 1) % MAPS.length; localStorage.setItem('bsnow_mixi', String(i)); return MAPS[i].id; }
  return mapById(mapChoice).id;
}
const css = (c) => '#' + c.toString(16).padStart(6, '0');
function renderModes() {
  const curMode = mapsBack === 'lobby' && match ? match.mode : modeChoice, curT = mapsBack === 'lobby' && match ? match.target : ffaTarget;
  const icons = { team: '⚔', ffa: '🎯', ctf: '🚩', defense: '☃' };
  $('modeList').innerHTML = MODE_IDS.map((id) => `<button class="modecard ${id === curMode ? 'on' : ''}" data-mode="${id}"><span>${icons[id]}</span>${esc(MODES[id].name)}<small>${esc(MODES[id].text)}</small></button>`).join('');
  $('targetRow').hidden = curMode !== 'ffa';
  $('targetRow').innerHTML = '<span>Splats to win:</span>' + FFA_TARGETS.map((n) => `<button data-target="${n}" class="${n === curT ? 'on' : ''}">${n}</button>`).join('');
}
$('modeList').addEventListener('click', (e) => {
  const id = e.target.closest('button')?.dataset.mode; if (!id) return;
  sfx.made();
  if (mapsBack === 'lobby' && match) match.chooseMode(id); else { modeChoice = id; localStorage.setItem('bsnow_mode', id); }
  updateModeLabel(); renderModes();
});
$('targetRow').addEventListener('click', (e) => {
  const n = +e.target.closest('button')?.dataset.target; if (!n) return;
  sfx.made();
  if (mapsBack === 'lobby' && match) match.chooseMode('ffa', n); else { ffaTarget = n; localStorage.setItem('bsnow_target', String(n)); }
  renderModes();
});
function updateModeLabel() { $('modeName').textContent = MODES[modeChoice].short; }
function renderMaps() {
  renderModes();
  const cur = mapsBack === 'lobby' && match ? match.map : mapChoice;
  const cards = MAPS.map((m) => ({ id: m.id, name: m.name, text: m.text, bg: `linear-gradient(160deg, ${css(m.look.sky[0])}, ${css(m.look.sky[1])} 70%, ${css(m.look.ground)})` }));
  if (mapsBack === 'home') cards.push({ id: 'random', name: 'Random', text: 'A surprise map', bg: 'linear-gradient(160deg,#7a5cff,#ff5fa2)' }, { id: 'mix', name: 'Play them all', text: 'A new map each game', bg: 'linear-gradient(160deg,#1f9d6b,#4dd2ff)' });
  $('mapList').innerHTML = cards.map((c) => `<button class="mapcard ${c.id === cur ? 'on' : ''}" data-map="${c.id}" style="background:${c.bg}">${esc(c.name)}<small>${esc(c.text)}</small></button>`).join('');
}
function openMaps(from) { mapsBack = from; renderMaps(); show('maps'); }
$('mapList').addEventListener('click', (e) => {
  const id = e.target.closest('button')?.dataset.map; if (!id) return;
  sfx.made();
  if (mapsBack === 'lobby' && match) { match.chooseMap(id); buildArena(match.map); show('lobby'); renderLobby(); return; }
  mapChoice = id; localStorage.setItem('bsnow_map', id); $('mapName').textContent = mapLabel(id);
  if (MAPS.some((m) => m.id === id)) buildArena(id);
  show('home'); // the map is the last pick on this screen
});
$('mapBtn').onclick = () => openMaps('home');
$('lobbyMapBtn').onclick = () => openMaps('lobby');
$('mapsBack').onclick = () => { show(mapsBack); if (mapsBack === 'lobby') renderLobby(); };
updateModeLabel();
$('mapName').textContent = mapLabel(mapChoice);
buildArena(MAPS.some((m) => m.id === mapChoice) ? mapChoice : 'park');
// Leave a game with friends: say goodbye first, so the others play on without waiting
function leaveGame() {
  const t = transport, m = match;
  transport = null; match = null;
  if (m && t && mode !== 'practice') { try { m.leave(); } catch {} setTimeout(() => t.close(), 400); }
  show('home');
}
window.addEventListener('pagehide', () => { if (match && mode !== 'practice') match.leave(); });
$('leaveLobby').onclick = leaveGame;
$('leave').addEventListener('pointerdown', (e) => { e.stopPropagation(); leaveGame(); });
$('again').onclick = () => { if (mode === 'practice') begin('practice'); else if (match) match.rematch(); };
$('home2').onclick = leaveGame;
// after a game with friends, the one running it brings everyone back to the room (same code)
function againLabel() {
  const b = $('again');
  if (mode === 'practice') { b.disabled = false; b.textContent = 'Play again'; return; }
  const h = match?.players.get(match.hostPid)?.name || 'the host';
  b.disabled = !match?.host;
  b.textContent = match?.host ? 'Play again together' : `Waiting for ${h}…`;
}
$('again').addEventListener('click', () => updateCanes());

function enterGame() {
  show('hud');
  clearPowerUps(); lastBoosts = '';
  myCoat.color.setHex(me().color);
  $('view').textContent = view === 3 ? '1st' : '3rd';
  input.duck = false; $('duck').classList.remove('on');
  hideArc();
  frost = 0;
}

let scoopFrom = 0, stepAcc = 0, myOutBy = '';
// ---------- candy canes: earned while playing, kept in this browser ----------
let gotCanes = { total: 0, why: {} }, lastKo = null;
const CANE_WHY = { splat: 'splats', firstSplat: 'first splat', topSplat: 'top scorer', powerUp: 'power-ups', played: 'finishing', win: 'winning', draw: 'a tie', challenge: 'challenges', achievement: 'badges', level: 'level up', gift: 'daily gift', multi: 'double splats', streak: 'streaks', stopper: 'ending streaks', wave: 'waves', botLevel: 'tougher bots' };
function earn(n, why) {
  if (!n) return;
  wallet.add(n);
  gotCanes.total += n; gotCanes.why[why] = (gotCanes.why[why] || 0) + n;
  updateCanes();
  const t = document.createElement('i'); t.textContent = `+${n} candy canes`; $('caneToast').appendChild(t); setTimeout(() => t.remove(), 1500);
  sfx.cane();
}
// ---------- goals: daily gift, daily challenges, levels and badges ----------
function cheer(text) { const t = document.createElement('b'); t.textContent = text; $('caneToast').appendChild(t); setTimeout(() => t.remove(), 2400); }
// pay out finished challenges and badges, with a note on screen for each
let gameGot = []; // everything finished during this game, for the end screen
function grant(list) {
  for (const g of list || []) {
    if (match && match.state !== 'lobby') gameGot.push(g);
    cheer(g.kind === 'challenge' ? `Challenge done: ${g.text}` : `${g.icon} New badge: ${g.name}`);
    earn(g.reward, g.kind);
    if (sfx.chime) sfx.chime(0.5);
  }
  return list || [];
}
function renderProg() {
  const b = progress.xpBar(), g = progress.gift(), ch = progress.challenges();
  $('lvN').textContent = b.level; $('lvBar').style.width = `${Math.round((b.xp / b.need) * 100)}%`;
  const left = ch.filter((c) => !c.done).length;
  $('chLeft').textContent = left ? `${left} goal${left === 1 ? '' : 's'}` : 'All done';
  $('giftBtn').classList.toggle('ready', g.can);
  $('giftTxt').textContent = g.can ? `Day ${g.day} gift` : 'Gift tomorrow';
}
function renderGoals() {
  updateCanes();
  const g = progress.gift(), b = progress.xpBar();
  const got = g.can ? g.day - 1 : g.day; // gifts already opened this week
  $('giftCard').innerHTML = `<div><b>Daily gift</b><br><small>${g.can ? `Day ${g.day}: ${g.reward} candy canes` : `Opened today. Tomorrow: ${g.next}`}</small></div>`
    + `<div class="days">${DAILY_GIFTS.map((r, i) => `<i class="${i < got ? 'got' : g.can && i === g.day - 1 ? 'now' : ''}">${i + 1}<br>${r}</i>`).join('')}</div>`
    + `<button id="giftOpen" ${g.can ? '' : 'disabled'}>${g.can ? 'Open' : 'Opened'}</button>`;
  $('chList').innerHTML = progress.challenges().map((c) => `<li class="${c.done ? 'done' : ''}"><span style="flex:1">${esc(c.text)}</span><span class="xpbar"><i style="width:${Math.round((c.n / c.goal) * 100)}%"></i></span><small>${c.n}/${c.goal}</small><em>${c.done ? 'Done' : `+${c.reward}`}</em></li>`).join('');
  $('goalsLv').textContent = b.level; $('goalsXp').textContent = `${b.xp} / ${b.need} XP to level ${b.level + 1}`; $('goalsBar').style.width = `${Math.round((b.xp / b.need) * 100)}%`;
  $('lvItems').innerHTML = LEVEL_ITEMS.map((x) => { const it = item(x.cat, x.id), done = b.level >= x.level; return `<li class="${done ? 'got' : ''}"><b>${done ? '✓' : `Lv ${x.level}`}</b><span>${it.icon || `<i class="sw" style="background:${it.swatch}"></i>`}</span>${esc(it.name)}</li>`; }).join('');
  const ach = progress.achievements();
  $('achCount').textContent = `${ach.filter((a) => a.done).length} of ${ach.length}`;
  $('achList').innerHTML = ach.map((a) => `<div class="item badge ${a.done ? 'done' : 'locked'}"><div class="ic">${a.icon}</div><b>${esc(a.name)}</b><p>${esc(a.text)}</p>${a.done ? '<small>Done</small>' : `<span class="xpbar"><i style="width:${Math.round((a.n / a.goal) * 100)}%"></i></span><small>${a.n}/${a.goal} · +${a.reward}</small>`}</div>`).join('');
}
function openGift() {
  const r = progress.claimGift();
  if (!r.reward) return;
  audio(); sfx.buy(); cheer(`Daily gift, day ${r.day}`); earn(r.reward, 'gift'); grant(r.got);
  showcase.cheerUntil = performance.now() + 1700;
  renderProg(); if (!$('goals').hidden) renderGoals();
}
$('giftBtn').onclick = () => { audio(); if (progress.gift().can) openGift(); else { renderGoals(); show('goals'); } };
$('goalsBtn').onclick = () => { audio(); renderGoals(); show('goals'); };
$('giftCard').addEventListener('click', (e) => { if (e.target.id === 'giftOpen') openGift(); });
$('goalsBack').onclick = () => show('home');
giveLevelItems(); // levels reached before the rewards existed count too
renderProg();
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { audio(); musicFor(); }, { once: true, capture: true });
document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else ac.resume(); });
$('musicBtn').onclick = cycleMusic;
$('musicHud').addEventListener('pointerdown', (e) => { e.stopPropagation(); cycleMusic(); });
setMusicLabel();


function updateCanes() { const c = wallet.canes; $('canes').textContent = c; $('storeCanes').textContent = c; $('goalsCanes').textContent = c; }
function events(evs) {
  for (const e of evs) {
    switch (e.type) {
      case 'player': case 'joined': case 'teams': renderLobby(); break;
      case 'full': show('home'); homeError('That game is full (5 on each team). Ask for a new code, or start your own.'); break;
      case 'countdown':
        if (arenaMap !== match.map + extrasKey()) buildArena(match.map, true); // everyone plays on the map the host picked (with the mode's pieces)
        setupMode();
        gotCanes = { total: 0, why: {} }; lastKo = null; progress.startGame(match.map); gameGot = [];
        enterGame(); banner('3', '', 400); break;
      case 'map': case 'mode': renderLobby(); break;
      case 'lobby': bots = []; clearPowerUps(); modeGroup.clear(); flagMeshes = []; smBar = null; buildArena(match.map); show('lobby'); renderLobby(); break; // everyone back in the room for another game
      case 'left': if (playingScreen()) banner('', `${e.name} left the game`, 1500); renderLobby(); break;
      case 'host': // the one running the game left, so someone else's phone does it now
        bots = e.me && match.mode === 'defense' ? [...match.players.values()].filter((p) => p.bot).map((p) => new Bot(p.pid)) : [];
        if (playingScreen() && match.state === 'play') cheer('The host left. The game goes on!');
        if (!$('end').hidden) againLabel();
        renderLobby(); break;
      case 'frenzy': banner('Double splats!', 'Every splat counts as 2 until the end', 2200); sfx.frenzy(); buzz([30, 60, 30]); break;
      case 'super': {
        const who = match.players.get(e.pid), S = SUPERS[e.kind]; if (!who || !S) break;
        const a = avatars.get(e.pid); if (a) a.throwAt = performance.now();
        sparkle({ x: who.x, y: 1, z: who.z }, 0xffd23f, 26, 0.8);
        if (e.kind === 'angel') { boomFx({ x: who.x, y: 0.2, z: who.z }, 7, true); sparkle({ x: who.x, y: 0.6, z: who.z }, 0x3ee07f, 30, 1.1); }
        if (e.me) pop(`${S.name.toUpperCase()}!`, 'super');
        else { sfx.superGo(); banner('', `${who.name}: ${S.name}!`, 1300); }
        break;
      }
      case 'healed': if (e.by !== match.pid) banner('Snow Angel!', `${match.players.get(e.by)?.name || 'A teammate'} healed you`, 1300); sfx.powerUp(); break;
      case 'burst': {
        boomFx(e.at, e.r, e.su === 'mega');
        const d = Math.hypot(e.at.x - me().x, e.at.z - me().z);
        sfx.boom(Math.max(0.12, (e.su ? 1 : 0.6) * (1 - d / 30)));
        if (d < e.r * 2.5) shake = Math.max(shake, (e.su ? 0.6 : 0.25) * (1 - d / (e.r * 2.5)));
        break;
      }
      case 'flag': {
        const who = match.players.get(e.pid)?.name || 'Someone', mine = e.team === me().team, fname = `${TEAMS[e.team].name} flag`;
        if (e.act === 'take') { if (e.me) banner('You have their flag!', 'Bring it to your flag', 1800); else banner(mine ? 'Your flag was taken!' : '', `${who} took the ${fname}`, 1500); sfx.chime(0.45); }
        else if (e.act === 'cap') { banner(mine ? `${TEAMS[1 - e.team].name} scores!` : 'Your team scores!', `${who} brought the ${fname} home`, 1800); if (!mine) sfx.win(); else sfx.lose(); if (e.me) grant(progress.count('caps')); }
        else if (e.act === 'drop') banner('', `The ${fname} was dropped`, 1200);
        else if (e.act === 'return') banner('', `The ${fname} is back home`, 1200);
        break;
      }
      case 'wave':
        if (e.cleared) { banner(`Wave ${e.n} cleared!`, e.n >= SNOW.waves ? 'You did it!' : 'The snowman got some snow back', 1800); sfx.made(); earn(EARN.wave, 'wave'); }
        else { banner(e.boss ? `Wave ${e.n}: Giant Yeti!` : `Wave ${e.n}`, e.boss ? 'Big, tough and hungry for snowmen' : `${Math.min(e.n + 1, 99)} bots are coming for the snowman`, e.boss ? 2200 : 1600); sfx.beep(true); }
        break;
      case 'snowman':
        if (e.at) splatFx(e.at);
        if (!smWarned && e.hp <= SNOW.snowmanHp * 0.3 && e.hp > 0) { smWarned = true; banner('Save the snowman!', 'It is nearly melted', 1600); }
        break;
      case 'fight': musicFor(); banner('Snowball fight!', match.practice ? 'Splat the bots' : 'Splat your friends', 1500); sfx.beep(true); break;
      case 'thrown': { const a = avatars.get(e.pid); if (a) a.throwAt = performance.now(); const p = match.players.get(e.pid); if (p) { const d = Math.hypot(p.x - me().x, p.z - me().z); if (d < 18) sfx.throw(0.3); } break; }
      case 'splat': if (e.at) { splatFx(e.at); const d = Math.hypot(e.at.x - me().x, e.at.z - me().z); sfx.splat(Math.max(0.15, 1 - d / 25)); } break;
      case 'hit': {
        if (e.at) { if (e.me) { splatFx(e.at, true); if (e.fx !== 'classic') splatStyle(e.fx, e.at, e.ko); } else hitFx(e.at, e.head, e.dmg, e.ko, e.fx); }
        const victim = match.players.get(e.victim), by = match.players.get(e.by);
        const va = avatars.get(e.victim); if (va) { va.hit = 1; if (va.ch) stickSnow(va.ch, e.head); }
        if (e.me) {
          sfx.ouch(); buzz(e.head ? [120, 50, 120] : 90); shake = e.head ? 0.5 : 0.3;
          frost = Math.min(1, frost + (e.head ? 0.55 : 0.35));
          dizzy = Math.min(1.4, dizzy + (e.head ? 0.9 : 0.5));
          if (e.head) { const f = $('faceSplat'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 60); }
          showHitFrom(e.by);
          if (e.ko) { sfx.out(); myOutBy = by?.name || 'someone'; $('outBy').textContent = `${myOutBy} got you`; input.throwDown = 0; hideArc(); }
          else if (e.blocked && !e.dmg) banner('', `Your shield blocked ${e.blocked}`, 900);
          else banner(e.head ? 'Snow in the face!' : '', `${by?.name || 'Someone'} hit you  -${e.dmg}${e.pw ? ' (double damage)' : ''}`, 900);
        } else if (e.mine) {
          hitMark();
          if (e.head) grant(progress.count('heads'));
          if (e.fz && !e.ko) sfx.freeze();
          if (e.ko && e.multi >= 2) { sfx.multi(e.multi); earn(EARN.multi, 'multi'); grant(progress.count('doubles')); }
          if (e.ko && e.streak === 3) earn(EARN.streak3, 'streak');
          if (e.ko && e.streak === 5) { earn(EARN.streak5, 'streak'); grant(progress.count('streak5s')); }
          if (e.ko && e.ended >= 3) { cheer(`You ended a streak of ${e.ended}!`); earn(EARN.stopper, 'stopper'); grant(progress.count('stops')); }
          if (e.ko) { sfx.ko(); pop(e.multi >= 2 ? MULTI[Math.min(e.multi, 5)] : `SPLAT! ${victim?.name || ''}${e.pts > 1 ? ' ×2' : ''}`, e.multi >= 2 ? 'ko multi' : 'ko'); if (progress.state.stats.splats < 5) cheer('A splat refills your health and snowballs'); earn(EARN.splat, 'splat'); lastKo = { pid: e.victim, at: performance.now() }; grant(progress.count('splats')); }
          else if (e.blocked && !e.dmg) { sfx.hit(); pop('BLOCKED'); }
          else if (e.head) { sfx.head(); pop(`HEADSHOT +${e.dmg}`, 'head'); }
          else { sfx.hit(); pop(`HIT +${e.dmg}`); }
        } else if (e.ko && victim && by) banner('', `${by.name} splatted ${victim.name}`, 1200);
        if (e.ko && by && STREAK[e.streak]) banner(e.mine ? STREAK[e.streak][0] : '', e.mine ? `${e.streak} splats in a row` : `🔥 ${by.name} ${STREAK[e.streak][1]} (${e.streak} in a row)`, 1700);
        if (e.me && e.fz && !e.ko) { sfx.freeze(); banner('Frozen!', 'You\u2019re slow for a moment', 1200); }
        break;
      }
      case 'pu': {
        const u = match.pus.get(e.id);
        if (u) { sparkle({ x: u.x, y: 0.6, z: u.z }, POWERUPS[u.kind].color, e.why ? 30 : 14, 0.8); const d = Math.hypot(u.x - me().x, u.z - me().z); if (d < 25 || e.why) sfx.chime(e.why ? 0.4 : 0.35 * Math.max(0.3, 1 - d / 25)); }
        const who = match.players.get(e.pid)?.name || 'Someone';
        if (e.why && lastKo && lastKo.pid === e.pid && performance.now() - lastKo.at < 5000) { earn(e.why === 'first' ? EARN.firstSplat : EARN.topSplat, e.why === 'first' ? 'firstSplat' : 'topSplat'); if (e.why === 'top') grant(progress.count('topSplats')); }
        if (e.why === 'first') banner('First splat!', `${who} dropped a power-up`, 1500);
        if (e.why === 'top') banner('Top scorer splatted!', `${who} dropped a power-up`, 1500);
        break;
      }
      case 'power': {
        const d = POWERUPS[e.kind], who = match.players.get(e.pid);
        sparkle({ x: e.at.x, y: 0.8, z: e.at.z }, d.color, 30, 0.9);
        if (e.me) { sfx.powerUp(); buzz([30, 40, 30]); earn(EARN.powerUp, 'powerUp'); grant(progress.count('powerUps')); banner(`${d.icon} ${d.name}!`, d.ms ? `${d.text} for ${d.ms / 1000} seconds` : d.text, 1500); }
        else if (who) { const d2 = Math.hypot(e.at.x - me().x, e.at.z - me().z); if (d2 < 20) sfx.chime(0.25); if (performance.now() > bannerUntil) banner('', `${who.name} got ${d.name}`, 1100); }
        break;
      }
      case 'back': if (e.pid === match.pid) { banner('You\u2019re back!', 'Get them', 900); frost = 0; dizzy = 0; } break;
      case 'end': finish(e); break;
    }
  }
}
const MULTI = { 2: 'DOUBLE SPLAT!', 3: 'TRIPLE SPLAT!', 4: 'MEGA SPLAT!', 5: 'SNOWSTORM!' };
const STREAK = { 3: ['On a roll!', 'is on a roll'], 5: ['Unstoppable!', 'is unstoppable'], 8: ['Snow legend!', 'is a snow legend'], 12: ['Nobody can stop you!', 'cannot be stopped'] };
// free items for reaching a level (paid out once, also for levels reached before)
function giveLevelItems() {
  const got = claimLevelItems(progress.level);
  for (const g of got) { cheer(g.canes ? `Level ${g.level}: you already have the ${g.item.name}` : `Level ${g.level} reward: ${g.item.name}!`); if (g.canes) earn(g.canes, 'level'); }
  return got;
}
function finish(e) {
  const s = match.standings();
  const ts = e.teamScores || match.teamScores();
  const ffa = match.mode === 'ffa', draw = e.draw, won = !draw && (ffa ? e.winner === match.pid : e.winTeam === me().team);
  const you = `You splatted ${me().kos} and got splatted ${me().outs} ${me().outs === 1 ? 'time' : 'times'}.`;
  if (ffa) { $('endTitle').textContent = draw ? 'It\u2019s a tie!' : won ? 'You win!' : `${match.players.get(e.winner)?.name || 'Someone'} wins!`; $('endSub').textContent = `Free for All, first to ${match.target}. ${you}`; }
  else if (match.mode === 'defense') { $('endTitle').textContent = won ? 'You saved the snowman!' : `The snowman fell in wave ${match.wave}`; $('endSub').textContent = `${won ? `All ${SNOW.waves} waves beaten. ` : ''}${you}`; }
  else {
    $('endTitle').textContent = draw ? 'It\u2019s a tie!' : won ? 'Your team wins!' : `${TEAMS[e.winTeam]?.name || 'The other'} team wins!`;
    $('endSub').textContent = `${match.mode === 'ctf' ? `Flags: Red ${ts[0]} · Blue ${ts[1]}.` : `Red ${ts[0]} · Blue ${ts[1]}.`} ${you}`;
  }
  $('endList').innerHTML = s.filter((b) => !match.players.get(b.pid)?.gone || b.kos).map((b) => `<li><i style="background:#${(match.mode === 'ffa' ? b.color : TEAMS[b.team].color).toString(16).padStart(6, '0')}"></i>${esc(b.name)}<span>${b.kos} ${b.kos === 1 ? 'splat' : 'splats'} · out ${b.outs}</span></li>`).join('');
  againLabel();
  if (won) sfx.win(); else sfx.lose();
  earn(EARN.played, 'played');
  if (won) earn(EARN.win, 'win'); else if (draw) earn(EARN.draw, 'draw');
  // XP, level-ups, challenges and badges from this game
  const r = progress.endGame({ won, draw, map: match.map, mode: match.mode, wave: match.wave, bots: match.practice });
  if (won && r.botLv && r.botLv.from > 1) earn(EARN.botLevel * (r.botLv.from - 1), 'botLevel');
  for (const l of r.levels) { earn(l.reward, 'level'); cheer(`Level ${l.level}!`); }
  grant(r.got);
  const items = giveLevelItems();
  const before = r.levels.length ? 0 : r.before.xp / xpNeed(r.before.level);
  $('endLv').textContent = `Level ${r.after.level}`;
  $('endXp').textContent = `+${r.xp} XP`;
  $('endBar').style.transition = 'none'; $('endBar').style.width = `${Math.round(before * 100)}%`;
  setTimeout(() => { $('endBar').style.transition = ''; $('endBar').style.width = `${Math.round((r.after.xp / r.after.need) * 100)}%`; }, 2500);
  const extra = [];
  if (r.record) extra.push(`<li class="lvup">New best: ${r.record} splats!</li>`);
  if (me().bestStreak >= 3) extra.push(`<li class="badge">🔥 Best streak ${me().bestStreak}</li>`);
  if (r.botLv && r.botLv.to !== r.botLv.from) extra.push(`<li class="ch">Bots ${r.botLv.to > r.botLv.from ? 'step up' : 'ease off'}: level ${r.botLv.to} of 5</li>`);
  $('endGot').innerHTML = [...items.map((g) => `<li class="lvup">${g.item.icon || '🎁'} ${g.canes ? `${esc(g.item.name)} (had it): +${g.canes}` : `New: ${esc(g.item.name)}`}</li>`), ...extra, ...r.levels.map((l) => `<li class="lvup">Level up! ${l.level} · +${l.reward}</li>`), ...gameGot.map((g) => g.kind === 'challenge' ? `<li class="ch">✓ ${esc(g.text)} · +${g.reward}</li>` : `<li class="badge">${g.icon} ${esc(g.name)} · +${g.reward}</li>`)].join('');
  const todo = progress.challenges().filter((c) => !c.done), nx = progress.nextGoal();
  const li = nextLevelItem(r.after.level);
  $('endNext').textContent = (li ? `Level ${li.level} unlocks: ${li.item.name}. ` : '') + (todo.length ? `Today: ${todo[0].text} (${todo[0].n}/${todo[0].goal}) for ${todo[0].reward} candy canes` : nx ? `Next badge: ${nx.name}, ${nx.text.toLowerCase()} (${Math.min(nx.n, nx.goal)}/${nx.goal})` : 'All today\u2019s challenges done.');
  $('endCanesN').textContent = `+${gotCanes.total}`;
  $('endCanesWhy').textContent = Object.entries(gotCanes.why).map(([k, v]) => `${CANE_WHY[k] || k} ${v}`).join(' · ');
  { const mm = match; setTimeout(() => { if (match === mm && mm.state === 'over') { againLabel(); show('end'); } }, 2200); } // see your team cheer first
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
  const scooping = !!input.scoopDown && p.ammo < match.maxBalls(p);
  if (scooping) {
    if (!scoopFrom) { scoopFrom = performance.now(); sfx.scoop(); }
    if (performance.now() - scoopFrom >= SNOW.scoopMs) { if (match.scoop(match.pid)) sfx.made(); scoopFrom = performance.now(); if (p.ammo < match.maxBalls(p)) sfx.scoop(); }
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
    // walk by the real time passed (so a slow computer doesn't make you slow), in small steps so walls still stop you
    const sp = (p.crouch ? SNOW.crouchWalk : SNOW.walk) * match.speedMul(match.pid) * rawDt;
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const n = Math.max(1, Math.ceil(sp / 0.2));
    for (let i = 0; i < n; i++) match.walk(match.pid, (fx * -mz + rx * mx) * sp / n, (fz * -mz + rz * mx) * sp / n);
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
      if (match.practice || match.host) bots.forEach((b) => b.update(match, rawDt)); // my bots (practice, or the attackers I run in Snowman Defense)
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
          // with the slingshot, the camera eases a little further over the shoulder while you draw, so the pull shows past the big head
          slingCam += ((fpGearId === 'sling' && (input.throwDown || (now - lastThrowAt) < 500) ? 1 : 0) - slingCam) * Math.min(1, dt * 6);
          const off = 0.75 + slingCam * 0.4;
          const pivot = { x: p.x + right.x * off, y: py + 0.3 - slingCam * 0.12, z: p.z + right.z * off };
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
        // dizzy wobble after a hit: the view tilts and sways for a moment
        dizzy = Math.max(0, dizzy - dt * 0.55);
        if (dizzy > 0 && p.alive) {
          const w = Math.min(1, dizzy), t = now / 1000;
          camera.rotation.z += Math.sin(t * 6.3) * 0.075 * w;
          camera.rotation.y += Math.sin(t * 4.1) * 0.03 * w;
          camera.rotation.x += Math.sin(t * 5.2 + 1) * 0.02 * w;
        }
        // run faster, see wider
        const fovT = (window.innerWidth > window.innerHeight ? 62 : 78) + (p.slide ? 8 : 0) + (dizzy > 0 ? Math.sin(now / 160) * 2.5 * Math.min(1, dizzy) : 0);
        camera.fov += (fovT - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
        // hand: wind up while charging, punch forward right after a throw
        const c = charge(), since = (now - lastThrowAt) / 1000;
        const fling = since < 0.25 ? Math.sin((since / 0.25) * Math.PI) : 0;
        const isBlaster = fpGearId === 'blaster' || fpGearId === 'cannon', kick = isBlaster && since < 0.12 ? 1 - since / 0.12 : 0;
        if (isBlaster) hand.position.set(handRest.x - 0.05, handRest.y + 0.02 + (input.scoopDown ? -0.25 : 0), handRest.z + kick * 0.06);
        else if (fpGearId === 'sling' && fpGear) { // frame held out in front at eye line, pouch drawn straight back toward the cheek
          const aim = input.throwDown ? 1 : since < 0.6 ? 1 - Math.max(0, since - 0.35) / 0.25 : 0;
          fpDraw = input.throwDown ? Math.min(1, fpDraw + dt / 0.35) : 0;
          const d = input.throwDown ? fpDraw * (0.55 + 0.45 * c) : 0;
          hand.position.set(0.24 - aim * 0.24, -0.36 + aim * 0.2 + (input.scoopDown ? -0.25 : 0), -0.7);
          fpGear.userData.hold = input.throwDown ? new THREE.Vector3(-0.2 * d, 0.55 - 0.2 * d, -0.3 - 1.2 * d) : null;
          if (fpPinch) { fpPinch.visible = input.throwDown || since < 0.5; if (fpGear.userData.hold) fpPinch.position.copy(fpGear.userData.hold).add(new THREE.Vector3(-0.08, 0, -0.1)); }
        } else hand.position.set(handRest.x - c * 0.05, handRest.y + c * 0.08 + (input.scoopDown ? -0.25 : 0), handRest.z + c * 0.18 - fling * 0.25);
        if (fpGear) animateGear(fpGear, { charge: c, sinceThrow: since, scoop: !!input.scoopDown, hasBall: p.ammo > 0 }, now);
        if (fpGearId === 'sling') hand.rotation.set(0, 0, 0); else hand.rotation.set(c * 0.5 - fling * 0.6, 0, -c * 0.2);
        myBall.visible = p.ammo > 0 && since > 0.18 && fpGearId === 'hands';
        hand.visible = p.alive && view === 1;
        if (input.throwDown && p.alive) showArc(throwOrigin(), throwVelocity(c)); else hideArc();
        hud();
        music.hype = match.state === 'play' && (match.mode === 'defense' ? (match.snowman && match.snowman.hp < SNOW.snowmanHp * 0.3) || match.wave >= SNOW.waves - 1 : match.timeLeft() < 30000);
      }
      syncAvatars(dt);
      syncBalls();
      syncPowerUps(now);
      syncMode(now);
      blasterAuto();
      setFpGear(me().ld?.gear || 'hands');
    }
    stepFx(dt);
    if (demoBalls.length) stepDemoBalls(dt, now);
    if (flash > 0) { flash = Math.max(0, flash - dt * 2.5); hemi.intensity = baseHemi * (1 + flash * 3); } else if (hemi.intensity !== baseHemi) hemi.intensity = baseHemi;
    if (quality < 2 || Math.floor(now / 50) % 2) stepSnow(dt, now / 1000);
    if (!$('hud').hidden) watchSpeed(dt);
    if (!match || $('hud').hidden) { // a slow look around the arena behind the menus
      hand.visible = false; hideArc();
      const onHome = !$('home').hidden || !$('store').hidden || !$('goals').hidden;
      showcase.g.visible = onHome;
      if (onHome) {
        const wide = innerWidth / innerHeight;
        const side = wide > 1.1 ? (!$('store').hidden || !$('goals').hidden ? 1.75 : 1.05) : 0; // on a wide screen the character stands to the right of the menu (further right beside the store)
        const dir = SHOW.dir || 1;
        const tall = wide < 0.8 && !$('home').hidden ? 1 : 0; // on an upright phone the menu covers the top half, so the character stands below it
        camera.position.set(SHOW.x - side * dir, 1.35 + tall * 0.85, SHOW.z + (3.7 + tall * 0.6) * dir);
        camera.lookAt(SHOW.x - side * dir, 1.05 + tall * 1.1, SHOW.z);
        let pose = {};
        if (showcase.ch) {
          const inStore = !$('store').hidden, throwing = inStore && tryOn && THROW_CATS.includes(tryOn.cat);
          if (throwing) { // turn three-quarters to the camera and throw toward it
            pose = storeDemo(now);
            const want = 0.55, y = showcase.ch.holder.rotation.y;
            const d = Math.atan2(Math.sin(want - y), Math.cos(want - y));
            showcase.ch.holder.rotation.y = y + d * Math.min(1, dt * 5); storeSpin = showcase.ch.holder.rotation.y;
          } else if (inStore) { storeSpin += dt * 0.7; showcase.ch.holder.rotation.y = storeSpin; } // a slow turn to see every side
          else if (showcase.ch.holder.rotation.y) showcase.ch.holder.rotation.y = 0;
          animateCharacter(showcase.ch, { speed: 0, air: false, slide: false, crouch: false, scoop: false, charge: 0, sinceThrow: 9, hit: 0, dead: false, hasBall: true, cheer: performance.now() < showcase.cheerUntil, sad: false, back: false, ...pose, ...(window.__demo || {}) }, dt);
        }
      } else {
        const a = now / 9000;
        camera.position.set(Math.cos(a) * 17, 6.5, Math.sin(a) * 17);
        camera.lookAt(0, 1, 0);
      }
    } else showcase.g.visible = false;
    renderer.render(scene, camera);
  } catch (e) { report(e); }
}
setVersion(VERSION);
show('home');
applyQuality();
requestAnimationFrame(frame);

// for the automated tests
window.__game = { get match() { return match; }, showcase, get tryOn() { return tryOn; }, demoBalls, dress: (ld) => dressCharacter(showcase.ch, ld), progress, music, get quality() { return quality; }, get bots() { return bots; }, avatars, input, begin, releaseThrow, startThrow, doSuper, setView: (v) => { view = v; }, VERSION, errors, renderer, camera };
