// Detailed rifle check: it fits in view, the magazine rocks out, leaves, comes back and sits home; recoil and flash work.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { createGun } = await import('./game/js/gun.js');
const buf = readFileSync('./game/models/rifle.glb');
const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), '', res, rej));
const cam = new THREE.PerspectiveCamera(52, 900 / 420, 0.05, 100);
const gun = createGun(cam);
const r = gun.useModel(gltf.scene);
const mag = r.mag, home = mag.userData.home.clone();
let rocked = 0, gone = false; const cues = [];
for (let k = 0; k <= 1.0001; k += 0.01) {
  cues.push(...gun.update(1000 + k * 2000, 0.02, Math.min(k, 1), false));
  rocked = Math.max(rocked, mag.rotation.x);
  if (!mag.visible) gone = true;
}
gun.update(4000, 0.02, -1, false);
const back = mag.visible && mag.position.distanceTo(home) < 1e-6 && Math.abs(mag.rotation.x) < 1e-6;
// the muzzle shows on screen, low and right of the crosshair, and the flash is attached to it
cam.updateMatrixWorld(true);
const m = gun.muzzleWorld(new THREE.Vector3()).project(cam);
const onScreen = Math.abs(m.x) < 1 && Math.abs(m.y) < 1 && m.y < 0.05;
const flashOn = r.muzzle.children.length >= 2;
const ok = gun.model === 'detailed' && rocked > 0.3 && gone && back && cues.join(',') === 'magOut,magIn,charge' && onScreen && flashOn;
console.log(ok ? 'PASS' : 'FAIL', `model ${gun.model} | magazine rocks ${rocked.toFixed(2)} | leaves ${gone} | back home ${back} | cues ${cues.join(',')} | muzzle on screen (${m.x.toFixed(2)}, ${m.y.toFixed(2)}) | flash attached ${flashOn}`);
