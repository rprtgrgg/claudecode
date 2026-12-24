// Barkada Snowball Fight - the characters you can play. Models and moves by Kay Lousberg (KayKit Adventurers,
// CC0 public domain: free to use, credit not required, credited anyway). Weapons were taken out; each player gets
// a scarf in their colour and a snowball in hand.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CREW, stepChains, stepSwings, codeCape } from './crew.js?v=12';

export const CHARACTERS = [
  // the Barkada crew: made for this game, in code
  ...CREW.map((c) => ({ id: c.id, name: c.name, original: true })),
  { id: 'pip', name: 'Pip the Snow Kid', original: true },
  { id: 'yuki', name: 'Yuki the Yeti', original: true },
  // classic adventurers (free models by Kay Lousberg)
  { id: 'knight', name: 'Snow Knight' },
  { id: 'barbarian', name: 'Viking' },
  { id: 'mage', name: 'Frost Wizard' },
  { id: 'rogue', name: 'Rogue' },
  { id: 'rogue_hooded', name: 'Hooded Ranger' },
];
// Originals made for this game, in code: they borrow only the skeleton, so the same moves play on them.
const ORIGINALS = { pip: buildPip, yuki: buildYuki, ...Object.fromEntries(CREW.map((c) => [c.id, c.build])) };
export const charIndex = (id) => Math.max(0, CHARACTERS.findIndex((c) => c.id === id));

const HEIGHT = 1.78; // metres, about the size of the game's players
const base = new URL('../models/', import.meta.url);
const loader = new GLTFLoader();
const cache = new Map();
let moves = null;
export function loadMoves() {
  if (!moves) moves = loader.loadAsync(new URL(`moves.glb?v=${VERSION_TAG}`, base).href).then((g) => Object.fromEntries(g.animations.map((a) => [a.name, a])));
  return moves;
}
export let VERSION_TAG = 3;
export function setVersion(v) { VERSION_TAG = v; }
export function loadCharacter(id) {
  if (ORIGINALS[id]) id = 'rogue'; // the originals only need a skeleton to hang their parts on
  if (!cache.has(id)) cache.set(id, loader.loadAsync(new URL(`${id}.glb?v=${VERSION_TAG}`, base).href));
  return cache.get(id);
}
export function preloadAll() { return Promise.all([loadMoves(), ...CHARACTERS.map((c) => loadCharacter(c.id))]); }

const ballMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, emissive: 0x9ab4c8, emissiveIntensity: 0.18 });
const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });

// A ready-to-animate character. Returns null until the files have loaded (the caller shows a stand-in meanwhile).
export async function makeCharacter(id, color) {
  const [gltf, clips] = await Promise.all([loadCharacter(id), loadMoves()]);
  const model = cloneSkinned(gltf.scene);
  if (ORIGINALS[id]) { // hide the borrowed body and build ours on the same bones
    model.traverse((o) => { if (o.isMesh) o.userData.borrowed = true; });
    model.traverse((o) => { if (o.userData.borrowed) o.visible = false; });
    var physics = ORIGINALS[id]((n) => model.getObjectByName(n), model) || {};
    const cape = codeCape((n) => model.getObjectByName(n)); // so Store capes show on them too
    if (cape) { physics.swings = [...(physics.swings || []), cape]; physics.capeRoot = cape.obj; }
    mergeStill(model); // dozens of little pieces become a few meshes: far fewer draw calls on a phone
  }
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true; o.receiveShadow = true;
      o.frustumCulled = false; // skinned meshes move outside their resting box
      if (o.material && !o.material.userData.tuned) { o.material = o.material.clone(); o.material.roughness = 0.75; o.material.metalness = 0; o.material.userData.tuned = true; }
    }
  });
  const holder = new THREE.Group();
  holder.add(model);
  model.scale.setScalar(HEIGHT / 2.4);
  model.rotation.y = Math.PI; // the models face +z; the game's players face -z
  const bone = (n) => model.getObjectByName(n);
  // a scarf in the player's colour, so friends can tell who is who
  const c = new THREE.Color(color);
  const scarfMat = new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
  const stripe = new THREE.MeshStandardMaterial({ color: c.clone().lerp(new THREE.Color(0xffffff), 0.6), roughness: 0.85 });
  const scarf = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.12, 10, 24), scarfMat); ring.rotation.x = Math.PI / 2; ring.scale.set(1, 1, 0.8); scarf.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.045, 8, 24), stripe); ring2.rotation.x = Math.PI / 2; ring2.position.y = 0.02; ring2.scale.set(1.12, 1.12, 0.8); scarf.add(ring2);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.08), scarfMat); tail.position.set(0.16, -0.32, 0.3); tail.rotation.set(0.25, 0, 0.12); scarf.add(tail);
  const tail2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.09), stripe); tail2.position.set(0.16, -0.5, 0.31); tail2.rotation.copy(tail.rotation); scarf.add(tail2);
  scarf.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scarf.userData.tails = [tail, tail2];
  const head = bone('head');
  if (head) { scarf.position.set(0, -0.08, 0); head.parent.add(scarf); scarf.position.copy(head.position).add(new THREE.Vector3(0, -0.12, 0.02)); }
  // the snowball in the right hand
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), ballMat);
  ball.castShadow = true;
  (bone('handslotr') || bone('handr') || model).add(ball);
  // snow that sticks on you when you're hit
  const stuck = [];
  const mixer = new THREE.AnimationMixer(model);
  const act = {};
  for (const [name, clip] of Object.entries(clips)) act[name] = mixer.clipAction(clip);
  for (const n of ['Jump_Start', 'Jump_Land', 'Hit_A', 'Hit_B', 'Death_A', 'Dodge_Forward', 'Throw']) { act[n].setLoop(THREE.LoopOnce); act[n].clampWhenFinished = true; }
  return { id, holder, model, capeRoot: physics?.capeRoot || null, mixer, act, ball, scarf, scarfMats: [scarfMat, stripe], teamColor: color, stuck, chains: physics?.chains || [], swings: physics?.swings || [], cur: null, curName: '', throwState: 'none', lastAir: false, hitUntil: 0, landUntil: 0, deadPlayed: false, oneShot: null };
}

function play(ch, name, fade = 0.18, opts = {}) {
  const a = ch.act[name];
  if (!a) return;
  if (ch.curName === name && !opts.restart) return;
  a.enabled = true;
  a.setEffectiveTimeScale(opts.speed || 1);
  a.setEffectiveWeight(1);
  if (opts.restart || ch.curName !== name) a.reset();
  if (opts.at !== undefined) a.time = opts.at;
  a.paused = !!opts.paused;
  if (ch.cur && ch.cur !== a) ch.cur.crossFadeTo(a, fade, false);
  a.play();
  ch.cur = a; ch.curName = name;
}

