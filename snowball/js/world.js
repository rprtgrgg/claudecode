// Barkada Snowball Fight - the snowy arena, walking into things, and snowballs flying.
// Plain math with no browser parts, so it runs the same on every phone and in the tests.
// Ground is x/z, up is y. Metres and seconds.

export const ARENA = 20; // half size: the play area is 40 x 40 m
export const BODY = {
  radius: 0.4, // for walking into things
  hitRadius: 0.36, // for snowballs hitting the body
  height: 1.62, eye: 1.5, crouchEye: 0.95,
  headR: 0.23,
};
export const BALL = { r: 0.11, gravity: 9.8 };

// head centre, body top and feet height for a player standing, crouching, sliding or in the air
export function bodyShape(p) {
  const k = p.big || 1; // the boss yeti in Snowman Defense is bigger
  const low = (p.slide ? 0.5 : p.crouch ? 0.9 : 1.42) * k;
  const feet = p.y || 0;
  const headY = feet + low;
  return { headY, bodyTop: headY - BODY.headR * k * 0.9, feet };
}

// Obstacles: boxes (snow walls, forts, houses) and round things (trees, snowmen, pillars). All block walking and snowballs.
// box: { kind:'box', x, z, w (along x), d (along z), h, look }
// round: { kind:'round', x, z, r, h, look }
// Each map is a layout plus a look (sky, light, ground). Both teams start at the north and south edges, which stay clear.
const wallOf = (o) => (x, z, w, d, h = 1.1, look = 'wall') => o.push({ kind: 'box', x, z, w, d, h, look });
const roundOf = (o) => (x, z, r, h, look) => o.push({ kind: 'round', x, z, r, h, look });
const mirror = (list) => list.flatMap(([x, z, ...rest]) => [[x, z, ...rest], [-x, -z, ...rest]]); // the same for both halves

