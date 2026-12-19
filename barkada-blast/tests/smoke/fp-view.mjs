// Fits the detailed rifle and writes its triangles as seen in first person (screen pixels), for a picture check.
import * as THREE from 'three';
import { readFileSync, writeFileSync } from 'node:fs';
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { fitRifle, createGun } = await import('./game/js/gun.js');
const buf = readFileSync('./game/models/rifle.glb');
const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), '', res, rej));
const k = Number(process.argv[2] ?? -1);
const W = 900, H = 420;
const cam = new THREE.PerspectiveCamera(52, W / H, 0.01, 100);
const gun = createGun(cam);
const nr = gun.useModel(gltf.scene);
console.error('size', nr.size.toArray().map((v) => v.toFixed(3)).join(' '), 'mag home', nr.mag.userData.home?.toArray().map((v) => v.toFixed(3)).join(' '), 'muzzle', nr.muzzle.position.toArray().map((v) => v.toFixed(3)).join(' '));
const holder = gun.group;
if (k >= 0) for (let t = 0; t <= k + 1e-9; t += 0.01) gun.update(1000 + t * 2000, 0.02, Math.min(t, k), false);
else for (let i = 0; i < 3; i++) gun.update(1000 + i * 16, 0.016, -1, false);
cam.updateMatrixWorld(true);
const tris = [];
holder.updateMatrixWorld(true);
holder.traverse((o) => {
  if (!o.isMesh || !o.visible || !o.parent.visible) return;
  if (o.material.blending === THREE.AdditiveBlending) return;
  const a = o.geometry.attributes.position, idx = o.geometry.index;
  const c = o.material.color;
  const n = idx ? idx.count : a.count;
  for (let t = 0; t < n; t += 3) {
    const vs = [0, 1, 2].map((j) => new THREE.Vector3().fromBufferAttribute(a, idx ? idx.getX(t + j) : t + j).applyMatrix4(o.matrixWorld));
    const nrm = new THREE.Vector3().crossVectors(vs[1].clone().sub(vs[0]), vs[2].clone().sub(vs[0])).normalize();
    const cv = vs.map((v) => v.clone().applyMatrix4(cam.matrixWorldInverse));
    if (cv.some((v) => v.z > -0.012)) continue;
    const depth = (cv[0].z + cv[1].z + cv[2].z) / 3;
    const sp = vs.map((v) => { const p = v.clone().project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; });
    const L = new THREE.Vector3(0.3, 0.8, 0.5).normalize();
    const sh = 0.35 + 0.65 * Math.abs(nrm.dot(L));
    const lin = (x) => Math.min(1, Math.pow(x * sh * (o.material.metalness > 0.5 ? 2.2 : 1.6), 1 / 2.2));
    tris.push({ d: depth, p: sp, c: [lin(c.r), lin(c.g), lin(c.b)] });
  }
});
tris.sort((a, b) => a.d - b.d);
writeFileSync(process.argv[3] || '/tmp/fp.json', JSON.stringify({ W, H, tris }));
console.error('tris', tris.length);
