// Barkada Snowball Fight - the Barkada crew: original chibi characters made only in code (no model files).
// Each one is built from shaped pieces hung on the shared skeleton's bones, so every move works on them:
// heads and coats are turned from profiles (like slices on a lathe), faces are flat layers (eye white, iris,
// pupil, shine, lashes, brows, mouth, blush), and ponytails, braids, pompoms and coat hems swing with simple physics.
// Sizes are in the model's units: the head bone's +y points up, its face looks along +z, the head top is about 1.0 up.
import * as THREE from 'three';

const std = new Map();
function mat(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!std.has(k)) std.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.72, ...o }));
  return std.get(k);
}
const flat = new Map();
function flatMat(color, opacity = 1) { // faces: crisp flat colour, drawn on top of the head's surface
  const k = color + ':' + opacity;
  if (!flat.has(k)) flat.set(k, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  return flat.get(k);
}
const lathe = (pts, seg = 18) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const capsule = (r, len) => new THREE.CapsuleGeometry(r, Math.max(0.01, len), 6, 12);
const ball = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);

function maker(bone) {
  return function part(boneName, geo, material, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], opts = {}) {
    const b = typeof boneName === 'string' ? bone(boneName) : boneName; if (!b) return null;
    const m = new THREE.Mesh(geo, typeof material === 'number' ? mat(material, opts.mat || {}) : material);
    m.position.set(...pos); m.rotation.set(...rot); m.scale.set(...scale);
    m.castShadow = opts.shadow !== false; m.receiveShadow = true;
    m.userData.part = true;
    if (opts.outline === false) m.userData.outline = false;
    if (opts.name) { m.name = opts.name; m.userData.base = typeof material === 'number' ? material : 0xffffff; if (typeof material === 'number') m.material = m.material.clone(); }
    if (opts.hatHide) m.userData.hatHide = opts.hatHide; // hidden when a Store hat is on ('hair': only under a hat that covers the head)
    b.add(m);
    return m;
  };
}