// s: { speed, air, vy, slide, crouch, scoop, charge, sinceThrow, hit (0..1, 1 = just hit), dead, hasBall, cheer, sad, back }
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3();
function aimArm(ch, raise) {
  const upper = ch.model.getObjectByName('upperarmr'), lower = ch.model.getObjectByName('lowerarmr'), wrist = ch.model.getObjectByName('wristr');
  if (!upper || !lower) return;
  ch.holder.updateMatrixWorld(true);
  _dir.set(0.15, raise, 1).normalize().applyQuaternion(ch.model.getWorldQuaternion(_q1)); // forward, a touch toward the middle
  upper.parent.getWorldQuaternion(_q2).invert();
  upper.quaternion.copy(_q2.multiply(_q1.setFromUnitVectors(_up, _dir)));
  lower.quaternion.identity(); if (wrist) wrist.quaternion.identity();
}
export function animateCharacter(ch, s, dt) {
  const now = performance.now();
  // one-shot moves that play over everything until they end
  if (s.dead) {
    if (!ch.deadPlayed) { play(ch, 'Death_A', 0.1, { restart: true }); ch.deadPlayed = true; }
  } else {
    ch.deadPlayed = false;
    if (s.cheer) play(ch, 'Cheer', 0.25);
    else if (s.sad) play(ch, 'Sit_Floor_Idle', 0.4);
    else if (s.slide) play(ch, 'Dodge_Forward', 0.08, { speed: 0.62 });
    else if (s.air) play(ch, s.vy > 1 ? 'Jump_Start' : 'Jump_Idle', 0.15);
    else if (ch.lastAir) { ch.landUntil = now + 250; play(ch, 'Jump_Land', 0.08, { restart: true, speed: 1.6 }); }
    else if (s.charge > 0 && ch.gearId !== 'sling') { // wind up and hold the arm back
      if (ch.throwState !== 'charge') { play(ch, 'Throw', 0.12, { restart: true, speed: 1.3 }); ch.throwState = 'charge'; }
      const a = ch.act.Throw;
      if (a.time >= THROW_COCK) { a.time = THROW_COCK; a.paused = true; }
    } else if (s.sinceThrow < 0.55 && ch.gearId !== 'sling') {
      if (ch.throwState !== 'release') { play(ch, 'Throw', 0.06, { restart: true, at: THROW_COCK, speed: 1.6 }); ch.throwState = 'release'; }
    } else if (s.hit > 0.6 && now > ch.hitUntil - 10) {
      if (ch.curName !== 'Hit_A') { play(ch, 'Hit_A', 0.06, { restart: true, speed: 1.5 }); ch.hitUntil = now + 420; }
    } else if (now < ch.hitUntil || now < ch.landUntil) {
      // let the hit or landing finish
    } else if (s.scoop) play(ch, 'PickUp', 0.2, { speed: 1.2 });
    else if (s.crouch) play(ch, 'PickUp', 0.2, { at: 0.45, paused: true });
    else if (s.speed > 3.0) play(ch, 'Running_A', 0.2, { speed: Math.min(1.25, s.speed / 4.2 + 0.2) });
    else if (s.speed > 0.4) play(ch, s.back ? 'Walking_Backwards' : 'Walking_A', 0.2, { speed: Math.min(1.6, s.speed / 1.9 + 0.3) });
    else play(ch, 'Idle', 0.3);
    if (s.charge <= 0 && s.sinceThrow >= 0.55) ch.throwState = 'none';
  }
  ch.lastAir = s.air;
  if (ch.twist) { // take off last frame's slingshot stance before the moves play again
    ch.model.getObjectByName('chest')?.rotateY(ch.twist); ch.model.getObjectByName('head')?.rotateY(-ch.twist * 0.9); ch.twist = 0;
  }
  ch.mixer.update(dt);
  ch.ball.visible = s.hasBall && (s.charge > 0 || s.sinceThrow > 0.3) && !s.dead && !s.slide && !NO_HAND_BALL.includes(ch.gearId);
  // the blaster and the cannon: hold the arm up and point it forward while firing
  if (AIMED.includes(ch.gearId) && !s.dead && !s.slide && (s.charge > 0 || s.sinceThrow < 0.8)) aimArm(ch, s.sinceThrow < 0.14 ? 0.05 + (1 - s.sinceThrow / 0.14) * 0.25 : 0.05);
  stepSwings(ch, dt); stepChains(ch, dt); // swinging hair, pompoms and coat hems
  if (ch.gearId === 'sling') slingBody(ch, s, dt);
  else if (ch.gear) animateGear(ch.gear, s, now);
  // scarf ends and hats sway as you move
  const sway = Math.sin(now / 170) * (0.06 + Math.min(1, s.speed / 4) * 0.12);
  const tails = ch.scarf?.userData.tails;
  if (tails) { tails[0].rotation.x = 0.25 + Math.min(1, s.speed / 4) * 0.5 + sway; tails[1].rotation.x = tails[0].rotation.x; tails[0].rotation.z = 0.12 + sway * 0.6; }
  if (ch.hat) { ch.hat.rotation.z = Math.sin(now / 240) * 0.03 * (1 + s.speed / 2); ch.hat.rotation.x = -Math.min(1, s.speed / 4) * 0.12 + (s.air ? 0.1 : 0); }
  // snow stuck on the body melts away
  for (let i = ch.stuck.length - 1; i >= 0; i--) {
    const m = ch.stuck[i]; m.userData.age += dt;
    if (m.userData.age > 3.5) { m.parent.remove(m); ch.stuck.splice(i, 1); } else if (m.userData.age > 2.5) m.scale.multiplyScalar(1 - dt * 2.5);
  }
}
// the moment in the throw where the arm is cocked back (seconds into the Throw move)
export let THROW_COCK = 0.55;
export function setThrowCock(t) { THROW_COCK = t; }

// Stick a blob of snow on the body where a snowball hit (head or chest).
export function stickSnow(ch, head) {
  const b = ch.model.getObjectByName(head ? 'head' : 'chest');
  if (!b) return;
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12 + Math.random() * 0.08, 1), snowMat);
    m.position.set((Math.random() - 0.5) * 0.5, (head ? 0.45 : 0.35) + (Math.random() - 0.5) * 0.4, 0.35 + Math.random() * 0.1);
    m.scale.set(1, 0.7, 0.6);
    m.userData.age = 0;
    b.add(m);
    ch.stuck.push(m);
  }
}

