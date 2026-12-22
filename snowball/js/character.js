// Barkada Snowball Fight - the players: a jointed winter kid (beanie, scarf, puffy jacket, mittens, boots)
// with hand-made animations: idle breathing, walk and run, crouch, scooping snow, jump, slide, throw,
// flinching when hit, and falling over when splatted.
import * as THREE from 'three';

const shared = {
  skin: new THREE.MeshStandardMaterial({ color: 0xf0c49a, roughness: 0.7 }),
  pants: new THREE.MeshStandardMaterial({ color: 0x2b3a55, roughness: 0.85 }),
  boot: new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.8 }),
  sole: new THREE.MeshStandardMaterial({ color: 0x2a221c, roughness: 0.9 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf6f9fc, roughness: 0.9 }),
  eye: new THREE.MeshStandardMaterial({ color: 0x1b1b22, roughness: 0.4 }),
  cheek: new THREE.MeshStandardMaterial({ color: 0xf29a9a, roughness: 0.8 }),
  ball: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, emissive: 0x9ab4c8, emissiveIntensity: 0.15 }),
};
const cast = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
function limb(parent, len, r0, r1, mat) {
  const m = cast(new THREE.Mesh(new THREE.CapsuleGeometry((r0 + r1) / 2, Math.max(0.01, len - (r0 + r1)), 5, 10), mat));
  m.position.y = -len / 2;
  parent.add(m);
  return m;
}

export function buildCharacter(color) {
  const c = new THREE.Color(color);
  const jacket = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.55), roughness: 0.75 });
  const light = new THREE.MeshStandardMaterial({ color: c.clone().lerp(new THREE.Color(0xffffff), 0.55), roughness: 0.85 });

  const root = new THREE.Group(); // on the ground, facing -z
  const pelvis = joint(root, 0, 0.8, 0);
  const hips = cast(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), shared.pants)); hips.scale.set(1.15, 0.7, 0.85); pelvis.add(hips);
  const chest = joint(pelvis, 0, 0.04, 0);
  // puffy jacket: a few stacked rounded rings
  const torso = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.26, 8, 16), jacket)); torso.position.y = 0.27; torso.scale.set(1.05, 1, 0.85); chest.add(torso);
  for (const [y, s] of [[0.12, 1.08], [0.3, 1.1]]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.245 * s, 0.035, 8, 20), dark); ring.rotation.x = Math.PI / 2; ring.position.y = y; ring.scale.set(1.05, 0.85, 1); chest.add(ring); }
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.42, 0.02), light); zip.position.set(0, 0.27, -0.215); chest.add(zip);
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.09, 18), dark); hem.position.y = 0.02; hem.scale.z = 0.85; chest.add(hem);
  // scarf with a tail that swings
  const scarf = cast(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.065, 10, 20), light)); scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.56; chest.add(scarf);
  const tailJ = joint(chest, 0.09, 0.53, -0.14);
  const tail = cast(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.035), light)); tail.position.y = -0.14; tailJ.add(tail);
  // head
  const neck = joint(chest, 0, 0.6, 0);
  const head = joint(neck, 0, 0.17, 0);
  const face = cast(new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 16), shared.skin)); face.scale.set(1, 1.02, 0.97); head.add(face);
  const beanie = cast(new THREE.Mesh(new THREE.SphereGeometry(0.222, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), jacket)); beanie.position.y = 0.03; head.add(beanie);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.045, 8, 22), light); cuff.rotation.x = Math.PI / 2; cuff.position.y = 0.09; head.add(cuff);
  const pom = cast(new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), light)); pom.position.y = 0.25; head.add(pom);
  for (const x of [-0.07, 0.07]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), shared.eye); e.position.set(x, 0.0, -0.19); e.scale.z = 0.6; head.add(e);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), shared.white); shine.position.set(x + 0.01, 0.012, -0.205); head.add(shine);
  }
  for (const x of [-0.12, 0.12]) { const ch = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), shared.cheek); ch.scale.set(1, 0.6, 0.4); ch.position.set(x, -0.055, -0.17); head.add(ch); }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), shared.cheek); nose.position.set(0, -0.03, -0.205); head.add(nose);
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 6, 12, Math.PI), shared.eye); smile.rotation.z = Math.PI; smile.position.set(0, -0.075, -0.188); head.add(smile);
  // arms: shoulder -> elbow -> mitten
  const arms = [-1, 1].map((s) => {
    const sh = joint(chest, s * 0.29, 0.47, 0);
    limb(sh, 0.27, 0.085, 0.075, jacket);
    const el = joint(sh, 0, -0.26, 0);
    limb(el, 0.24, 0.072, 0.065, jacket);
    const cuffA = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), light); cuffA.rotation.x = Math.PI / 2; cuffA.position.y = -0.21; el.add(cuffA);
    const hand = joint(el, 0, -0.27, 0);
    const mit = cast(new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), dark)); mit.scale.set(0.95, 1.1, 0.9); hand.add(mit);
    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), dark); thumb.position.set(-s * 0.045, 0.02, -0.03); hand.add(thumb);
    return { sh, el, hand };
  });
  const ball = cast(new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), shared.ball)); ball.position.set(0, -0.07, -0.03); arms[1].hand.add(ball);
  // legs: hip -> knee -> boot
  const legs = [-1, 1].map((s) => {
    const hip = joint(pelvis, s * 0.11, -0.04, 0);
    limb(hip, 0.38, 0.1, 0.085, shared.pants);
    const knee = joint(hip, 0, -0.37, 0);
    limb(knee, 0.33, 0.085, 0.075, shared.pants);
    const ankle = joint(knee, 0, -0.33, 0);
    const boot = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.12, 4, 10), shared.boot)); boot.rotation.x = Math.PI / 2; boot.position.set(0, -0.04, -0.05); ankle.add(boot);
    const top = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.025, 6, 12), shared.white); top.rotation.x = Math.PI / 2; top.position.y = 0.02; ankle.add(top);
    return { hip, knee, ankle };
  });
  return { root, pelvis, chest, neck, head, arms, legs, ball, tailJ, mats: [jacket, dark, light], phase: 0, speed: 0, rot: new Map(), throwStart: -1e9 };
}