function parkLayout() {
  const o = [], wall = wallOf(o), round = roundOf(o);
  const fort = (cx, cz, fx, fz) => { wall(cx + fx * 1.6, cz, 0.6, 3.6); wall(cx, cz + fz * 1.6, 3.6, 0.6); };
  fort(-14, -14, 1, 1); fort(14, -14, -1, 1); fort(-14, 14, 1, -1); fort(14, 14, -1, -1);
  wall(0, -3.2, 4, 0.6); wall(0, 3.2, 4, 0.6); wall(-3.2, 0, 0.6, 4); wall(3.2, 0, 0.6, 4);
  wall(-8, 0, 0.7, 5, 2.1, 'tall'); wall(8, 0, 0.7, 5, 2.1, 'tall'); wall(0, -9, 5, 0.7, 2.1, 'tall'); wall(0, 9, 5, 0.7, 2.1, 'tall');
  [[-17, -4], [-17, 5], [17, -5], [17, 4], [-5, -17], [6, -17], [-6, 17], [5, 17], [-10, -10], [10, 10], [-10, 10.5], [10.5, -10], [-18.2, -18.2], [18.2, 18.2]].forEach(([x, z]) => round(x, z, 0.45, 6, 'tree'));
  [[-6, -6], [6, 6], [6, -6.5], [-6.5, 6]].forEach(([x, z]) => round(x, z, 0.55, 1.75, 'snowman'));
  return o;
}
function lakeLayout() {
  const o = [], wall = wallOf(o), round = roundOf(o);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; round(+(Math.cos(a) * 8.5).toFixed(2), +(Math.sin(a) * 8.5).toFixed(2), 0.6, 2.6, 'pillar'); }
  wall(-14, 0, 0.8, 8, 2.1, 'tall'); wall(14, 0, 0.8, 8, 2.1, 'tall');
  mirror([[-5, -12.5, 4.5, 0.6], [7, -12, 3.5, 0.6], [-13, -8, 0.6, 3], [12.5, -6.5, 3, 0.6]]).forEach(([x, z, w, d]) => wall(x, z, w, d));
  mirror([[-10.5, -4.5], [4, -14.5], [-17, -12]]).forEach(([x, z]) => round(x, z, 0.8, 1.3, 'rock'));
  mirror([[-18, -6], [18, -14.5], [-12, -15.5]]).forEach(([x, z]) => round(x, z, 0.45, 6, 'tree'));
  return o;
}
function forestLayout() {
  const o = [], wall = wallOf(o), round = roundOf(o);
  // small groves of pines with open lanes between them (the first version had a tree every 4 m and you could
  // hardly see anyone); logs and rocks give low cover to duck behind in the lanes
  const groves = [[-14, -11.5], [-12.6, -10.2], [-7.5, -12.8], [-6.6, -7.2], [-1.6, -9.8], [5.2, -11.6],
    [11.6, -7], [16.2, -11.5], [-16.4, -4.2]];
  mirror(groves).forEach(([x, z]) => round(x, z, 0.45, 6, 'tree'));
  mirror([[-10.5, -4.6, 3, 0.6], [2.8, -5.2, 3, 0.6], [14.6, -2.2, 0.6, 3]]).forEach(([x, z, w, d]) => wall(x, z, w, d, 0.9, 'log'));
  mirror([[-3.5, -14, 0.8], [9, -9.5, 0.7]]).forEach(([x, z, r]) => round(x, z, r, 1.1, 'rock'));
  round(0, 0, 0.9, 1.4, 'rock');
  return o;
}
function villageLayout() {
  const o = [], wall = wallOf(o), round = roundOf(o);
  mirror([[-10, -7, 5, 4], [10, -8, 4, 5], [-1, -11, 4.5, 3.5], [-17, -1.5, 4, 5]]).forEach(([x, z, w, d]) => wall(x, z, w, d, 3.2, 'house'));
  round(0, 0, 0.8, 7, 'bigtree');
  mirror([[-5, -3.5, 3, 0.5], [5.5, -4, 0.5, 3], [14, -13, 4, 0.5]]).forEach(([x, z, w, d]) => wall(x, z, w, d, 1.0, 'fence'));
  mirror([[-6, -12.5], [15, -3]]).forEach(([x, z]) => round(x, z, 0.55, 1.75, 'snowman'));
  return o;
}
function castleLayout() {
  const o = [], wall = wallOf(o), round = roundOf(o);
  // the keep in the middle: four walls with gaps to run through
  mirror([[-3, -4, 3.2, 0.8], [4, -3, 0.8, 3.2]]).forEach(([x, z, w, d]) => wall(x, z, w, d, 2.2, 'castle'));
  mirror([[-9, -9], [9, -9]]).forEach(([x, z]) => round(x, z, 1.3, 5, 'tower'));
  mirror([[-9, -3.5, 0.8, 5], [9, -3.5, 0.8, 5], [-14.5, -9, 5, 0.8], [3.5, -12, 5, 0.8]]).forEach(([x, z, w, d]) => wall(x, z, w, d, 2.2, 'castle'));
  mirror([[-15, -2, 3, 0.6], [15, -5.5, 0.6, 3], [-4, -9.5, 2.6, 0.6]]).forEach(([x, z, w, d]) => wall(x, z, w, d, 1.1, 'stone'));
  return o;
}
function candyLayout() {
  const o = [], wall = wallOf(o), round = roundOf(o);
  for (let i = -3; i <= 3; i++) for (const z of [-6, 6]) if (i !== 0) round(i * 4.2, z, 0.3, 3, 'cane');
  mirror([[-11, -11, 4, 0.7], [11, -11, 4, 0.7], [-2.5, -2.5, 3, 0.7], [-16, -4, 0.7, 4]]).forEach(([x, z, w, d]) => wall(x, z, w, d, 1.2, 'ginger'));
  wall(0, 0, 0.7, 2.6, 2.2, 'ginger');
  mirror([[-6.5, -12], [6.5, -14.5], [-15.5, -12.5], [15, -9], [0, -10]]).forEach(([x, z]) => round(x, z, 0.85, 1.2, 'gumdrop'));
  return o;
}
// The maps. sky: top, middle, low colours; light: how bright; night: lamps glow and stars show.
export const MAPS = [
  { id: 'park', name: 'Snow Fort Park', text: 'Forts, ice walls and snowmen', build: parkLayout,
    look: { sky: [0x5294e0, 0xb8d9f5, 0xdbebfa], fog: 0xc9e2f5, light: 1, sun: 0xfff3df, ground: 0xffffff } },
  { id: 'lake', name: 'Frozen Lake', text: 'Open ice in the middle, pillars around it', build: lakeLayout,
    look: { sky: [0x3f8fe8, 0xa9d8fb, 0xe3f3ff], fog: 0xd2ecff, light: 1.08, sun: 0xffffff, ground: 0xf3fbff, lake: true } },
  { id: 'forest', name: 'Pine Forest', text: 'Pine groves with open lanes between them', build: forestLayout,
    look: { sky: [0x5d7f8f, 0xa9bdc2, 0xd3dfdc], fog: 0xbfcfcf, fogNear: 16, fogFar: 62, light: 0.85, sun: 0xf4f0e0, ground: 0xf4f8f4 } },
  { id: 'village', name: 'Snow Village', text: 'Houses and a big tree at sunset', build: villageLayout,
    look: { sky: [0x4b5fa8, 0xf2a37a, 0xffd9a8], fog: 0xf1c8a8, light: 0.85, sun: 0xffb36b, ground: 0xfff5ec } },
  { id: 'castle', name: 'Night Castle', text: 'Stone walls and towers under the stars', build: castleLayout,
    look: { sky: [0x050b24, 0x14244f, 0x2d3f72], fog: 0x1c2b52, fogNear: 22, fogFar: 80, light: 0.42, sun: 0x9fb8ff, ground: 0xdfe6ff, night: true } },
  { id: 'candy', name: 'Candy Cane Lane', text: 'Candy canes, gingerbread and gumdrops', build: candyLayout,
    look: { sky: [0xd56fb6, 0xffc2de, 0xffe8f2], fog: 0xffd7ea, light: 1, sun: 0xfff0f6, ground: 0xfff1f7 } },
];
export const mapById = (id) => MAPS.find((m) => m.id === id) || MAPS[0];
export const OBSTACLES = parkLayout();
export let MAP = MAPS[0];
// Switch the arena to another map (every phone in a game does this with the same id).
let EXTRAS = []; // pieces a game mode adds to the map (the big snowman in Snowman Defense)
export function setMap(id) {
  MAP = mapById(id);
  OBSTACLES.length = 0;
  OBSTACLES.push(...MAP.build(), ...EXTRAS);
  return MAP;
}
export function setExtras(list = []) {
  for (const e of EXTRAS) { const i = OBSTACLES.indexOf(e); if (i >= 0) OBSTACLES.splice(i, 1); }
  EXTRAS = list;
  OBSTACLES.push(...EXTRAS);
}
export const extrasKey = () => EXTRAS.map((e) => `${e.look}${e.x},${e.z}`).join(';');

