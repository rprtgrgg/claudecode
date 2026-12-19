// Reload and recoil check for the rifle: sounds come in order, the magazine leaves and returns, recoil kicks back and settles.
import * as THREE from 'three';
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { createGun } = await import('./game/js/gun.js');
const cam = new THREE.PerspectiveCamera();
const gun = createGun(cam);
const cues = [], magSeen = [];
let gone = false;
for (let k = 0; k <= 1.0001; k += 0.01) {
  cues.push(...gun.update(1000 + k * 2000, 0.02, k, false));
  const mag = gun.group.children[0].children.find((c) => c.isGroup && c.children.length === 2 && c.position !== undefined && c.children[0].material?.color?.getHex() === 0x6b6352);
  if (mag && !mag.visible) gone = true;
}
gun.update(4000, 0.02, -1, false);
const restZ = gun.group.position.z;
gun.fire();
gun.update(4016, 0.016, -1, false);
const kicked = gun.group.position.z - restZ;
for (let i = 0; i < 60; i++) gun.update(4016 + i * 16, 0.016, -1, false);
const settled = Math.abs(gun.group.position.z - restZ);
const ok = cues.join(',') === 'magOut,magIn,charge' && gone && kicked > 0.02 && settled < 0.002;
console.log(ok ? 'PASS' : 'FAIL', 'cues', cues.join(','), '| magazine left', gone, '| recoil', kicked.toFixed(3), '| settled', settled.toFixed(4));