// The head: a soft egg with fuller cheeks, turned from a profile. Center about (0, 0.5, 0.05).
const HEAD = { y: 0.5, z: 0.06, rx: 0.56, ry: 0.5, rz: 0.5 };
function headGeo() {
  const pts = [];
  for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + (i / 16) * Math.PI; const bulge = 1 + 0.06 * Math.exp(-Math.pow((a + 0.35) / 0.35, 2)); pts.push([Math.max(0.001, Math.cos(a) * bulge), Math.sin(a)]); }
  const g = lathe(pts, 28); g.scale(HEAD.rx, HEAD.ry, HEAD.rz); return g;
}
// a point on the head's surface, from a turn (left-right) and a tilt (up-down), with the way out of the surface
function onHead(turn, tilt, lift = 0.004) {
  const n = new THREE.Vector3(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt));
  const p = new THREE.Vector3(n.x * HEAD.rx, HEAD.y + n.y * HEAD.ry, HEAD.z + n.z * HEAD.rz);
  const out = new THREE.Vector3(n.x / HEAD.rx, n.y / HEAD.ry, n.z / HEAD.rz).normalize();
  return { p: p.addScaledVector(out, lift), out };
}
// a flat piece lying on the head
function decal(head, geo, color, turn, tilt, { lift = 0.004, sx = 1, sy = 1, spin = 0, opacity = 1, dx = 0, dy = 0 } = {}) {
  const { p, out } = onHead(turn, tilt, lift);
  const m = new THREE.Mesh(geo, flatMat(color, opacity));
  m.position.copy(p); m.lookAt(p.clone().add(out));
  m.rotateZ(spin); m.translateX(dx); m.translateY(dy); m.scale.set(sx, sy, 1);
  m.userData.part = true; m.userData.outline = false; m.castShadow = false;
  head.add(m);
  return m;
}
const circle = new THREE.CircleGeometry(1, 24);
// big friendly eyes in layers: white, iris, pupil, two shines, and a lash line on top
function eyes(head, { iris = 0x5a3a22, lash = 0x241a1a, brow = 0x3a2618, browTilt = 0, mood = 'happy', tilt = 0.02, gap = 0.36, size = 1 } = {}) {
  for (const s of [-1, 1]) {
    const t = s * gap;
    decal(head, circle, 0xffffff, t, tilt, { sx: 0.105 * size, sy: 0.13 * size });
    decal(head, circle, iris, t, tilt, { lift: 0.007, sx: 0.08 * size, sy: 0.105 * size, dy: -0.012 });
    decal(head, circle, 0x14101a, t, tilt, { lift: 0.01, sx: 0.045 * size, sy: 0.062 * size, dy: -0.014 });
    decal(head, circle, 0xffffff, t, tilt, { lift: 0.013, sx: 0.028 * size, sy: 0.028 * size, dx: -0.03 * s * -1, dy: 0.035 });
    decal(head, circle, 0xffffff, t, tilt, { lift: 0.013, sx: 0.013 * size, sy: 0.013 * size, dx: 0.035 * s * -1, dy: -0.045 });
    decal(head, new THREE.RingGeometry(0.92, 1.14, 20, 1, 0.15 * Math.PI, 0.7 * Math.PI), lash, t, tilt, { lift: 0.014, sx: 0.112 * size, sy: 0.14 * size });
    decal(head, new THREE.PlaneGeometry(1, 1), brow, t, tilt + 0.27, { lift: 0.006, sx: 0.12, sy: 0.026, spin: s * (0.12 + browTilt) });
  }
  // blush
  for (const s of [-1, 1]) decal(head, circle, 0xff7f9a, s * 0.6, -0.2, { sx: 0.085, sy: 0.05, opacity: 0.55 });
  // mouth: a smile, a grin or a little 'o'
  if (mood === 'grin') {
    decal(head, new THREE.CircleGeometry(1, 20, Math.PI, Math.PI), 0x6b1f2a, 0, -0.33, { lift: 0.006, sx: 0.1, sy: 0.075 });
    decal(head, new THREE.CircleGeometry(1, 16, Math.PI * 1.1, Math.PI * 0.8), 0xff8c9a, 0, -0.39, { lift: 0.009, sx: 0.05, sy: 0.03 });
  } else if (mood === 'o') decal(head, circle, 0x6b1f2a, 0, -0.33, { lift: 0.006, sx: 0.04, sy: 0.05 });
  else decal(head, new THREE.RingGeometry(0.8, 1, 16, 1, Math.PI * 1.15, Math.PI * 0.7), 0x6b1f2a, 0, -0.27, { lift: 0.006, sx: 0.09, sy: 0.08 });
}
// ears and a little nose
function earsNose(part, skin) {
  for (const s of [-1, 1]) part('head', ball(0.1, 12, 10), skin, [s * 0.56, 0.46, 0.04], [0, 0, 0], [0.55, 1, 0.8]);
  part('head', ball(0.045, 10, 8), 0xf3a98a, [0, 0.38, 0.555], [0, 0, 0], [1.2, 0.8, 0.7], { outline: false });
}
// a puffy coat: body turned from a profile, a collar, a zip, and a hem that swings as you run
function coat(part, color, trim, { hem = true, long = false, name = 'Crew_Body' } = {}) {
  part('chest', lathe([[0.0, -0.05], [0.33, -0.04], [0.39, 0.1], [0.36, 0.28], [0.24, 0.38], [0.0, 0.4]], 20), color, [0, 0, 0], [0, 0, 0], [1.05, 1, 0.86], { name });
  part('spine', lathe([[0.0, -0.05], [0.37, -0.03], [0.41, 0.12], [0.38, 0.32], [0.0, 0.34]], 20), color, [0, 0, 0], [0, 0, 0], [1.05, 1, 0.88], { name });
  part('chest', new THREE.TorusGeometry(0.27, 0.07, 10, 26), trim, [0, 0.38, 0], [Math.PI / 2, 0, 0], [1, 0.86, 1]);
  part('chest', new THREE.BoxGeometry(0.035, 0.38, 0.02), 0xffd23f, [0, 0.16, 0.33], [0.12, 0, 0], [1, 1, 1], { outline: false });
  if (!hem) return null;
  const skirt = lathe(long ? [[0.38, 0.06], [0.43, -0.12], [0.5, -0.36], [0.53, -0.5]] : [[0.38, 0.05], [0.43, -0.08], [0.47, -0.22]], 22);
  const h = part('hips', skirt, color, [0, 0.12, 0], [0, 0, 0], [1.02, 1, 0.9], { name, mat: { side: THREE.DoubleSide } });
  part(h, new THREE.TorusGeometry(long ? 0.53 : 0.47, 0.04, 6, 28), trim, [0, long ? -0.5 : -0.22, 0], [Math.PI / 2, 0, 0]);
  return h;
}
function limbs(part, { sleeve, cuff, hand, pants, boot, bootTrim, name = 'Crew_Body', legName = 'Crew_LegLeft', mitten = true }) {
  for (const s of ['l', 'r']) {
    part('upperarm' + s, capsule(0.105, 0.16), sleeve, [0, 0.12, 0], [0, 0, 0], [1, 1, 1], { name });
    part('lowerarm' + s, capsule(0.1, 0.17), sleeve, [0, 0.13, 0], [0, 0, 0], [1, 1, 1], { name });
    part('lowerarm' + s, new THREE.TorusGeometry(0.1, 0.035, 8, 16), cuff, [0, 0.25, 0], [Math.PI / 2, 0, 0]);
    part('hand' + s, ball(mitten ? 0.12 : 0.1), hand, [0, 0.03, 0.01], [0, 0, 0], [1, 1.1, 0.85]);
    part('hand' + s, ball(0.05), hand, [s === 'l' ? 0.1 : -0.1, 0.0, 0.03]);
    part('upperleg' + s, capsule(0.115, 0.14), pants, [0, 0.11, 0], [0, 0, 0], [1, 1, 1], { name: legName });
    part('lowerleg' + s, capsule(0.105, 0.06), pants, [0, 0.06, 0], [0, 0, 0], [1, 1, 1], { name: legName });
    part('foot' + s, lathe([[0.0, -0.2], [0.13, -0.18], [0.15, 0.0], [0.13, 0.17], [0.0, 0.2]], 14), boot, [0, 0.08, 0.04], [Math.PI / 2, 0, 0], [1, 1.1, 0.95]);
    part('foot' + s, new THREE.TorusGeometry(0.12, 0.04, 8, 16), bootTrim, [0, -0.05, 0.04], [Math.PI / 2, 0, 0], [1, 0.85, 1]);
  }
}
// hair that sits on the head: a cap over the top and back, with a fringe
function hairCap(part, color, { fringe = 'side', back = 1, wrap = 0.72 } = {}) {
  const cap = new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.56);
  part('head', cap, color, [0, HEAD.y + 0.02, HEAD.z - 0.04], [-0.42, 0, 0], [HEAD.rx + 0.045, HEAD.ry + 0.05, HEAD.rz + 0.05], { hatHide: 'hair' });
  const backG = new THREE.SphereGeometry(1, 24, 16, Math.PI * (1.5 - wrap * 0.72), Math.PI * 2 * wrap * 0.72, Math.PI * 0.3, Math.PI * 0.42 * back); // around the back, leaving the face open
  part('head', backG, color, [0, HEAD.y, HEAD.z - 0.02], [0, 0, 0], [HEAD.rx + 0.05, HEAD.ry + 0.04, HEAD.rz + 0.06]);
  // fringe: soft locks across the forehead
  const locks = fringe === 'side' ? [[-0.46, 0.6, 0.85, -0.6], [-0.22, 0.66, 0.8, -0.35], [0.04, 0.68, 0.72, -0.2], [0.3, 0.64, 0.66, 0.05]]
    : fringe === 'straight' ? [[-0.4, 0.64, 0.7, 0], [-0.14, 0.68, 0.7, 0], [0.14, 0.68, 0.7, 0], [0.4, 0.64, 0.7, 0]] : [[-0.3, 0.68, 0.6, -0.2], [0.3, 0.68, 0.6, 0.2]];
  for (const [turn, tilt, k, spin] of locks) {
    const { p, out } = onHead(turn, tilt, 0.02);
    const m = part('head', ball(0.17, 12, 10), color, [p.x, p.y, p.z], [0, 0, 0], [0.9 * k, 0.55 * k, 0.45]);
    m.lookAt(m.parent.localToWorld(p.clone().add(out))); m.rotateZ(spin);
  }
}