// Two teams start on opposite sides: red at the north edge (-z), blue at the south edge (+z), five spots each.
const SPOTS = [-11, -7.5, -2.5, 2.5, 8.5];
export const TEAM_SPAWNS = [
  SPOTS.map((x) => ({ x, z: -17.6 })),
  SPOTS.map((x) => ({ x: -x, z: 17.6 })),
].map((side) => side.map((s) => ({ ...s, yaw: yawTo(s.x, s.z, s.x * 0.3, 0) })));
export const SPAWNS = [...TEAM_SPAWNS[0], ...TEAM_SPAWNS[1]];

// yaw 0 looks toward -z; turning left raises yaw (same as a three.js camera's rotation.y)
export function yawTo(x, z, tx, tz) { return Math.atan2(-(tx - x), -(tz - z)); }
export function lookDir(yaw, pitch) {
  return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}

// Walk a circle from (x,z) by (dx,dz), sliding along walls. Returns the new {x, z}.
export function move(x, z, dx, dz, r = BODY.radius) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
  for (let s = 0; s < steps; s++) {
    x += dx / steps; z += dz / steps;
    for (let pass = 0; pass < 2; pass++) for (const ob of OBSTACLES) ({ x, z } = pushOut(ob, x, z, r));
    x = Math.max(-ARENA + r, Math.min(ARENA - r, x));
    z = Math.max(-ARENA + r, Math.min(ARENA - r, z));
  }
  return { x, z };
}
function pushOut(ob, x, z, r) {
  if (ob.kind === 'round') {
    const dx = x - ob.x, dz = z - ob.z, d = Math.hypot(dx, dz), min = ob.r + r;
    if (d < min) { const k = d > 1e-6 ? min / d : 1; return { x: ob.x + (d > 1e-6 ? dx * k : min), z: ob.z + dz * (d > 1e-6 ? k : 0) }; }
    return { x, z };
  }
  const hx = ob.w / 2, hz = ob.d / 2;
  const cx = Math.max(ob.x - hx, Math.min(ob.x + hx, x)), cz = Math.max(ob.z - hz, Math.min(ob.z + hz, z));
  const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
  if (d >= r) return { x, z };
  if (d > 1e-6) return { x: cx + (dx / d) * r, z: cz + (dz / d) * r };
  // centre inside the box: push out the shortest way
  const ex = hx + r - Math.abs(x - ob.x), ez = hz + r - Math.abs(z - ob.z);
  return ex < ez ? { x: x + Math.sign(x - ob.x || 1) * ex, z } : { x, z: z + Math.sign(z - ob.z || 1) * ez };
}

