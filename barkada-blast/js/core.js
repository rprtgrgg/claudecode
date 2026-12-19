// Barkada Blast - pure game rules (no browser APIs), so they can be tested in Node.
// World: the player stands at the origin, eyes at height 0. x = east, y = up, z = south (-z is north). Floor at CFG.floorY.

export const CFG = {
  waves: 5,
  hp: 100,
  shrineHp: 150,
  mag: 30,
  reloadMs: 1400,
  fireMs: 125,
  grenades: 2,
  grenadeRadius: 3,
  grenadeDmg: 4,
  breakMs: 6000,
  countdownMs: 3000,
  reviveHp: 50,
  attackMs: 1700,
  floorY: -1.45,
  shrineDist: 2.6,
  shrineReach: 0.9,
  playerReach: 0.85,
  modes: ['shrine', 'portal'],
  waveMs: (n) => 30000 + 6000 * n, // shrine mode: hold out this long
  stepsNeeded: (n) => 10 + 5 * n, // portal mode: squad steps to open the portal
  portalFallbackMs: (n) => 30000 + 6000 * n, // portal mode when no phone can count steps
  types: {
    walker: { hp: 1, speed: 0.85, dmg: 8, r: 0.38, scale: 1, score: 100 },
    runner: { hp: 1, speed: 1.6, dmg: 6, r: 0.36, scale: 0.95, score: 150 },
    brute: { hp: 4, speed: 0.6, dmg: 16, r: 0.55, scale: 1.25, score: 300 },
    boss: { hp: 35, speed: 0.42, dmg: 30, r: 0.95, scale: 1.9, score: 2500 },
  },
};

// Small seeded random generator, so every phone in a room builds the same waves.
export function rng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Zombies for wave n. In shrine mode most go for the shrine and some for you; in portal mode they all hunt you.
export function makeWave(n, seed, start, mode = 'shrine') {
  const r = rng(seed * 1009 + n * 7919);
  const list = [];
  const span = mode === 'shrine' ? CFG.waveMs(n) - 4000 : 150000;
  let t = start + 1500, i = 0;
  while (t < start + span && i < 90) {
    const roll = r();
    const type = n >= 2 && roll < 0.1 + 0.04 * n ? 'brute' : n >= 3 && roll > 0.82 ? 'runner' : 'walker';
    const target = mode === 'shrine' && r() < 0.65 ? 'shrine' : 'player';
    list.push(zombie(`w${n}z${i++}`, type, r() * Math.PI * 2, 11 + r() * 5, Math.round(t), r() * 6.28, target));
    t += Math.max(700, 2600 - 300 * n) + r() * 1300;
  }
  if (n === CFG.waves) list.push(zombie(`w${n}boss`, 'boss', r() * Math.PI * 2, 16, start + 4000, r() * 6.28, mode === 'shrine' ? 'shrine' : 'player'));
  return list;
}

function zombie(id, type, yaw, dist, t0, wob, target) {
  return { id, type, yaw, dist, t0, wob, target, hp: CFG.types[type].hp, dead: false, hits: 0 };
}

export const defaultShrine = () => ({ x: 0, z: -CFG.shrineDist });

function path(e, S) {
  const sx = Math.sin(e.yaw) * e.dist, sz = -Math.cos(e.yaw) * e.dist;
  const tx = e.target === 'shrine' ? S.x : 0, tz = e.target === 'shrine' ? S.z : 0;
  const reach = e.target === 'shrine' ? CFG.shrineReach : CFG.playerReach;
  const L = Math.hypot(tx - sx, tz - sz);
  return { sx, sz, tx, tz, L, run: Math.max(0, L - reach), ux: (tx - sx) / L, uz: (tz - sz) / L };
}

// Where a zombie's body centre is at time t (ms). Returns null before it appears.
export function enemyPos(e, t, S = defaultShrine()) {
  const T = CFG.types[e.type];
  const age = (t - e.t0) / 1000;
  if (age < 0) return null;
  const p = path(e, S);
  const travel = Math.min(p.run, T.speed * age);
  const left = p.run - travel;
  const sway = Math.sin(age * 1.8 + e.wob) * 0.35 * Math.min(1, left / 3);
  const x = p.sx + p.ux * travel - p.uz * sway;
  const z = p.sz + p.uz * travel + p.ux * sway;
  const y = CFG.floorY + 0.95 * T.scale + Math.abs(Math.sin(age * 3.6 + e.wob)) * 0.04;
  return { x, y, z, d: Math.hypot(x, y, z), arrived: left <= 0, tx: p.tx, tz: p.tz };
}

export function reachTime(e, S = defaultShrine()) {
  return e.t0 + (path(e, S).run / CFG.types[e.type].speed) * 1000;
}

// How many times a zombie has struck its target by time t (first strike on arrival, then every attackMs).
export function strikes(e, t, S = defaultShrine()) {
  const at = reachTime(e, S);
  return t < at ? 0 : Math.floor((t - at) / CFG.attackMs) + 1;
}

export function alive(e, t) {
  return !e.dead && t >= e.t0;
}

// Closest zombie along the aim direction (unit vector). Bodies are tall, so the hit zone is taller than wide.
export function pickTarget(enemies, t, dir, assist = 0.15, S = defaultShrine()) {
  let best = null;
  for (const e of enemies) {
    if (!alive(e, t)) continue;
    const p = enemyPos(e, t, S);
    const proj = p.x * dir.x + p.y * dir.y + p.z * dir.z;
    if (proj <= 0) continue;
    const px = p.x - dir.x * proj, py = p.y - dir.y * proj, pz = p.z - dir.z * proj;
    const off = Math.hypot(px, py * 0.45, pz);
    if (off < CFG.types[e.type].r * 1.2 + assist && (!best || proj < best.proj)) best = { e, proj, p };
  }
  return best;
}

export function blastTargets(enemies, t, dir, S = defaultShrine()) {
  const aimed = pickTarget(enemies, t, dir, 0.6, S);
  let reach = aimed ? aimed.proj : 7;
  if (!aimed && dir.y < -0.05) reach = Math.min(7, CFG.floorY / dir.y); // lands on the floor
  const c = { x: dir.x * reach, y: dir.y * reach, z: dir.z * reach };
  const hits = [];
  for (const e of enemies) {
    if (!alive(e, t)) continue;
    const p = enemyPos(e, t, S);
    if (Math.hypot(p.x - c.x, (p.y - c.y) * 0.5, p.z - c.z) <= CFG.grenadeRadius) hits.push(e);
  }
  return { center: c, hits };
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function makeCode(rand = Math.random) {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
  return s;
}
export function cleanCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}