// ---------- simple physics for hair and pompoms: a chain of points that hangs, swings and springs back ----------
const _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _d = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function chain(model, rootObj, offset, { n = 5, len = 0.13, r = 0.09, color, rest = [0, -1, -0.4], stiff = 0.06, taper = 0.85, tip = null, name }) {
  const meshes = [];
  for (let i = 0; i < n; i++) {
    const rr = r * Math.pow(taper, i);
    const m = new THREE.Mesh(i === n - 1 && tip ? tip.geo : ball(rr, 12, 10), mat(i === n - 1 && tip ? tip.color : color));
    if (i < n - 1 || !tip) m.scale.set(1, 1.35, 1);
    m.castShadow = true; m.userData.follow = true; m.userData.part = false;
    if (name) { m.name = name; }
    model.add(m); meshes.push(m);
  }
  if (rootObj.userData) rootObj.userData.keep = true; // the chain hangs from it: keep it its own piece
  return { model, rootObj, offset: new THREE.Vector3(...offset), rest: new THREE.Vector3(...rest).normalize(), n, len, stiff, meshes, pts: null, prev: null };
}
export function stepChains(ch, dt) {
  const list = ch.chains;
  if (!list?.length) return;
  ch.model.updateMatrixWorld(true);
  const scale = ch.model.getWorldScale(_w).x;
  for (const c of list) {
    const root = c.rootObj.localToWorld(_d.copy(c.offset));
    const dir = c.rest.clone().applyQuaternion(c.rootObj.getWorldQuaternion(_q));
    const L = c.len * scale;
    if (!c.pts || c.pts[0].distanceTo(root) > 1.2) { // start (or after a jump across the map): hang straight
      c.pts = []; c.prev = [];
      for (let i = 0; i < c.n; i++) { const p = root.clone().addScaledVector(dir, L * (i + 0.5)); c.pts.push(p); c.prev.push(p.clone()); }
    }
    const h = Math.min(dt, 1 / 30), f = h * 60; // the same feel at any frame rate
    const keep = Math.pow(0.9, f), pull = 1 - Math.pow(1 - c.stiff, f);
    let anchor = root;
    for (let i = 0; i < c.n; i++) {
      const p = c.pts[i], v = p.clone().sub(c.prev[i]).multiplyScalar(keep);
      c.prev[i].copy(p);
      p.add(v); p.y -= 9.8 * h * h * 2 * scale;
      const rest = anchor.clone().addScaledVector(dir, L); // springs back toward its hanging shape
      p.lerp(rest, pull);
      // keep each link its length from the one before
      const d = p.clone().sub(anchor), l = d.length() || 1;
      p.copy(anchor).addScaledVector(d, L / l);
      anchor = p;
    }
    // place the balls in the model's space, stretched along the chain
    let prev = root;
    for (let i = 0; i < c.n; i++) {
      const m = c.meshes[i], p = c.pts[i];
      const mid = prev.clone().lerp(p, 0.6);
      m.position.copy(c.model.worldToLocal(mid.clone()));
      const a = c.model.worldToLocal(prev.clone()), b = c.model.worldToLocal(p.clone());
      m.quaternion.setFromUnitVectors(_up, b.sub(a).normalize());
      prev = p;
    }
  }
}
// A part that swings as the body moves (a coat hem): leans back when you run, wobbles when you stop.
function swinger(obj, k = 1) { obj.userData.swing = true; return { obj, k, ax: 0, az: 0, vx: 0, vz: 0, last: null }; }
// A Store cape for the characters made in code: a soft cloth from the shoulders that swings when they run.
// Hidden until a coloured cape is picked (their own look has no cape).
export function codeCape(bone) {
  const chest = bone('chest'); if (!chest) return null;
  const pivot = new THREE.Group(); pivot.position.set(0, 0.36, -0.06); chest.add(pivot);
  const geo = new THREE.CylinderGeometry(0.36, 0.62, 0.95, 20, 4, true, Math.PI / 2 + 0.3, Math.PI - 0.6);
  geo.translate(0, -0.475, 0);
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xd8333f, roughness: 0.85, side: THREE.DoubleSide }));
  cloth.scale.set(1.08, 1, 0.82); cloth.name = 'Crew_CapeCloth'; cloth.userData.codeCape = true; cloth.userData.outline = false; cloth.userData.part = true; cloth.castShadow = true;
  const clasp = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.4, metalness: 0.3 }));
  clasp.rotation.set(-Math.PI / 2, 0, 0); clasp.scale.set(1.15, 1, 0.9); clasp.userData.codeCape = true; clasp.userData.outline = false;
  pivot.add(cloth, clasp);
  pivot.visible = false; pivot.userData.codeCapeRoot = true;
  return swinger(pivot, 1.6);
}
export function stepSwings(ch, dt) {
  if (!ch.swings?.length) return;
  const h = Math.max(1 / 120, Math.min(dt, 1 / 20));
  for (const s of ch.swings) {
    const p = s.obj.parent.getWorldPosition(new THREE.Vector3());
    if (!s.last) { s.last = p; continue; }
    const v = p.clone().sub(s.last).divideScalar(h); s.last = p;
    if (v.length() > 20) continue; // a jump across the map
    const inv = ch.model.getWorldQuaternion(new THREE.Quaternion()).invert();
    v.applyQuaternion(inv);
    const tx = Math.max(-0.45, Math.min(0.45, -v.z * 0.09)), tz = Math.max(-0.35, Math.min(0.35, v.x * 0.07));
    s.vx += ((tx - s.ax) * 60 - s.vx * 9) * h; s.vz += ((tz - s.az) * 60 - s.vz * 9) * h;
    s.ax += s.vx * h; s.az += s.vz * h;
    s.obj.rotation.x = s.ax * (s.k || 1); s.obj.rotation.z = s.az * (s.k || 1);
  }
}