// smooth a joint's rotation toward a target
function ease(rig, obj, key, x, y, z, k) {
  obj.rotation.x += (x - obj.rotation.x) * k;
  obj.rotation.y += (y - obj.rotation.y) * k;
  obj.rotation.z += (z - obj.rotation.z) * k;
}

// s: { speed (m/s), air, vy, slide, crouch, scoop, charge 0..1, sinceThrow (s), hit 0..1, dead 0..1, t (s), hasBall }
export function animate(rig, s, dt) {
  const k = Math.min(1, dt * 14), fast = Math.min(1, dt * 30);
  const run = Math.min(1, s.speed / 4.2);
  rig.phase += s.speed * dt * 2.6;
  const ph = rig.phase, sn = Math.sin(ph), cs = Math.cos(ph);
  const breathe = Math.sin(s.t * 2.2) * 0.015;

  // start from a walk / run / idle
  let pelvisY = 0.8 - Math.abs(cs) * 0.05 * run + breathe * 0.5, pelvisX = 0, pelvisRotX = 0;
  let chestX = -0.18 * run, chestY = 0, chestZ = 0, headX = 0.1 * run;
  const hip = [sn * 0.75 * run, -sn * 0.75 * run], knee = [-0.1 - Math.max(0, -cs) * 1.1 * run, -0.1 - Math.max(0, cs) * 1.1 * run];
  const ankle = [0.1 * run, 0.1 * run];
  const sh = [[-sn * 0.65 * run + 0.05, 0, -0.12 - breathe], [sn * 0.65 * run + 0.05, 0, 0.12 + breathe]];
  const el = [0.35 + 0.5 * run, 0.35 + 0.5 * run];
  let rootRotX = 0, rootY = 0;

  if (s.crouch || s.scoop) {
    pelvisY = 0.46; chestX = -0.45; headX = 0.35;
    hip[0] = 1.25; hip[1] = 1.0; knee[0] = -1.9; knee[1] = -1.6; ankle[0] = 0.55; ankle[1] = 0.5;
    if (run > 0.05) { hip[0] += sn * 0.3 * run; hip[1] -= sn * 0.3 * run; }
  }
  if (s.scoop) { // pat and roll snow with both hands
    const w = Math.sin(s.t * 9);
    sh[0] = [1.25 + w * 0.2, 0, -0.2]; sh[1] = [1.25 - w * 0.2, 0, 0.2]; el[0] = el[1] = 0.6;
  }
  if (s.air) { // tuck the legs, arms up
    const up = s.vy > 0 ? 1 : 0.6;
    hip[0] = 0.9 * up; hip[1] = 0.35; knee[0] = -1.3 * up; knee[1] = -0.6; chestX = -0.1;
    sh[0] = [2.3 * up, 0, -0.5]; sh[1] = [2.0 * up, 0, 0.5]; el[0] = el[1] = 0.3;
  }
  if (s.slide) { // lean back, front leg out straight, back leg bent, one hand on the snow
    pelvisY = 0.34; chestX = 0.55; headX = -0.25; chestZ = 0.15;
    hip[0] = 1.45; knee[0] = -0.05; ankle[0] = -0.3;
    hip[1] = 0.55; knee[1] = -1.9; ankle[1] = 0.4;
    sh[0] = [-0.6, 0, -1.0]; el[0] = 0.2; sh[1] = [0.9, 0, 0.4]; el[1] = 0.4;
  }
  // throwing: wind up behind the head while charging, then a fast swing through
  const tt = s.sinceThrow;
  if (s.charge > 0) {
    const c = Math.min(1, 0.35 + s.charge);
    sh[1] = [-2.9 * c, 0, 0.55 * c]; el[1] = 1.75 * c; // hand cocked back behind the head
    sh[0] = [1.3 * c, 0, -0.15]; el[0] = 0.2; // the other hand points where I'm throwing
    chestY = -0.45 * c; chestX += 0.12 * c;
  } else if (tt < 0.45) {
    const q = tt / 0.45, swing = q < 0.3 ? q / 0.3 : 1 - (q - 0.3) / 0.7;
    sh[1] = [-2.8 + 4.3 * Math.min(1, q / 0.3) - swing * 0.2, 0, 0.3]; el[1] = 0.15 + 0.5 * (1 - swing);
    sh[0] = [0.4 * (1 - q), 0, -0.3]; chestY = 0.45 * swing; chestX -= 0.25 * swing;
  }
  // flinch when hit
  if (s.hit > 0) { chestX += 0.4 * s.hit; headX -= 0.35 * s.hit; sh[0][2] -= 0.6 * s.hit; sh[1][2] += 0.6 * s.hit; }
  // splatted: fall onto the back, arms and legs out
  if (s.dead > 0) {
    const d = Math.min(1, s.dead);
    rootRotX = 1.5 * (1 - Math.pow(1 - d, 3)); rootY = 0.12 * d;
    sh[0] = [2.6, 0, -0.9]; sh[1] = [2.6, 0, 0.9]; hip[0] = 0.3; hip[1] = -0.1; knee[0] = -0.4; knee[1] = -0.2;
  }

  const kk = (s.charge > 0 || tt < 0.45) ? fast : k;
  rig.pelvis.position.y += (pelvisY - rig.pelvis.position.y) * k;
  rig.pelvis.position.x = pelvisX;
  ease(rig, rig.pelvis, 'p', pelvisRotX, 0, Math.sin(ph) * 0.05 * run, k);
  ease(rig, rig.chest, 'c', chestX + breathe, chestY, chestZ, kk);
  ease(rig, rig.head, 'h', headX, -chestY * 0.6, 0, k);
  for (let i = 0; i < 2; i++) {
    ease(rig, rig.legs[i].hip, 'hip' + i, hip[i], 0, i ? -0.04 : 0.04, k);
    ease(rig, rig.legs[i].knee, 'knee' + i, knee[i], 0, 0, k);
    ease(rig, rig.legs[i].ankle, 'ank' + i, ankle[i], 0, 0, k);
    ease(rig, rig.arms[i].sh, 'sh' + i, sh[i][0], sh[i][1], sh[i][2], i ? kk : k);
    ease(rig, rig.arms[i].el, 'el' + i, el[i], 0, 0, i ? kk : k);
  }
  rig.root.rotation.x += (rootRotX - rig.root.rotation.x) * Math.min(1, dt * 8);
  rig.pelvis.position.y += rootY;
  // the scarf tail swings behind when moving
  rig.tailJ.rotation.x += ((-0.4 * run - (s.air ? 0.6 : 0) - (s.slide ? 0.9 : 0) + Math.sin(s.t * 5) * 0.08) * -1 - rig.tailJ.rotation.x) * k;
  rig.ball.visible = s.hasBall && (s.charge > 0 || tt > 0.25);
}
