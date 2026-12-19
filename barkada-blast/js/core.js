// Barkada Blast - pure game rules (no browser APIs), so they can be tested in Node.

export const CFG = {
  waves: 5,
  hp: 100,
  mag: 30,
  reloadMs: 1400,
  fireMs: 125,
  grenades: 2,
  grenadeRadius: 3.5,
  grenadeDmg: 4,
  breakMs: 5000,
  countdownMs: 3000,
  reviveHp: 50,
  reachDist: 1.0,
  types: {
    drone: { hp: 1, speed: 1.7, dmg: 10, r: 0.45, score: 100 },
    tank: { hp: 3, speed: 1.1, dmg: 20, r: 0.7, score: 250 },
    boss: { hp: 30, speed: 0.55, dmg: 40, r: 1.4, score: 2000 },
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

export function makeWave(n, seed, start) {
  const r = rng(seed * 1009 + n * 7919);
  const count = 4 + n * 3;
  const list = [];
  let t = start;
  for (let i = 0; i < count; i++) {
    const type = n >= 3 && r() < 0.15 + 0.05 * n ? 'tank' : 'drone';
    t += Math.max(450, 1500 - n * 150) + r() * 900;
    list.push(enemy(`w${n}e${i}`, type, r() * Math.PI * 2, 12 + r() * 6, -0.5 + r() * 2.0, Math.round(t), r() * 6.28));
  }
  if (n === CFG.waves) list.push(enemy(`w${n}boss`, 'boss', r() * Math.PI * 2, 20, 1.6, start + 2500, r() * 6.28));
  return list;
}

function enemy(id, type, yaw, dist, h, t0, wob) {
  return { id, type, yaw, dist, h, t0, wob, hp: CFG.types[type].hp, dead: false, reached: false };
}

// Where an enemy is at time t (ms), around a player standing at the origin.
// x = east, y = up, z = south (so -z is north). Returns null before it spawns.
export function enemyPos(e, t) {
  const T = CFG.types[e.type];
  const age = (t - e.t0) / 1000;
  if (age < 0) return null;
  const d = Math.max(CFG.reachDist, e.dist - T.speed * age);
  const near = Math.min(1, d / 6);
  const yaw = e.yaw + Math.sin(age * 0.8 + e.wob) * 0.3 * near;
  const y = e.h * Math.min(1, d / 4) + Math.sin(age * 2.2 + e.wob) * 0.25 * near;
  return { x: Math.sin(yaw) * d, y, z: -Math.cos(yaw) * d, d };
}

export function reachTime(e) {
  return e.t0 + ((e.dist - CFG.reachDist) / CFG.types[e.type].speed) * 1000;
}

export function alive(e, t) {
  return !e.dead && !e.reached && t >= e.t0;
}

// Find the closest enemy along the aim direction (unit vector). assist widens the hit zone (metres).
export function pickTarget(enemies, t, dir, assist = 0.15) {
  let best = null;
  for (const e of enemies) {
    if (!alive(e, t)) continue;
    const p = enemyPos(e, t);
    const proj = p.x * dir.x + p.y * dir.y + p.z * dir.z;
    if (proj <= 0) continue;
    const px = p.x - dir.x * proj, py = p.y - dir.y * proj, pz = p.z - dir.z * proj;
    const perp = Math.hypot(px, py, pz);
    if (perp < CFG.types[e.type].r * 1.25 + assist && (!best || proj < best.proj)) best = { e, proj, p };
  }
  return best;
}

// Enemies caught in a grenade blast thrown along dir.
export function blastTargets(enemies, t, dir) {
  const aimed = pickTarget(enemies, t, dir, 0.6);
  const reach = aimed ? aimed.proj : 7;
  const c = { x: dir.x * reach, y: dir.y * reach, z: dir.z * reach };
  const hits = [];
  for (const e of enemies) {
    if (!alive(e, t)) continue;
    const p = enemyPos(e, t);
    if (Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) <= CFG.grenadeRadius) hits.push(e);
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