// ---------- the crew ----------
const SKIN = { light: 0xffdcc0, tan: 0xf2c29b, brown: 0xc68a5e };
function common(bone, model, look) {
  const part = maker(bone);
  const head = bone('head');
  part('head', headGeo(), look.skin, [0, HEAD.y, HEAD.z]);
  earsNose(part, look.skin);
  eyes(head, look.eyes || {});
  return { part, head };
}

// Migs: the brave one. Spiky black hair, an orange puffer jacket, jeans and red boots. Big grin.
function buildMigs(bone, model) {
  const { part } = common(bone, model, { skin: SKIN.tan, eyes: { iris: 0x4a2c18, mood: 'grin', browTilt: 0.15 } });
  hairCap(part, 0x1d1a1f, { fringe: 'straight', back: 0.75, wrap: 0.6 });
  for (let i = 0; i < 9; i++) { // spikes
    const turn = -0.9 + (i % 5) * 0.45 + (i >= 5 ? 0.22 : 0), tilt = i >= 5 ? 0.95 : 0.6;
    const { p, out } = onHead(turn, tilt, 0.09);
    const m = part('head', new THREE.ConeGeometry(0.15, 0.42, 7), 0x1d1a1f, [p.x, p.y, p.z], [0, 0, 0], [1, 1, 0.8], { hatHide: 'hair', mat: { flatShading: true } });
    m.quaternion.setFromUnitVectors(_up, out.clone().add(new THREE.Vector3(0, 0.6, -0.5)).normalize());
  }
  const hem = coat(part, 0xff7a1a, 0xfff2e0);
  limbs(part, { sleeve: 0xff7a1a, cuff: 0xfff2e0, hand: 0x2d6cdf, pants: 0x3456a6, boot: 0xd8333f, bootTrim: 0xffffff });
  return { chains: [], swings: hem ? [swinger(hem)] : [] };
}
// Lia: the quick one. A long ponytail that swings, a pink coat with white fur, earmuffs.
function buildLia(bone, model) {
  const { part } = common(bone, model, { skin: SKIN.light, eyes: { iris: 0x3b7bd8, size: 1.08 } });
  const HAIR = 0x5a3320;
  hairCap(part, HAIR, { fringe: 'side' });
  for (const s of [-1, 1]) { part('head', ball(0.15, 14, 12), 0xffffff, [s * 0.58, 0.5, 0.02], [0, 0, 0], [0.6, 1, 1]); }
  part('head', new THREE.TorusGeometry(0.6, 0.03, 6, 24, Math.PI), 0xff6fb0, [0, 0.5, 0.0], [0, 0, 0], [1, 1.02, 1], { hatHide: 'hair' });
  const tie = part('head', ball(0.08), 0xff6fb0, [0, 0.86, -0.5]);
  const hem = coat(part, 0xff8fbd, 0xffffff);
  limbs(part, { sleeve: 0xff8fbd, cuff: 0xffffff, hand: 0xffffff, pants: 0xf2f2f8, boot: 0x8a4b2a, bootTrim: 0xfff6e6 });
  const tail = chain(model, tie, [0, 0, -0.06], { n: 8, len: 0.14, r: 0.12, color: HAIR, rest: [0, -1, -0.55], stiff: 0.07, taper: 0.92 });
  return { chains: [tail], swings: hem ? [swinger(hem)] : [] };
}
// Jojo: the funny one. Round glasses, a green beanie with a bouncing pompom, a chunky knit sweater.
function buildJojo(bone, model) {
  const { part, head } = common(bone, model, { skin: SKIN.brown, eyes: { iris: 0x2b1a10, size: 0.9, mood: 'o' } });
  hairCap(part, 0x24180f, { fringe: 'none', back: 0.7, wrap: 0.6 });
  // glasses: two rings and a bridge
  for (const s of [-1, 1]) { const { p, out } = onHead(s * 0.36, 0.02, 0.05); const g = part('head', new THREE.TorusGeometry(0.13, 0.02, 6, 20), 0x222833, [p.x, p.y, p.z], [0, 0, 0], [1, 1, 1], { outline: false }); g.lookAt(head.localToWorld(p.clone().add(out))); }
  part('head', new THREE.BoxGeometry(0.12, 0.02, 0.02), 0x222833, [0, 0.52, 0.57], [0, 0, 0], [1, 1, 1], { outline: false });
  // his own beanie (Store hats replace it)
  part('head', new THREE.SphereGeometry(0.62, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0x2fa14b, [0, 0.66, 0.0], [-0.12, 0, 0], [1, 0.7, 1], { hatHide: true });
  const rim = part('head', new THREE.TorusGeometry(0.6, 0.08, 10, 28), 0x1e7a36, [0, 0.67, 0.02], [Math.PI / 2 - 0.12, 0, 0], [1, 1, 1], { hatHide: true });
  const top = part('head', ball(0.02), 0x2fa14b, [0, 1.08, -0.08], [0, 0, 0], [1, 1, 1], { hatHide: true, outline: false });
  const hem = coat(part, 0x2b9c8f, 0xf5e6c8);
  part('spine', new THREE.TorusGeometry(0.4, 0.04, 6, 26), 0xf5e6c8, [0, 0.12, 0], [Math.PI / 2, 0, 0], [1.03, 0.87, 1], { outline: false }); // knit stripe
  limbs(part, { sleeve: 0x2b9c8f, cuff: 0xf5e6c8, hand: 0xffc23f, pants: 0x6b4a2b, boot: 0x3a2a20, bootTrim: 0xf5e6c8 });
  const pom = chain(model, top, [0, 0, 0], { n: 2, len: 0.1, r: 0.05, color: 0x2fa14b, rest: [0, 1, -0.3], stiff: 0.25, tip: { geo: ball(0.15, 14, 12), color: 0xffffff } });
  pom.hatHide = true;
  return { chains: [pom], swings: hem ? [swinger(hem)] : [], rim };
}
// Bea: the clever one. Twin braids that swing, a long purple coat that flares, star hair clips.
function buildBea(bone, model) {
  const { part } = common(bone, model, { skin: SKIN.tan, eyes: { iris: 0x7a3fc8, size: 1.05, browTilt: -0.05 } });
  const HAIR = 0x15121c;
  hairCap(part, HAIR, { fringe: 'straight' });
  const roots = [];
  for (const s of [-1, 1]) {
    roots.push(part('head', ball(0.1), HAIR, [s * 0.55, 0.28, -0.08]));
    part('head', new THREE.OctahedronGeometry(0.07), 0xffd23f, [s * 0.45, 0.82, 0.25], [0.4, 0.4, 0], [1, 1, 0.5], { outline: false, mat: { emissive: 0x7a5a00 } });
  }
  const hem = coat(part, 0x7a4fd1, 0xe8dcff, { long: true });
  limbs(part, { sleeve: 0x7a4fd1, cuff: 0xe8dcff, hand: 0xffffff, pants: 0x2a2440, boot: 0x2a2440, bootTrim: 0xe8dcff });
  const braids = roots.map((r, i) => chain(model, r, [0, -0.04, 0], { n: 7, len: 0.12, r: 0.085, color: HAIR, rest: [i ? -0.35 : 0.35, -1, 0.25], stiff: 0.06, taper: 0.95, tip: { geo: ball(0.075), color: 0xffd23f } }));
  return { chains: braids, swings: hem ? [swinger(hem)] : [] };
}
// Kuya Ben: the big brother. A cap worn backwards, a red plaid jacket, a calm smile.
function buildBen(bone, model) {
  const { part } = common(bone, model, { skin: SKIN.brown, eyes: { iris: 0x2b1a10, size: 0.92, browTilt: 0.05 } });
  hairCap(part, 0x1b1410, { fringe: 'side', back: 0.75, wrap: 0.6 });
  part('head', new THREE.SphereGeometry(0.6, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0x2d3a8c, [0, 0.72, -0.02], [-0.1, 0, 0], [1, 0.62, 1], { hatHide: true });
  part('head', new THREE.CylinderGeometry(0.3, 0.32, 0.04, 18, 1, false, 0, Math.PI), 0x2d3a8c, [0, 0.74, -0.5], [0.15, Math.PI / 2, 0], [1, 1, 1.4], { hatHide: true }); // the peak, at the back
  const hem = coat(part, 0xc92a35, 0x2a1d1d);
  for (const y of [0.05, 0.2, 0.33]) part('chest', new THREE.TorusGeometry(0.385, 0.018, 6, 26), 0x2a1d1d, [0, y, 0], [Math.PI / 2, 0, 0], [1.05, 0.87, 1], { outline: false }); // plaid lines
  limbs(part, { sleeve: 0xc92a35, cuff: 0x2a1d1d, hand: 0x6b4a2b, pants: 0x3c4a5a, boot: 0x6b4a2b, bootTrim: 0x2a1d1d, mitten: false });
  return { chains: [], swings: hem ? [swinger(hem)] : [] };
}

export const CREW = [
  { id: 'migs', name: 'Migs', build: buildMigs },
  { id: 'lia', name: 'Lia', build: buildLia },
  { id: 'jojo', name: 'Jojo', build: buildJojo },
  { id: 'bea', name: 'Bea', build: buildBea },
  { id: 'ben', name: 'Kuya Ben', build: buildBen },
];
