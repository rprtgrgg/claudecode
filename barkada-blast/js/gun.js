// Barkada Blast - the first-person rifle, with recoil, muzzle flash, flying shell casings and a full reload
// (magazine out, new magazine in, charging handle).
// The detailed rifle is a free model from Quaternius's Ultimate Guns Pack (CC0, public domain: free to use, no credit
// needed, credited anyway in the README). A simple rifle built from shapes shows until it loads, or if it can't load.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const M = {
  metal: new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.55, roughness: 0.42 }),
  polymer: new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 0.1, roughness: 0.82 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x0b0c0d, metalness: 0.3, roughness: 0.6 }),
  tan: new THREE.MeshStandardMaterial({ color: 0x6b6352, metalness: 0.1, roughness: 0.85 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.85, roughness: 0.28 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x3a6a7a, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.35 }),
  dot: new THREE.MeshBasicMaterial({ color: 0xff2020 }),
};

// A side profile (forward, up) pairs, extruded sideways. Forward points to -Z.
function profile(points, width, mat, bevel = 0.0025) {
  const sh = new THREE.Shape();
  points.forEach(([f, h], i) => (i ? sh.lineTo(f, h) : sh.moveTo(f, h)));
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2); // shape forward -> -Z, depth -> sideways (X)
  return new THREE.Mesh(geo, mat);
}
const block = (w, h, l, mat, x, y, f) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat); m.position.set(x, y, -f); return m; };
const tube = (r, l, mat, x, y, f, seg = 16) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, seg).rotateX(Math.PI / 2), mat); m.position.set(x, y, -f); return m; };

function buildRifle() {
  const g = new THREE.Group();
  const add = (m) => (g.add(m), m);
  // receiver
  add(profile([[-0.06, 0], [0.2, 0], [0.2, 0.052], [-0.04, 0.052], [-0.06, 0.035]], 0.046, M.metal));
  add(profile([[-0.05, -0.044], [0.07, -0.044], [0.075, -0.07], [0.145, -0.07], [0.15, 0], [-0.05, 0]], 0.042, M.metal));
  // top rail with ribs
  add(block(0.026, 0.01, 0.48, M.dark, 0, 0.058, 0.18));
  for (let f = -0.04; f < 0.42; f += 0.014) add(block(0.03, 0.006, 0.006, M.dark, 0, 0.066, f));
  // handguard with side slots
  add(profile([[0.2, -0.012], [0.47, -0.012], [0.47, 0.05], [0.2, 0.05]], 0.054, M.polymer, 0.004));
  for (let f = 0.23; f < 0.45; f += 0.04) { add(block(0.056, 0.012, 0.022, M.dark, 0, 0.02, f)); }
  // barrel and muzzle device
  add(tube(0.0105, 0.14, M.metal, 0, 0.026, 0.54));
  const muzzleDev = add(tube(0.017, 0.065, M.dark, 0, 0.026, 0.645));
  for (let i = 0; i < 3; i++) add(block(0.036, 0.006, 0.008, M.metal, 0, 0.026, 0.63 + i * 0.012));
  // front sight post
  add(profile([[0.43, 0.05], [0.46, 0.05], [0.455, 0.09], [0.44, 0.09]], 0.014, M.dark, 0.001));
  // pistol grip and trigger guard
  add(profile([[-0.01, -0.044], [0.035, -0.044], [0.02, -0.145], [-0.03, -0.138]], 0.032, M.polymer, 0.004));
  add(block(0.006, 0.004, 0.06, M.metal, 0, -0.068, 0.055));
  add(block(0.006, 0.026, 0.004, M.metal, 0, -0.056, 0.083));
  add(block(0.004, 0.02, 0.006, M.dark, 0, -0.054, 0.045)); // trigger
  // stock and buffer tube
  add(tube(0.014, 0.16, M.dark, 0, 0.022, -0.13));
  add(profile([[-0.33, -0.08], [-0.17, -0.02], [-0.17, 0.05], [-0.33, 0.06]], 0.04, M.polymer, 0.004));
  // ejection port and forward assist (right side)
  add(block(0.002, 0.024, 0.06, M.dark, 0.0245, 0.03, 0.09));
  add(tube(0.008, 0.02, M.metal, 0.03, 0.04, 0.01));
  // charging handle (moves during reload)
  const charge = new THREE.Group();
  charge.add(block(0.05, 0.008, 0.02, M.metal, 0, 0.052, -0.05));
  g.add(charge);
  // red-dot sight
  add(block(0.026, 0.02, 0.06, M.dark, 0, 0.074, 0.12));
  add(tube(0.019, 0.09, M.metal, 0, 0.105, 0.12, 20));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.016, 20), M.glass);
  lens.position.set(0, 0.105, -0.074);
  g.add(lens);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 8, 8), M.dot);
  dot.position.set(0, 0.105, -0.16);
  g.add(dot);
  // magazine (its own group so it can come out and go back in)
  const mag = new THREE.Group();
  mag.add(profile([[0.078, -0.05], [0.138, -0.05], [0.16, -0.205], [0.102, -0.218]], 0.026, M.tan, 0.003));
  mag.add(profile([[0.098, -0.212], [0.166, -0.198], [0.168, -0.212], [0.1, -0.226]], 0.03, M.polymer, 0.002));
  g.add(mag);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.026, -0.69); g.add(muzzle);
  const port = new THREE.Object3D(); port.position.set(0.03, 0.03, -0.09); g.add(port);
  return { g, mag, charge, muzzle, port, muzzleDev };
}