// The code-made characters are built from many small pieces (a hundred or so), and each piece is a draw call: too
// many for a phone with ten players. So the pieces that sit still on a bone are joined into a few skinned meshes,
// each vertex tied fully to its piece's bone. Pieces stay apart by kind of material, by name (outfit colours) and by
// hat rule; each piece's colour is kept per vertex. Swinging and dangling pieces stay their own meshes.
function mergeStill(model) {
  let body = null;
  model.traverse((o) => { if (!body && o.isSkinnedMesh && o.skeleton) body = o; });
  if (!body) return;
  model.updateMatrixWorld(true);
  const bones = body.skeleton.bones, bindInv = body.bindMatrix.clone().invert();
  const groups = new Map();
  model.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.userData.borrowed || o.userData.keep || o.userData.swing || o.userData.follow) return;
    if (!o.parent?.isBone || o.children.length || Array.isArray(o.material) || bones.indexOf(o.parent) < 0) return;
    const m = o.material;
    const key = [m.type, m.flatShading ? 1 : 0, m.side, m.transparent ? 1 : 0, m.opacity, m.roughness, m.metalness, m.polygonOffset ? m.polygonOffsetFactor : 'n', m.depthWrite ? 1 : 0, o.name, o.userData.hatHide || '', o.userData.part ? 1 : 0, o.userData.outline === false ? 0 : 1, o.castShadow ? 1 : 0].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  for (const list of groups.values()) {
    const first = list[0], geos = [];
    for (const o of list) {
      const bi = bones.indexOf(o.parent);
      o.updateMatrix();
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.applyMatrix4(o.matrix); // into the bone's space
      g.applyMatrix4(bindInv.clone().multiply(body.skeleton.boneInverses[bi].clone().invert())); // then to where the skin expects it
      const n = g.attributes.position.count, col = new Float32Array(n * 3), idx = new Uint16Array(n * 4), w = new Float32Array(n * 4), c = o.material.color;
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; idx[i * 4] = bi; w[i * 4] = 1; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
      geos.push(g);
    }
    const geo = mergeGeometries(geos); if (!geo) continue;
    const mat = first.material.clone(); mat.color.set(0xffffff); mat.vertexColors = true;
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.name = first.name; Object.assign(mesh.userData, first.userData);
    if (first.name) mesh.userData.base = 0xffffff; // the outfit colour multiplies the colours kept per vertex
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.frustumCulled = false;
    mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion); mesh.scale.copy(body.scale);
    body.parent.add(mesh);
    mesh.bind(body.skeleton, body.bindMatrix);
    for (const o of list) o.parent.remove(o);
  }
}

// ---------- a coloured outline around a character (green = your team, red = the other team) ----------
// Drawn as a slightly bigger copy turned inside out, pushed out a fixed number of pixels, so it stays visible far away.
export const OUTLINE = { res: { value: new THREE.Vector2(1280, 720) }, px: { value: 3.2 } };
function outlineMaterial(color) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRes = OUTLINE.res; sh.uniforms.uPx = OUTLINE.px;
    sh.vertexShader = 'uniform vec2 uRes; uniform float uPx;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_SKINNING
      vec4 cn = projectionMatrix * vec4(normalMatrix * objectNormal, 0.0); // the real outward normal (BackSide flips transformedNormal)
      if (length(cn.xy) > 0.0001) gl_Position.xy += normalize(cn.xy) * uPx * gl_Position.w * 2.0 / uRes;
      #endif`);
  };
  return m;
}
export function setOutline(ch, color) {
  if (!ch.outlineMat) {
    ch.outlineMat = outlineMaterial(color);
    const meshes = [];
    ch.model.traverse((o) => { if (o.isSkinnedMesh && !o.userData.part) meshes.push(o); });
    const parts = [];
    ch.model.traverse((o) => { if (o.userData.part && o.userData.outline !== false) parts.push(o); });
    const movers = [];
    ch.model.traverse((o) => { if (o.isMesh && (o.userData.follow || o.userData.swing) && o.userData.outline !== false) movers.push(o); });
    for (const o of movers) { // pieces that swing: the outline rides along as a child
      const out = new THREE.Mesh(o.geometry, ch.outlineMat);
      out.scale.setScalar(1.09); out.castShadow = false; out.renderOrder = -0.5; out.userData.outlineOf = true;
      o.add(out);
    }
    for (const o of parts) { // the originals: a slightly bigger copy turned inside out, riding on the part (so it hides with it)
      if (o.userData.swing) continue;
      if (o.isSkinnedMesh) { // joined pieces: pushed out on screen like the other characters' outlines
        const out = new THREE.SkinnedMesh(o.geometry, ch.outlineMat);
        out.bind(o.skeleton, o.bindMatrix); out.frustumCulled = false; out.castShadow = false; out.renderOrder = -0.5; out.userData.outlineOf = true;
        o.add(out); continue;
      }
      const out = new THREE.Mesh(o.geometry, ch.outlineMat);
      out.scale.setScalar(1.09); out.castShadow = false; out.renderOrder = -0.5; out.userData.outlineOf = true;
      o.add(out);
    }
    for (const o of meshes) {
      if (!o.visible) continue;
      const out = new THREE.SkinnedMesh(o.geometry, ch.outlineMat);
      out.userData.src = o.name; out.visible = o.visible; out.userData.srcVisible = o.visible;
      out.bind(o.skeleton, o.bindMatrix);
      out.position.copy(o.position); out.quaternion.copy(o.quaternion); out.scale.copy(o.scale);
      out.frustumCulled = false; out.castShadow = false; out.receiveShadow = false;
      out.renderOrder = -0.5;
      o.parent.add(out);
    }
  }
  ch.outlineMat.color.set(color);
}