// Is a point inside an obstacle (grown by a margin)?
export function insideObstacle(x, y, z, m = 0) {
  for (const ob of OBSTACLES) {
    if (y > ob.h + m || y < -m) continue;
    if (ob.kind === 'round') {
      // trees: the trunk is thin near the ground but the branches are wide; a snowman is round
      const r = ob.look === 'tree' ? (y < 1 ? 0.25 : 0.25 + (1.25 * (ob.h - y)) / (ob.h - 1))
        : ob.look === 'bigtree' ? (y < 1.2 ? 0.5 : 0.5 + (2.4 * (ob.h - y)) / (ob.h - 1.2)) : ob.r;
      if (Math.hypot(x - ob.x, z - ob.z) < r + m) return ob;
    } else if (Math.abs(x - ob.x) < ob.w / 2 + m && Math.abs(z - ob.z) < ob.d / 2 + m) return ob;
  }
  return null;
}

// Can a ball (or an eye) see from a to b without a wall in the way? Checks points along the line.
export function clearLine(a, b, step = 0.25) {
  const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.max(1, Math.ceil(d / step));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (insideObstacle(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return false;
  }
  return true;
}

// Where a snowball thrown from o with velocity v is after t seconds.
// A snowball flies dead straight for v.fl seconds (its range), then starts to drop. Without fl it arcs from the start.
export function ballAt(o, v, t) {
  const k = Math.max(0, t - (v.fl || 0));
  return { x: o.x + v.x * t, y: o.y + v.y * t - 0.5 * BALL.gravity * k * k, z: o.z + v.z * t };
}
// Straight at the target, at a speed, flying straight for a range in metres.
export function aimStraight(o, target, speed, range) {
  const dx = target.x - o.x, dy = target.y - o.y, dz = target.z - o.z, d = Math.hypot(dx, dy, dz) || 1;
  return { x: (dx / d) * speed, y: (dy / d) * speed, z: (dz / d) * speed, fl: range / speed };
}

// Fly a ball from time t0 to t1 (seconds since it was thrown), in small steps.
// players: [{ pid, x, z, crouch, alive }] to test against (skip the thrower).
// Returns null if it is still flying, or what it hit: { what:'player'|'wall'|'ground'|'out', pid?, head?, at, t }.
export function flyBall(ball, t0, t1, players = []) {
  const dt = 1 / 120, br = ball.r || BALL.r; // giant snowballs are easier to hit someone with
  for (let t = Math.max(0, t0); t < t1; t += dt) {
    const tn = Math.min(t1, t + dt);
    const p = ballAt(ball.o, ball.v, tn);
    for (const pl of players) {
      if (!pl.alive || pl.pid === ball.owner) continue;
      const s = bodyShape(pl), k = pl.big || 1;
      const hd = Math.hypot(p.x - pl.x, p.y - s.headY, p.z - pl.z);
      if (hd < BODY.headR * k + br) return { what: 'player', pid: pl.pid, head: true, at: p, t: tn };
      if (p.y < s.bodyTop + br && p.y > s.feet - br && Math.hypot(p.x - pl.x, p.z - pl.z) < BODY.hitRadius * k + br) return { what: 'player', pid: pl.pid, head: false, at: p, t: tn };
    }
    if (p.y <= BALL.r * 0.5) return { what: 'ground', at: { ...p, y: 0.02 }, t: tn };
    if (insideObstacle(p.x, p.y, p.z, BALL.r * 0.6)) return { what: 'wall', at: p, t: tn };
    if (Math.abs(p.x) > ARENA + 1 || Math.abs(p.z) > ARENA + 1) return { what: 'out', at: p, t: tn };
    if (tn > 6) return { what: 'out', at: p, t: tn };
  }
  return null;
}

// The velocity to throw from o so the ball lands at target, at a given speed. Low arc first; null if out of reach.
export function aimAt(o, target, speed, high = false) {
  const dx = target.x - o.x, dz = target.z - o.z, dy = target.y - o.y;
  const dh = Math.hypot(dx, dz), g = BALL.gravity, s2 = speed * speed;
  const disc = s2 * s2 - g * (g * dh * dh + 2 * dy * s2);
  if (disc < 0 || dh < 1e-6) return null;
  const ang = Math.atan((s2 + (high ? 1 : -1) * Math.sqrt(disc)) / (g * dh));
  const vh = speed * Math.cos(ang);
  return { x: (dx / dh) * vh, y: speed * Math.sin(ang), z: (dz / dh) * vh };
}

// The same throw turned a little: yaw to the side, up (both in radians). Keeps the speed and the range.
export function turnThrow(v, yaw, up = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw), sp = Math.hypot(v.x, v.y, v.z);
  const out = { x: v.x * c - v.z * s, y: v.y + up * sp, z: v.x * s + v.z * c };
  if (v.fl !== undefined) out.fl = v.fl;
  return out;
}