// ---------- the detailed rifle ----------
// Splits a mesh's triangles into connected pieces (vertices at the same spot count as joined).
function pieces(geo) {
  const pos = geo.attributes.position, idx = geo.index ? geo.index.array : [...Array(pos.count).keys()];
  const key = new Map(), vid = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
    if (!key.has(k)) key.set(k, key.size);
    vid[i] = key.get(k);
  }
  const par = [...Array(key.size).keys()];
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const tris = idx.length / 3;
  for (let t = 0; t < tris; t++) { const a = find(vid[idx[t * 3]]); par[find(vid[idx[t * 3 + 1]])] = a; par[find(vid[idx[t * 3 + 2]])] = a; }
  const groups = new Map();
  for (let t = 0; t < tris; t++) { const r = find(vid[idx[t * 3]]); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); }
  return [...groups.values()];
}
// A new geometry from some of a geometry's triangles.
function subGeo(geo, triList) {
  const idx = geo.index ? geo.index.array : null, out = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.attributes[name], n = a.itemSize, arr = new Float32Array(triList.length * 3 * n);
    let o = 0;
    for (const t of triList) for (let c = 0; c < 3; c++) { const v = idx ? idx[t * 3 + c] : t * 3 + c; for (let j = 0; j < n; j++) arr[o++] = a.array[v * n + j]; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  return out;
}
const LOOK = [ // how each part of the model is painted
  [/wood/i, { mul: 1.9, metalness: 0.0, roughness: 0.62 }],
  [/dark.*metal|black/i, { mul: 2.0, metalness: 0.55, roughness: 0.42 }],
  [/metal/i, { mul: 2.6, metalness: 0.8, roughness: 0.34 }],
  [/./, { mul: 2.0, metalness: 0.4, roughness: 0.5 }],
];
export function fitRifle(root, envMap = null, length = 0.95) {
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    geo.rotateY(Math.PI / 2); // the model's barrel points along +X; the game's forward is -Z
    const src = o.material, look = LOOK.find(([re]) => re.test(src.name || ''))[1];
    const mat = new THREE.MeshStandardMaterial({ color: src.color.clone().multiplyScalar(look.mul), metalness: look.metalness, roughness: look.roughness, envMap, envMapIntensity: 0.9 });
    mat.name = src.name;
    parts.push({ geo, mat });
  });
  if (!parts.length) throw new Error('rifle model is empty');
  const box = new THREE.Box3();
  for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
  const size = box.getSize(new THREE.Vector3()), s = length / size.z;
  // the bore: the height of the very front (muzzle) of the gun
  let by = 0, bx = 0, n = 0;
  for (const p of parts) { const a = p.geo.attributes.position; for (let i = 0; i < a.count; i++) if (a.getZ(i) < box.min.z + size.z * 0.015) { by += a.getY(i); bx += a.getX(i); n++; } }
  by = n ? by / n : (box.min.y + box.max.y) / 2; bx = n ? bx / n : 0;
  const m = new THREE.Matrix4().makeScale(s, s, s).premultiply(new THREE.Matrix4().makeTranslation(-bx * s, 0.026 - by * s, 0.31 - box.max.z * s));
  for (const p of parts) { p.geo.applyMatrix4(m); p.geo.computeBoundingBox(); }
  // the magazine is the piece that hangs lowest
  let magPart = null, magTris = null, low = Infinity;
  for (const p of parts) for (const tl of pieces(p.geo)) {
    if (tl.length < 30) continue;
    const g = subGeo(p.geo, tl); g.computeBoundingBox();
    if (g.boundingBox.min.y < low) { low = g.boundingBox.min.y; magPart = p; magTris = tl; }
  }
  const g = new THREE.Group();
  let mag = new THREE.Group(), magRock = false;
  for (const p of parts) {
    if (p === magPart) {
      const set = new Set(magTris), rest = [];
      const tris = (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3;
      for (let t = 0; t < tris; t++) if (!set.has(t)) rest.push(t);
      const mg = subGeo(p.geo, magTris); mg.computeBoundingBox();
      // the magazine turns around its top front corner, the way it rocks out of the gun
      const pivot = new THREE.Vector3(0, mg.boundingBox.max.y, mg.boundingBox.min.z);
      mg.translate(-pivot.x, -pivot.y, -pivot.z);
      mag.position.copy(pivot);
      mag.userData.home = pivot.clone();
      mag.add(new THREE.Mesh(mg, p.mat));
      magRock = true;
      if (rest.length) g.add(new THREE.Mesh(subGeo(p.geo, rest), p.mat));
    } else g.add(new THREE.Mesh(p.geo, p.mat));
  }
  g.add(mag);
  const fb = new THREE.Box3().setFromObject(g);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.026, fb.min.z - 0.01); g.add(muzzle);
  const magTop = mag.userData.home || new THREE.Vector3(0, 0, -0.1);
  const port = new THREE.Object3D(); port.position.set(fb.max.x, 0.035, magTop.z + 0.02); g.add(port);
  const charge = new THREE.Group(); g.add(charge);
  return { g, mag, charge, muzzle, port, magRock, size: fb.getSize(new THREE.Vector3()) };
}

