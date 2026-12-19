// Barkada Blast - the first-person rifle. An original model built from simple shapes (no brand, no outside files),
// with recoil, muzzle flash, flying shell casings and a full reload (magazine out, new magazine in, charging handle).
import * as THREE from 'three';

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

export function createGun(camera) {
  const r = buildRifle();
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

  return {
    group: holder,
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
      let magY = 0, magVis = true, ch = chargeKick * 0.02;
      if (k >= 0) {
        const tilt = ease(seg(k, 0, 0.12)) * (1 - ease(seg(k, 0.86, 1)));
        rz = 0.5 * tilt; rx += -0.25 * tilt; py += 0.03 * tilt; px -= 0.04 * tilt;
        if (k < 0.34) magY = -0.3 * ease(seg(k, 0.12, 0.32));
        else if (k < 0.42) magVis = false;
        else magY = -0.3 * (1 - ease(seg(k, 0.42, 0.62)));
        if (k > 0.62 && k < 0.7) { rx += 0.08 * Math.sin(seg(k, 0.62, 0.7) * Math.PI); } // seat the magazine with a tap
        const c = seg(k, 0.74, 0.86);
        ch = 0.055 * Math.sin(c * Math.PI);
        if (c > 0 && c < 1) { rz += 0.15 * Math.sin(c * Math.PI); }
        for (const [at, name] of [[0.12, 'magOut'], [0.6, 'magIn'], [0.76, 'charge']]) if (this.lastK < at && k >= at) cues.push(name);
      }
      this.lastK = k;
      r.mag.position.y = magY; r.mag.visible = magVis;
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
