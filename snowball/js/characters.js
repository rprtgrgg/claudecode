// Barkada Snowball Fight - the characters you can play. Models and moves by Kay Lousberg (KayKit Adventurers,
// CC0 public domain: free to use, credit not required, credited anyway). Weapons were taken out; each player gets
// a scarf in their colour and a snowball in hand.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

export const CHARACTERS = [
  { id: 'knight', name: 'Snow Knight' },
  { id: 'barbarian', name: 'Viking' },
  { id: 'mage', name: 'Frost Wizard' },
  { id: 'rogue', name: 'Rogue' },
  { id: 'rogue_hooded', name: 'Hooded Ranger' },
];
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
  return { id, holder, model, mixer, act, ball, scarf, stuck, cur: null, curName: '', throwState: 'none', lastAir: false, hitUntil: 0, landUntil: 0, deadPlayed: false, oneShot: null };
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
    else if (s.charge > 0) { // wind up and hold the arm back
      if (ch.throwState !== 'charge') { play(ch, 'Throw', 0.12, { restart: true, speed: 1.3 }); ch.throwState = 'charge'; }
      const a = ch.act.Throw;
      if (a.time >= THROW_COCK) { a.time = THROW_COCK; a.paused = true; }
    } else if (s.sinceThrow < 0.55) {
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
  ch.mixer.update(dt);
  ch.ball.visible = s.hasBall && (s.charge > 0 || s.sinceThrow > 0.3) && !s.dead && !s.slide;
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
    ch.model.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
    for (const o of meshes) {
      const out = new THREE.SkinnedMesh(o.geometry, ch.outlineMat);
      out.bind(o.skeleton, o.bindMatrix);
      out.position.copy(o.position); out.quaternion.copy(o.quaternion); out.scale.copy(o.scale);
      out.frustumCulled = false; out.castShadow = false; out.receiveShadow = false;
      out.renderOrder = -0.5;
      o.parent.add(out);
    }
  }
  ch.outlineMat.color.set(color);
}