// A soft star texture for the muzzle flash, drawn once.
function flashTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext && c.getContext('2d');
  if (!x) return null;
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.25, 'rgba(255,210,120,0.9)'); gr.addColorStop(0.6, 'rgba(255,120,30,0.35)'); gr.addColorStop(1, 'rgba(255,80,0,0)');
  x.fillStyle = gr; x.beginPath();
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 26 : 64; x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
  x.fill();
  const t = new THREE.CanvasTexture(c);
  return t;
}

const ease = (t) => t * t * (3 - 2 * t);
const seg = (k, a, b) => Math.min(1, Math.max(0, (k - a) / (b - a)));

export function createGun(camera, { url = null, renderer = null, onLoad = () => {} } = {}) {
  let r = buildRifle();
  const rest = new THREE.Vector3(0.15, -0.17, -0.27);
  const holder = new THREE.Group(); // recoil and reload move this
  holder.add(r.g);
  r.g.rotation.y = 0.07; // barrel angled a little toward the centre
  holder.position.copy(rest);
  camera.add(holder);

  // muzzle flash: two crossed glowing planes and a quick light
  const tex = flashTexture();
  const fmat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffe0a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const flash = new THREE.Group();
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), fmat);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.22), fmat); p2.rotation.y = Math.PI / 2; p2.position.z = -0.08;
  const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.22), fmat); p3.rotation.set(Math.PI / 2, 0, Math.PI / 2); p3.position.z = -0.08;
  flash.add(p1, p2, p3);
  flash.visible = false;
  r.muzzle.add(flash);
  const light = new THREE.PointLight(0xffb060, 0, 1.6);
  r.muzzle.add(light);

  const shells = [];
  const shellGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 8).rotateZ(Math.PI / 2);
  let kick = 0, kickYaw = 0, flashT = 0, chargeKick = 0;
  let model = 'basic';

  // swap in the detailed rifle when it has loaded
  const useModel = (scene, env = null) => {
    const nr = fitRifle(scene, env);
    holder.remove(r.g);
    nr.g.rotation.y = 0.06;
    nr.g.scale.x = 1.5; // a touch wider, so it reads well up close
    nr.muzzle.add(flash); nr.muzzle.add(light);
    holder.add(nr.g);
    rest.set(0.12, -0.12, -0.36);
    r = nr;
    model = 'detailed';
    return nr;
  };
  if (url) {
    (async () => {
      let env = null;
      try {
        if (renderer && renderer.capabilities) {
          const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
          env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
        }
      } catch (e) { console.warn('no reflections for the rifle', e); }
      const gltf = await new GLTFLoader().loadAsync(url);
      onLoad(null, useModel(gltf.scene, env));
    })().catch((e) => { console.warn('rifle model did not load, keeping the simple one', e); onLoad(e); });
  }

  return {
    group: holder,
    get model() { return model; },
    get parts() { return r; },
    useModel,
    set visible(v) { holder.visible = v; },
    fire() {
      kick = 1;
      kickYaw = (Math.random() - 0.5) * 0.04;
      flashT = 1;
      chargeKick = 1;
      flash.rotation.z = Math.random() * Math.PI;
      flash.scale.setScalar(0.8 + Math.random() * 0.5);
      // a brass casing flies out to the right
      const s = new THREE.Mesh(shellGeo, M.brass);
      camera.updateMatrixWorld();
      const at = r.port.getWorldPosition(new THREE.Vector3());
      camera.worldToLocal(at);
      s.position.copy(at);
      camera.add(s);
      shells.push({ s, v: new THREE.Vector3(0.9 + Math.random() * 0.4, 0.9 + Math.random() * 0.5, 0.25), spin: new THREE.Vector3(Math.random() * 20, Math.random() * 20, 0), age: 0 });
    },
    muzzleWorld(v) { return r.muzzle.getWorldPosition(v); },
    // k: reload progress 0..1, or -1 when not reloading. Returns which reload sounds to play this frame.
    update(now, dt, k, aiming) {
      const cues = [];
      // recoil springs back
      kick = Math.max(0, kick - dt * 9);
      chargeKick = Math.max(0, chargeKick - dt * 16);
      flashT = Math.max(0, flashT - dt * 22);
      flash.visible = flashT > 0.3;
      light.intensity = flashT * 3.5;
      const breathe = Math.sin(now / 900) * 0.004, sway = Math.sin(now / 1400) * 0.003;
      let px = rest.x + sway, py = rest.y + breathe, pz = rest.z;
      let rx = kick * 0.09, ry = kickYaw * kick, rz = 0;
      pz += kick * 0.045;
      if (aiming) { px = 0.0; py = -0.115; }
      // reload: tilt, magazine out, new magazine in, pull the charging handle, back to ready
      let magY = 0, magRot = 0, magVis = true, ch = chargeKick * 0.02;
      if (k >= 0) {
        const tilt = ease(seg(k, 0, 0.12)) * (1 - ease(seg(k, 0.86, 1)));
        // roll the gun to show the magazine, muzzle up a little so the stock stays out of view
        rz = -0.55 * tilt; rx += 0.12 * tilt; py += 0.02 * tilt; px -= 0.05 * tilt; pz -= 0.04 * tilt;
        if (k < 0.34) { magRot = 0.45 * ease(seg(k, 0.12, 0.2)); magY = -0.3 * ease(seg(k, 0.18, 0.32)); }
        else if (k < 0.42) magVis = false;
        else { magY = -0.3 * (1 - ease(seg(k, 0.42, 0.55))); magRot = 0.45 * (1 - ease(seg(k, 0.52, 0.6))); }
        if (k > 0.62 && k < 0.7) { rx += 0.08 * Math.sin(seg(k, 0.62, 0.7) * Math.PI); } // seat the magazine with a tap
        const c = seg(k, 0.74, 0.86);
        ch = 0.055 * Math.sin(c * Math.PI);
        if (c > 0 && c < 1) { rz += 0.15 * Math.sin(c * Math.PI); }
        for (const [at, name] of [[0.12, 'magOut'], [0.6, 'magIn'], [0.76, 'charge']]) if (this.lastK < at && k >= at) cues.push(name);
      }
      this.lastK = k;
      const home = r.mag.userData.home;
      r.mag.position.y = (home ? home.y : 0) + magY; r.mag.visible = magVis;
      r.mag.rotation.x = r.magRock ? magRot : 0;
      r.charge.position.z = ch;
      holder.position.set(px, py, pz);
      holder.rotation.set(rx, ry, rz);
      // shells
      for (let i = shells.length - 1; i >= 0; i--) {
        const sh = shells[i];
        sh.age += dt;
        sh.v.y -= 6 * dt;
        sh.s.position.addScaledVector(sh.v, dt);
        sh.s.rotation.x += sh.spin.x * dt; sh.s.rotation.y += sh.spin.y * dt;
        if (sh.age > 0.7) { camera.remove(sh.s); shells.splice(i, 1); }
      }
      return cues;
    },
    lastK: -1,
  };
}