// Small seeded random numbers, so everyone's snow looks the same.
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Open spots where power-ups can appear (mirror pairs, so neither team is closer to more of them).
export const PU_SPOTS = [[0, 0], [-5, 0], [5, 0], [-13, 0], [13, 0], [-8, -5], [8, 5], [-8, 5], [8, -5], [-15, -9], [15, 9], [-15, 9], [15, -9],
  [-4, -12], [4, 12], [4, -12], [-4, 12], [-17, 0], [17, 0]].map(([x, z]) => ({ x, z }));

// A random open place on the field for a power-up, away from walls, trees and the given spots.
export function randomOpenSpot(rand = Math.random, avoid = [], minGap = 3) {
  for (let i = 0; i < 60; i++) {
    const x = (rand() * 2 - 1) * (ARENA - 2), z = (rand() * 2 - 1) * (ARENA - 2);
    if (insideObstacle(x, 0.5, z, 1.0)) continue;
    if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < minGap)) continue;
    return { x: +x.toFixed(2), z: +z.toFixed(2) };
  }
  return null;
}
// The nearest open place to (x, z), for a power-up dropped where someone fell.
export function openSpotNear(x, z) {
  x = Math.max(-ARENA + 1, Math.min(ARENA - 1, x)); z = Math.max(-ARENA + 1, Math.min(ARENA - 1, z));
  if (!insideObstacle(x, 0.5, z, 0.8)) return { x: +x.toFixed(2), z: +z.toFixed(2) };
  for (let r = 0.5; r < 6; r += 0.5) for (let a = 0; a < 12; a++) {
    const px = x + Math.cos((a / 12) * Math.PI * 2) * r, pz = z + Math.sin((a / 12) * Math.PI * 2) * r;
    if (Math.abs(px) < ARENA - 1 && Math.abs(pz) < ARENA - 1 && !insideObstacle(px, 0.5, pz, 0.8)) return { x: +px.toFixed(2), z: +pz.toFixed(2) };
  }
  return null;
}