// ---------- store items on a character: hats and throwing gear ----------
// Sizes are in the model's own units (the head is about 1.1 wide; its top is about 1.0 above the head bone).
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...o });
export function buildHat(id) {
  const g = new THREE.Group();
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.rotation.set(rx, 0, rz); k.castShadow = true; g.add(k); return k; };
  if (id === 'beanie') {
    const red = M(0xd8333f), white = M(0xffffff, { roughness: 0.9 });
    const dome = add(new THREE.SphereGeometry(0.6, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), red, 0, 0.62); dome.scale.set(1, 0.75, 1);
    add(new THREE.TorusGeometry(0.58, 0.09, 10, 28), white, 0, 0.64, 0, Math.PI / 2);
    add(new THREE.SphereGeometry(0.16, 12, 10), white, 0, 1.12);
  } else if (id === 'santa') {
    const red = M(0xd2202e), white = M(0xffffff, { roughness: 0.95 });
    const cone = add(new THREE.ConeGeometry(0.56, 1.0, 20), red, 0, 1.12, -0.08, -0.35); cone.scale.set(1, 1, 0.95);
    add(new THREE.TorusGeometry(0.56, 0.12, 10, 28), white, 0, 0.66, 0, Math.PI / 2);
    add(new THREE.SphereGeometry(0.15, 12, 10), white, 0, 1.55, -0.32);
  } else if (id === 'antlers') {
    const brown = M(0x8a5a33), nose = M(0xff2b2b, { emissive: 0xff0000, emissiveIntensity: 0.6 });
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.05, 0.07, 0.6, 8), brown, s * 0.32, 1.1, 0, 0, s * -0.35);
      add(new THREE.CylinderGeometry(0.04, 0.05, 0.32, 8), brown, s * 0.5, 1.3, 0, 0, s * -1.1);
      add(new THREE.CylinderGeometry(0.035, 0.045, 0.3, 8), brown, s * 0.38, 1.45, 0, 0, s * 0.3);
    }
    add(new THREE.SphereGeometry(0.11, 12, 10), nose, 0, 0.4, 0.56);
  } else if (id === 'elf') {
    const green = M(0x2fa14b), white = M(0xffffff), gold = M(0xffcc33, { metalness: 0.6, roughness: 0.3 });
    add(new THREE.ConeGeometry(0.55, 1.2, 20), green, 0, 1.2, -0.1, -0.5);
    add(new THREE.TorusGeometry(0.55, 0.08, 10, 28), white, 0, 0.66, 0, Math.PI / 2);
    add(new THREE.SphereGeometry(0.1, 12, 10), gold, 0, 1.68, -0.42);
  } else if (id === 'crown') {
    const ice = M(0x9fe6ff, { emissive: 0x3aa8ff, emissiveIntensity: 0.4, roughness: 0.2, metalness: 0.3 }), gold = M(0xffd24a, { metalness: 0.7, roughness: 0.25 });
    add(new THREE.CylinderGeometry(0.5, 0.48, 0.22, 24, 1, true), gold, 0, 0.95);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(new THREE.ConeGeometry(0.09, 0.32, 6), ice, Math.cos(a) * 0.48, 1.2, Math.sin(a) * 0.48); }
    add(new THREE.OctahedronGeometry(0.12), ice, 0, 1.0, 0.5);
  }
  return g;
}
const AIMED = ['blaster', 'cannon'], NO_HAND_BALL = ['blaster', 'cannon', 'sling', 'shovel'];
export function buildGear(id) {
  const g = new THREE.Group();
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.rotation.set(rx, ry, rz); k.castShadow = true; g.add(k); return k; };
  if (id === 'sling') {
    // a Y-shaped frame (the front hand holds the handle), two rubber bands from the fork tips to a leather pouch.
    // Gear-local: +y up the handle, +z is the shooting direction, so the pouch is drawn back along -z.
    const wood = M(0x8a5a2b), band = M(0xd8333f, { roughness: 0.5 }), leather = M(0x6b3a1e);
    add(new THREE.CylinderGeometry(0.055, 0.065, 0.42, 8), wood, 0, 0.03, 0);
    add(new THREE.SphereGeometry(0.075, 10, 8), wood, 0, 0.24, 0);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.045, 0.055, 0.34, 8), wood, s * 0.1, 0.38, 0, 0, 0, s * -0.55);
      add(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 8), band, s * 0.2, 0.53, 0); // band wrap on each tip
    }
    const strands = [-1, 1].map(() => add(new THREE.CylinderGeometry(0.022, 0.022, 1, 6), band));
    const pouch = add(new THREE.SphereGeometry(0.07, 10, 8), leather); pouch.scale.set(1.5, 1.1, 0.6);
    const shot = add(new THREE.SphereGeometry(0.085, 12, 10), M(0xffffff, { roughness: 0.8 }));
    g.userData = { kind: 'sling', strands, pouch, shot, tips: [new THREE.Vector3(-0.2, 0.55, 0), new THREE.Vector3(0.2, 0.55, 0)], mid: new THREE.Vector3(0, 0.55, 0), hold: null };
    animateGear(g, { charge: 0, sinceThrow: 9 });
  } else if (id === 'blaster') {
    const blue = M(0x2f7de1, { roughness: 0.4 }), white = M(0xf4f8ff, { roughness: 0.4 }), orange = M(0xff8a1e, { roughness: 0.4 });
    const gun = new THREE.Group(); g.add(gun);
    const gadd = (...a) => { const k = add(...a); g.remove(k); gun.add(k); return k; };
    gadd(new THREE.BoxGeometry(0.22, 0.26, 0.62), blue, 0, 0.12, 0.15);
    gadd(new THREE.CylinderGeometry(0.08, 0.08, 0.45, 14), white, 0, 0.17, 0.62, Math.PI / 2);
    gadd(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14), orange, 0, 0.17, 0.86, Math.PI / 2);
    const tank = gadd(new THREE.SphereGeometry(0.16, 14, 10), white, 0, 0.36, 0.05); // the snow tank on top
    gadd(new THREE.BoxGeometry(0.12, 0.28, 0.14), blue, 0, -0.1, -0.05, -0.3);
    const flash = gadd(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }), 0, 0.17, 0.98);
    flash.castShadow = false; flash.visible = false;
    g.userData = { kind: 'blaster', gun, tank, flash };
  } else if (id === 'cannon') {
    // a fat candy-striped tube with a gumdrop on top; it kicks like the blaster
    const red = M(0xe2283a, { roughness: 0.35 }), white = M(0xffffff, { roughness: 0.35 }), mint = M(0x4fd8a0, { roughness: 0.4 }), dark = M(0x3a1720);
    const gun = new THREE.Group(); g.add(gun);
    const gadd = (...a) => { const k = add(...a); g.remove(k); gun.add(k); return k; };
    for (let i = 0; i < 7; i++) gadd(new THREE.CylinderGeometry(0.17 + i * 0.004, 0.17 + i * 0.004, 0.13, 18), i % 2 ? white : red, 0, 0.16, -0.08 + i * 0.13, Math.PI / 2);
    gadd(new THREE.TorusGeometry(0.19, 0.045, 10, 22), mint, 0, 0.16, 0.77);
    gadd(new THREE.CircleGeometry(0.16, 18), dark, 0, 0.16, 0.775);
    gadd(new THREE.SphereGeometry(0.17, 16, 12), red, 0, 0.16, -0.14);
    const tank = gadd(new THREE.SphereGeometry(0.13, 14, 10), mint, 0, 0.36, 0.12);
    gadd(new THREE.BoxGeometry(0.12, 0.26, 0.14), mint, 0, -0.1, 0.02, -0.3);
    const flash = gadd(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }), 0, 0.16, 0.92);
    flash.castShadow = false; flash.visible = false;
    g.userData = { kind: 'blaster', gun, tank, flash };
  } else if (id === 'shovel') {
    // a red snow shovel with a heap of snow on the blade (gone for a moment after each throw)
    const wood = M(0xb9783f), red = M(0xe2283a, { roughness: 0.4 }), edge = M(0xcfd9e4, { roughness: 0.3, metalness: 0.4 }), snow = M(0xffffff);
    add(new THREE.CylinderGeometry(0.04, 0.045, 1.0, 10), wood, 0, 0.1, 0);
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 8), red, 0, -0.42, 0, 0, 0, Math.PI / 2);
    add(new THREE.BoxGeometry(0.5, 0.46, 0.04), red, 0, 0.8, -0.04, -0.18);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.44, 0.13), red, s * 0.25, 0.79, 0.02, -0.18);
    add(new THREE.BoxGeometry(0.52, 0.05, 0.05), edge, 0, 1.03, -0.08, -0.18);
    const heap = new THREE.Group(); g.add(heap);
    for (const [x, y, z, r] of [[-0.1, 0.72, 0.08, 0.13], [0.1, 0.74, 0.08, 0.14], [0, 0.88, 0.05, 0.14], [0.02, 0.77, 0.17, 0.12]]) { const k = add(new THREE.SphereGeometry(r, 12, 9), snow, x, y, z); g.remove(k); heap.add(k); }
    g.userData = { kind: 'shovel', heap };
  }
  return g;
}
// Gear moves. The slingshot works like a real one: at rest the pouch hangs slack under the fork. While aiming the
// back hand pinches the pouch and draws it straight back (u.hold, set by whoever animates the arms). On release
// the fingers just open: the pouch shoots forward through the fork, flaps past it and settles, wobbling.
// The blaster kicks back with a puff at the muzzle, and its snow tank wobbles while you make more snowballs.
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _gq = new THREE.Quaternion();
export function animateGear(g, s, t = performance.now()) {
  const u = g?.userData;
  if (!u || !u.kind) return;
  if (u.kind === 'sling') {
    const st = s.sinceThrow ?? 9, P = u.pouch.position;
    // where a slack pouch hangs: below the fork, whichever way the frame is tilted
    g.getWorldQuaternion(_gq).invert(); _c.set(0, -1, 0).applyQuaternion(_gq).normalize();
    const slack = _b.copy(u.mid).addScaledVector(_c, 0.26);
    if (u.hold && (s.charge || 0) > 0) { P.copy(u.hold); u.from = (u.from || new THREE.Vector3()).copy(u.hold); }
    else if (st < 0.6) {
      const from = u.from || _a.set(0, 0.55, -1.2);
      if (st < 0.045) P.lerpVectors(from, u.mid, st / 0.045); // shoots forward to the fork in a blink
      else { // flies past it, snaps back and wobbles to a stop
        const k = st - 0.045, fwd = Math.sin(k * 26) * Math.exp(-k * 7) * 0.42, side = Math.sin(k * 41) * Math.exp(-k * 9) * 0.06;
        P.lerpVectors(u.mid, slack, Math.min(1, k / 0.5)); P.z += fwd; P.x += side; P.y += Math.abs(fwd) * 0.15;
      }
    } else P.copy(slack);
    u.shot.position.copy(P);
    u.shot.visible = (s.charge || 0) > 0 || st > 0.5;
    u.pouch.lookAt(g.localToWorld(_a.copy(u.mid))); // cupped toward the fork
    u.strands.forEach((k, i) => {
      _a.copy(u.tips[i]);
      k.position.copy(_a).add(P).multiplyScalar(0.5);
      const len = _a.distanceTo(P);
      k.scale.set(1 / Math.max(0.6, Math.sqrt(len / 0.3)), len, 1 / Math.max(0.6, Math.sqrt(len / 0.3))); // thinner as it stretches
      k.quaternion.setFromUnitVectors(_up, _c.subVectors(P, _a).normalize());
    });
  } else if (u.kind === 'shovel') {
    const st = s.sinceThrow ?? 9;
    u.heap.visible = s.hasBall !== false && st > 0.45; u.heap.scale.setScalar(Math.min(1, Math.max(0.01, (st - 0.45) / 0.3)));
  } else if (u.kind === 'blaster') {
    const st = s.sinceThrow ?? 9, kick = st < 0.14 ? 1 - st / 0.14 : 0;
    u.gun.position.set(0, 0, -kick * 0.12);
    u.gun.rotation.x = -kick * 0.18;
    u.flash.visible = st < 0.07; u.flash.scale.setScalar(0.6 + st * 10);
    u.tank.scale.setScalar(s.scoop ? 1 + Math.sin(t / 70) * 0.12 : 1);
  }
}

// How a slingshot is shot (checked against shooting guides): side-on stance, the frame arm straight out toward
// the target with the fork upright at eye level, the other hand pinching the pouch and drawing it straight back
// to the cheek, aim, then just open the fingers. The frame arm stays up for a moment afterwards (follow-through).
const _mq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _tq = new THREE.Quaternion(), _wd = new THREE.Vector3();
const _S = new THREE.Vector3(), _E = new THREE.Vector3(), _T = new THREE.Vector3(), _n = new THREE.Vector3(), _p = new THREE.Vector3(), _h = new THREE.Vector3();
function local(ch, name, out) { const b = ch.model.getObjectByName(name); return b ? ch.model.worldToLocal(b.getWorldPosition(out)) : null; }
function pointBone(ch, bone, dirModel, w) { // turn a bone so it points along a direction given in the model's own space
  if (!bone) return;
  ch.model.getWorldQuaternion(_mq);
  _wd.copy(dirModel).normalize().applyQuaternion(_mq);
  bone.parent.getWorldQuaternion(_pq).invert();
  _tq.copy(_pq).multiply(_q1.setFromUnitVectors(_up, _wd));
  bone.quaternion.slerp(_tq, w);
  bone.updateMatrixWorld(true);
}
function twoBone(ch, side, target, pole, w) { // bend an arm so its hand reaches the target (model space)
  const up = ch.model.getObjectByName('upperarm' + side), lo = ch.model.getObjectByName('lowerarm' + side), wr = ch.model.getObjectByName('wrist' + side);
  if (!up || !lo) return;
  const S = local(ch, 'upperarm' + side, _S), E0 = local(ch, 'lowerarm' + side, _E);
  const a = S.distanceTo(E0), b = E0.distanceTo(local(ch, 'hand' + side, _h));
  const d = Math.min(Math.max(0.05, S.distanceTo(target)), a + b - 0.002);
  _n.subVectors(target, S).normalize();
  _p.copy(pole).addScaledVector(_n, -pole.dot(_n)).normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const E = _E.copy(S).addScaledVector(_n, a * cosA).addScaledVector(_p, a * sinA);
  pointBone(ch, up, _T.subVectors(E, S), w);
  pointBone(ch, lo, _T.copy(S).addScaledVector(_n, d).sub(E), w);
  if (wr) { wr.quaternion.slerp(_tq.identity(), w); wr.updateMatrixWorld(true); }
}
const POLE_R = new THREE.Vector3(-0.7, 0.05, -1), POLE_L = new THREE.Vector3(0.4, -1, 0);
function slingBody(ch, s, dt) {
  const g = ch.gear, u = g?.userData;
  if (!u) return;
  const st = s.sinceThrow ?? 9, aiming = (s.charge || 0) > 0;
  const nowS = performance.now() / 1000;
  if (!aiming) ch.slingT0 = 0; else if (!ch.slingT0) ch.slingT0 = nowS;
  ch.slingIn = aiming ? nowS - ch.slingT0 : 0; // real time, so a slow phone still draws at the same speed
  const active = !s.dead && !s.slide && (aiming || st < 0.75);
  const w = !active ? 0 : aiming ? Math.min(1, ch.slingIn / 0.16) : Math.min(1, (0.75 - st) / 0.25);
  u.hold = null;
  if (w > 0) {
    ch.holder.updateMatrixWorld(true);
    // turn side-on: front shoulder toward the target, head still looking ahead
    const chest = ch.model.getObjectByName('chest'), head = ch.model.getObjectByName('head');
    ch.twist = 0.45 * w;
    if (chest) { chest.rotateY(-ch.twist); chest.updateMatrixWorld(true); }
    if (head) { head.rotateY(ch.twist * 0.9); head.updateMatrixWorld(true); }
    // front arm straight out, fork up near eye level
    const SL = local(ch, 'upperarml', new THREE.Vector3());
    const reach = SL.distanceTo(local(ch, 'lowerarml', _T)) + _T.distanceTo(local(ch, 'handl', _E));
    const grip = _T.set(-0.25, 0.22, 1).normalize(); // in line with the aiming eye, a little raised
    const handAt = new THREE.Vector3().copy(SL).addScaledVector(grip, reach * 0.97);
    twoBone(ch, 'l', handAt, POLE_L, w);
    // hold the frame upright and square to the target, canted a little
    const hl = ch.model.getObjectByName('handl');
    hl.getWorldQuaternion(_pq).invert();
    ch.model.getWorldQuaternion(_mq);
    _tq.copy(_pq).multiply(_mq).multiply(_q2.setFromAxisAngle(_dir.set(0, 0, 1), -0.18));
    g.quaternion.slerp(_tq, w); g.position.set(0, 0.06, 0);
    g.updateMatrixWorld(true);
    // back hand: from the pouch at the fork, straight back to the cheek as the aim builds
    const fork = g.localToWorld(_E.copy(u.mid)); ch.model.worldToLocal(fork);
    const cheek = local(ch, 'head', new THREE.Vector3()).add(_T.set(-0.42, 0.12, 0.26)); // anchor: beside the jaw (the big cartoon head would hide it any higher)
    const draw = aiming ? Math.min(1, ch.slingIn / 0.35) * (0.55 + 0.45 * Math.min(1, s.charge)) : 1;
    const target = new THREE.Vector3().lerpVectors(fork.add(_T.set(0, 0, -0.12)), cheek, draw);
    if (!aiming) target.add(_T.set(-0.05, 0.03, -0.06).multiplyScalar(Math.min(1, st / 0.1))); // fingers open and the hand drifts back
    twoBone(ch, 'r', target, POLE_R, w);
    if (aiming) { // the pouch sits in the pinch
      const pinch = local(ch, 'handr', new THREE.Vector3()).add(_T.set(0.02, 0.05, 0.04));
      u.hold = g.worldToLocal(ch.model.localToWorld(pinch));
    }
  } else if (g.userData.restQ) { g.quaternion.copy(g.userData.restQ); g.position.copy(g.userData.restP); }
  animateGear(g, s);
}
const HIDE_FOR_HAT = /Helmet|_Hat$/;
// colours multiply the character's own painted texture, so light colours keep its detail
const OUTFIT = { default: 0xffffff, arctic: 0xeaf7ff, forest: 0x7fd39a, royal: 0xb79bff, midnight: 0x6f7fa6, gold: 0xffd75a };
const OPEN_HATS = ['antlers', 'crown'];
const CAPE_CLOTH = { red: 0xd8333f, blue: 0x4dc3ff, green: 0x2fa14b, purple: 0x7c4dff, gold: 0xffcf3f };
const CAPE = { default: 0xffffff, none: 0xffffff, red: 0xff6b6b, blue: 0x8fdcff, green: 0x7fe08f, purple: 0xb08bff, gold: 0xffd75a };
const SCARF = { candy: [0xe2283a, 0xffffff], mint: [0x5fe0b0, 0xe8fff6], black: [0x22262e, 0x6b7380], rainbow: [0xff4d9a, 0x4dc3ff], gold: [0xffcf3f, 0xfff1b8] };
// Put on a hat and gear (ids from the store). Safe to call again with new ids.
export function dressCharacter(ch, ld) {
  const hat = ld?.hat || 'none', gear = ld?.gear || 'hands';
  if (ch.hatId !== hat) {
    if (ch.hat) ch.hat.parent.remove(ch.hat);
    ch.hat = null; ch.hatId = hat;
    const head = ch.model.getObjectByName('head');
    const covers = hat !== 'none' && !OPEN_HATS.includes(hat); // antlers and the crown sit on top of the hair
    ch.model.traverse((o) => {
      if (!o.isMesh || o.userData.borrowed) return;
      if (o.userData.hatHide === 'hair') o.visible = !covers;
      else if (HIDE_FOR_HAT.test(o.name) || HIDE_FOR_HAT.test(o.userData.src || '') || o.userData.hatHide) o.visible = hat === 'none';
    });
    for (const c of ch.chains || []) if (c.hatHide) c.meshes.forEach((m) => (m.visible = hat === 'none'));
    if (hat !== 'none' && head) { ch.hat = buildHat(hat); head.add(ch.hat); }
  }
  // outfit colour (clothes), scarf and cape
  const outfit = ld?.outfit || 'default', scarf = ld?.scarf || 'team', cape = ld?.cape || 'default';
  if (ch.outfitId !== outfit || ch.capeId !== cape) {
    ch.outfitId = outfit; ch.capeId = cape;
    ch.model.traverse((o) => {
      if (!o.isMesh || !o.material?.color) return;
      if (/_Body$|_Leg(Left|Right)$/.test(o.name)) {
        if (o.userData.base !== undefined) o.material.color.setHex(o.userData.base).multiply(new THREE.Color(OUTFIT[outfit] ?? 0xffffff));
        else o.material.color.setHex(OUTFIT[outfit] ?? 0xffffff);
      }
      if (/_Cape$/.test(o.name)) { o.visible = cape !== 'none' && !o.userData.borrowed; o.material.color.setHex(CAPE[cape] ?? 0xffffff); }
    });
    ch.model.traverse((o) => { if (o.isSkinnedMesh && /_Cape$/.test(o.userData.src || '') && o.userData.srcVisible !== false) o.visible = cape !== 'none'; });
    if (ch.capeRoot) { // a code-made character: no cape of its own, so only a coloured Store cape shows
      ch.capeRoot.visible = cape !== 'none' && cape !== 'default';
      ch.capeRoot.traverse((o) => { if (o.name === 'Crew_CapeCloth') o.material.color.setHex(CAPE_CLOTH[cape] ?? 0xd8333f); });
    }
  }
  if (ch.scarfId !== scarf) {
    ch.scarfId = scarf;
    const [a, b] = scarf === 'team' ? [ch.teamColor, new THREE.Color(ch.teamColor).lerp(new THREE.Color(0xffffff), 0.6).getHex()] : SCARF[scarf] || SCARF.mint;
    ch.scarfMats[0].color.setHex(a); ch.scarfMats[1].color.setHex(b);
  }
  if (ch.gearId !== gear) {
    if (ch.gear) ch.gear.parent.remove(ch.gear);
    ch.gear = null; ch.gearId = gear;
    const hand = ch.model.getObjectByName(gear === 'sling' ? 'handl' : 'handr'); // a slingshot frame goes in the front hand
    if (gear !== 'hands' && hand) {
      ch.gear = buildGear(gear);
      if (AIMED.includes(gear)) { ch.gear.rotation.set(-Math.PI / 2, 0, 0); ch.gear.position.set(0, 0.02, 0.05); } // barrel along the arm
      else if (gear === 'shovel') { ch.gear.scale.setScalar(1.05); ch.gear.position.set(0, 0.04, 0.02); ch.gear.rotation.set(0.5, 0, 0); } // the blade out past the hand, so it swings with the throw
      else { ch.gear.scale.setScalar(0.62); ch.gear.position.set(0, 0.04, 0); ch.gear.rotation.set(0, -Math.PI / 2, 0); ch.gear.userData.restQ = ch.gear.quaternion.clone(); ch.gear.userData.restP = ch.gear.position.clone(); } // fork out past the fist
      hand.add(ch.gear);
    }
    ch.ball.visible = !NO_HAND_BALL.includes(gear); // the blaster keeps its snow in the tank
  }
}

// ---------- original characters, built from simple shapes on the skeleton's bones ----------
// Each bone points along its own +y toward the next bone; the face looks along +z. Sizes are in the model's units.
function partMaker(bone) {
  const mats = new Map();
  const matOf = (color, o = {}) => { const k = color + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o })); return mats.get(k); };
  return function part(boneName, geo, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], opts = {}) {
    const b = bone(boneName); if (!b) return null;
    const m = new THREE.Mesh(geo, opts.own ? new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...(opts.mat || {}) }) : matOf(color, opts.mat || {}));
    m.position.set(...pos); m.rotation.set(...rot); m.scale.set(...scale);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.part = true;
    if (opts.outline === false) m.userData.outline = false;
    if (opts.name) { m.name = opts.name; m.userData.base = color; }
    b.add(m);
    return m;
  };
}
const capsule = (r, len) => new THREE.CapsuleGeometry(r, Math.max(0.01, len), 6, 12);
const ball = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
const rbox = (w, h, d, rr = 0.08) => { const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3); const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = Math.min(1, rr * 6); const n = v.clone().normalize(); v.lerp(n.multiply(new THREE.Vector3(w, h, d).multiplyScalar(0.62)), k * 0.35); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
function face(part, bone, skin, y, z, eyeColor = 0x1b2030) {
  for (const s of [-1, 1]) {
    part(bone, ball(0.085, 14, 10), eyeColor, [s * 0.17, y, z], [0, 0, 0], [1, 1.25, 0.6], { outline: false });
    part(bone, ball(0.03, 8, 6), 0xffffff, [s * 0.17 + 0.03, y + 0.04, z + 0.05], [0, 0, 0], [1, 1, 1], { outline: false });
    part(bone, ball(0.07, 12, 8), 0xff8fa0, [s * 0.3, y - 0.14, z - 0.04], [0, 0, 0], [1, 0.6, 0.4], { outline: false, mat: { transparent: true, opacity: 0.85 } });
  }
  part(bone, new THREE.TorusGeometry(0.06, 0.018, 6, 12, Math.PI), 0x6a2a2a, [0, y - 0.2, z - 0.01], [0, 0, Math.PI], [1, 1, 1], { outline: false });
}
// Pip: a round-faced snow kid in a puffy teal parka with a furry hood, mittens and boots.
function buildPip(bone) {
  const part = partMaker(bone);
  const PARKA = 0x1fb5a8, PARKA_D = 0x168a80, FUR = 0xfff6e6, SKIN = 0xffd9b8, PANTS = 0x34405e, BOOT = 0x8a4b2a, MITT = 0xffc23f;
  // head and hood
  part('head', ball(0.42), SKIN, [0, 0.48, 0.2], [0, 0, 0], [1, 0.95, 0.85]);
  part('head', ball(0.56, 22, 16), PARKA, [0, 0.52, -0.14], [0, 0, 0], [1, 1, 0.85], { name: 'Pip_Body' });
  part('head', new THREE.TorusGeometry(0.42, 0.1, 10, 26), FUR, [0, 0.5, 0.3], [0, 0, 0], [1, 1.05, 0.8]);
  part('head', ball(0.12), FUR, [0, 1.1, -0.02]); // pompom
  face(part, 'head', SKIN, 0.5, 0.52);
  // puffy parka body
  part('chest', ball(0.36), PARKA, [0, 0.1, 0.0], [0, 0, 0], [1.05, 0.9, 0.85], { name: 'Pip_Body' });
  part('spine', ball(0.36), PARKA_D, [0, 0.18, 0], [0, 0, 0], [1.08, 0.82, 0.88], { name: 'Pip_Body' });
  part('spine', new THREE.TorusGeometry(0.33, 0.06, 8, 24), FUR, [0, 0.0, 0], [Math.PI / 2, 0, 0], [1.05, 0.88, 1]);
  part('chest', new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), 0xffd23f, [0, 0.05, 0.31], [0, 0, 0], [1, 1, 1], { outline: false }); // zip
  part('hips', ball(0.25), PANTS, [0, 0.03, 0], [0, 0, 0], [1.1, 0.7, 0.9], { name: 'Pip_LegLeft' });
  // arms: puffy sleeves and big mittens
  for (const s of ['l', 'r']) {
    part('upperarm' + s, capsule(0.1, 0.16), PARKA, [0, 0.12, 0], [0, 0, 0], [1, 1, 1], { name: 'Pip_Body' });
    part('lowerarm' + s, capsule(0.095, 0.18), PARKA, [0, 0.13, 0], [0, 0, 0], [1, 1, 1], { name: 'Pip_Body' });
    part('lowerarm' + s, new THREE.TorusGeometry(0.095, 0.035, 8, 16), FUR, [0, 0.25, 0], [Math.PI / 2, 0, 0]);
    part('hand' + s, ball(0.12), MITT, [0, 0.03, 0.01], [0, 0, 0], [1, 1.1, 0.85]);
    part('hand' + s, ball(0.05), MITT, [s === 'l' ? 0.1 : -0.1, 0.0, 0.03]); // thumb
    // legs: trousers and chunky boots
    part('upperleg' + s, capsule(0.11, 0.14), PANTS, [0, 0.11, 0], [0, 0, 0], [1, 1, 1], { name: 'Pip_LegLeft' });
    part('lowerleg' + s, capsule(0.1, 0.06), PANTS, [0, 0.06, 0], [0, 0, 0], [1, 1, 1], { name: 'Pip_LegLeft' });
    part('foot' + s, rbox(0.24, 0.32, 0.2), BOOT, [0, 0.07, 0.04], [0, 0, 0]);
    part('foot' + s, new THREE.TorusGeometry(0.12, 0.04, 8, 16), FUR, [0, -0.04, 0.04], [Math.PI / 2, 0, 0], [1, 0.85, 1]);
  }
}
// Yuki: a small fluffy yeti with a pale blue face, little horns and big blue paws.
function buildYuki(bone) {
  const part = partMaker(bone);
  const FUR = 0xf4f8ff, FUR_D = 0xdde8f5, FACE = 0x9fd3f0, HORN = 0x7f8fb3, PAW = 0x6fb7e0;
  const fluff = (r) => new THREE.IcosahedronGeometry(r, 1);
  part('head', fluff(0.52), FUR, [0, 0.48, -0.02], [0, 0.3, 0], [1.02, 0.98, 1], { name: 'Yuki_Body', mat: { flatShading: true } });
  part('head', ball(0.34), FACE, [0, 0.42, 0.25], [0, 0, 0], [1, 0.95, 0.6]);
  for (const s of [-1, 1]) {
    part('head', new THREE.ConeGeometry(0.09, 0.32, 10), HORN, [s * 0.32, 0.95, 0], [0, 0, s * -0.45]);
    part('head', fluff(0.13), FUR, [s * 0.5, 0.62, 0.0], [0, 0, 0], [0.7, 1, 0.8], { mat: { flatShading: true } }); // ears
  }
  face(part, 'head', FACE, 0.48, 0.44);
  part('head', ball(0.06), 0x355a8a, [0, 0.4, 0.46], [0, 0, 0], [1.2, 0.8, 0.8], { outline: false }); // nose
  for (const s of [-1, 1]) part('head', new THREE.ConeGeometry(0.035, 0.08, 6), 0xffffff, [s * 0.07, 0.27, 0.43], [Math.PI, 0, 0], [1, 1, 1], { outline: false }); // little fangs
  part('chest', fluff(0.4), FUR, [0, 0.08, 0], [0, 0.5, 0], [1.1, 0.95, 0.9], { name: 'Yuki_Body', mat: { flatShading: true } });
  part('spine', fluff(0.4), FUR_D, [0, 0.12, 0.02], [0, 1, 0], [1.12, 0.9, 0.95], { name: 'Yuki_Body', mat: { flatShading: true } });
  part('spine', ball(0.24), FACE, [0, 0.2, 0.25], [0, 0, 0], [1, 1.1, 0.45]); // belly
  part('hips', fluff(0.28), FUR_D, [0, 0.03, 0], [0, 0.2, 0], [1.15, 0.75, 1], { name: 'Yuki_LegLeft', mat: { flatShading: true } });
  for (const s of ['l', 'r']) {
    part('upperarm' + s, capsule(0.12, 0.14), FUR, [0, 0.12, 0], [0, 0, 0], [1, 1, 1], { name: 'Yuki_Body' });
    part('lowerarm' + s, capsule(0.12, 0.16), FUR, [0, 0.13, 0], [0, 0, 0], [1, 1, 1], { name: 'Yuki_Body' });
    part('hand' + s, ball(0.13), PAW, [0, 0.03, 0.01], [0, 0, 0], [1.05, 1, 0.9]);
    part('upperleg' + s, capsule(0.13, 0.12), FUR, [0, 0.11, 0], [0, 0, 0], [1, 1, 1], { name: 'Yuki_LegLeft' });
    part('lowerleg' + s, capsule(0.12, 0.05), FUR, [0, 0.06, 0], [0, 0, 0], [1, 1, 1], { name: 'Yuki_LegLeft' });
    part('foot' + s, ball(0.16), PAW, [0, 0.08, 0.03], [0, 0, 0], [1, 1.5, 0.7]);
  }
}
