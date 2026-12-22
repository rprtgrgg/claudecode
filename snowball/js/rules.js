// Barkada Snowball Fight - match rules (no browser parts, so they can be tested in Node).
// Two teams, Red and Blue, up to 5 a side (or you and 2 bot friends against 3 bots) in a snowy arena.
// Snowballs don't hurt your own team. Throw snowballs; a hit takes health
// (more on the head). At 0 health you're splatted, and you come back at a fort a few seconds later.
// When time runs out, the team with the most splats wins.
// Fairness: each phone judges hits on its own player (and on its bots in practice), then tells everyone.

import { flyBall, TEAM_SPAWNS, move, BODY, randomOpenSpot, openSpotNear, setMap, mapById } from './world.js';

export const SNOW = {
  hp: 100,
  body: 20,
  head: 35,
  matchMs: 180000,
  maxBalls: 5,
  scoopMs: 650, // hold to make one snowball
  throwMs: 380, // shortest time between throws
  chargeMs: 800, // hold THROW this long for the farthest throw
  minSpeed: 11, maxSpeed: 23, // m/s
  respawnMs: 3000,
  safeMs: 1500, // can't be hit right after coming back
  countdownMs: 3000,
  maxPlayers: 10, teamSize: 5,
  walk: 4.2, crouchWalk: 1.8, // m/s
  jumpSpeed: 5.4, gravity: 15, // a jump about 1 m high
  slideMs: 650, slideSpeed: 9, slideEvery: 1100, // a quick low dash
  puFirst: 6000, puEvery: 9000, puWave: 2, puMax: 6, puReach: 1.15, // power-ups: 2 at a time at random places, first 6 s in, then every 9 s, at most 6 on the field
  bigBag: 10, shieldHp: 60, speedBoost: 1.45,
};
// Power-ups that appear around the field. Walk over one to take it.
export const POWERUPS = {
  ammo: { name: 'Snow Sack', text: 'Carry 10 snowballs', ms: 15000, color: 0x5fd3ff, icon: '❄', weight: 3 },
  power: { name: 'Ice Blast', text: 'Double damage', ms: 15000, color: 0xff6a2a, icon: '💥', weight: 3 },
  speed: { name: 'Speed Boots', text: 'Run faster', ms: 15000, color: 0xffd23f, icon: '⚡', weight: 2 },
  shield: { name: 'Snow Shield', text: 'Blocks 60 damage', ms: 15000, color: 0x9b7bff, icon: '🛡', weight: 2 },
  heal: { name: 'Hot Cocoa', text: 'Full health', ms: 0, color: 0x3ee07f, icon: '♥', weight: 2 },
};
export const PU_KINDS = Object.keys(POWERUPS);
// Throwing gear from the store. Each has a trade-off, so nobody buys a straight win.
// speed: [quick tap, full charge] in m/s; cd: ms between throws; dmg: damage multiplier; charge: false = always the same shot.
export const GEAR = {
  hands: { speed: [11, 23], cd: 380, dmg: 1 },
  sling: { speed: [14, 27], cd: 560, dmg: 1 }, // farther and flatter, slower to reload
  blaster: { speed: [25, 25], cd: 230, dmg: 0.75, charge: false }, // quick straight shots that hit a bit softer
};
// A player's look and gear, as sent to the other phones: gear, snowball, splat effect, trail, hat, outfit, scarf, cape.
export const LOADOUT_KEYS = ['gear', 'ball', 'splat', 'trail', 'hat', 'outfit', 'scarf', 'cape'];
export const LOADOUT_DEFAULT = { gear: 'hands', ball: 'classic', splat: 'classic', trail: 'none', hat: 'none', outfit: 'default', scarf: 'team', cape: 'default' };
export const packLoadout = (ld) => LOADOUT_KEYS.map((k) => (ld && ld[k]) || LOADOUT_DEFAULT[k]).join('.');
export function unpackLoadout(s) {
  const parts = typeof s === 'string' ? s.split('.') : [];
  const ld = {};
  LOADOUT_KEYS.forEach((k, i) => { const v = parts[i]; ld[k] = v && /^[a-z]{1,12}$/.test(v) ? v : LOADOUT_DEFAULT[k]; });
  if (!GEAR[ld.gear]) ld.gear = 'hands';
  return ld;
}
export const TEAMS = [{ name: 'Red', color: 0xe8424f }, { name: 'Blue', color: 0x2f7de1 }];
export const COLORS = TEAMS.map((t) => t.color);

let uidCounter = 0;
const uid = (pid) => `${pid}.${++uidCounter}.${Math.floor(Math.random() * 1e6)}`;

export class Match {
  constructor({ pid, name, host, transport, clock = () => Date.now(), practice = false, bots = 0, char = 'knight', botChars = [], botTeams = [], loadout = LOADOUT_DEFAULT, botLoadouts = [], map = 'park' }) {
    this.char = char;
    this.ld = packLoadout(loadout);
    this.map = mapById(map).id;
    this.pid = pid;
    this.name = name;
    this.host = host || practice;
    this.practice = practice;
    this.net = transport;
    this.clock = clock;
    this.offset = 0;
    this.synced = this.host;
    this.state = 'lobby'; // lobby | countdown | play | over | full
    this.startAt = 0;
    this.result = null;
    this.balls = new Map(); // id -> { id, owner, o, v, t0 (match ms), done }
    this.seen = new Set();
    this.events = [];
    this.lastSent = 0;
    this.lastHello = 0;
    this.endSent = false;
    this.lastThrow = -1e12;
    this.ammo = SNOW.maxBalls;
    this.players = new Map();
    this.pus = new Map(); // power-ups on the field: id -> { id, kind, x, z }
    this.taken = new Set();
    this.nextPu = 0;
    this.lastPuList = 0;
    this.rand = Math.random;
    this.judge = new Set([pid]); // players whose hits this phone decides
    { const me = this.addPlayer(pid, name, true); me.char = char; me.ld = unpackLoadout(this.ld); }
    for (let i = 0; i < bots; i++) {
      const bp = `bot${i + 1}`;
      const b = this.addPlayer(bp, ['Test Bot Ana', 'Test Bot Ben', 'Test Bot Cai', 'Test Bot Dee', 'Test Bot Eli', 'Test Bot Fay'][i] || `Test Bot ${i + 1}`, true, true);
      if (botChars[i]) b.char = botChars[i];
      if (botLoadouts[i]) b.ld = unpackLoadout(packLoadout(botLoadouts[i]));
      if (botTeams[i] !== undefined) this.setTeam(b, botTeams[i]);
      this.judge.add(bp);
    }
    this.net.onMessage((m) => this.handle(m));
    if (!this.host) { this.lastHello = clock(); this.send({ type: 'hello', ch: this.char, tm: this.me.team, ld: this.ld }); }
  }

  get me() { return this.players.get(this.pid); }
  now() { return this.clock() + this.offset; }

  addPlayer(pid, name, local = false, bot = false) {
    if (this.players.has(pid)) return this.players.get(pid);
    const i = this.players.size;
    // join the smaller team
    const counts = [0, 0];
    for (const q of this.players.values()) counts[q.team]++;
    const team = counts[1] < counts[0] ? 1 : 0;
    const sp = TEAM_SPAWNS[team][counts[team] % 5];
    const p = { pid, name: name || 'Player', team, color: TEAMS[team].color, slot: counts[team], bot, local, hp: SNOW.hp, kos: 0, outs: 0, alive: true, respawnAt: 0, safeUntil: 0,
      x: sp.x, z: sp.z, y: 0, vy: 0, yaw: sp.yaw, pitch: 0, crouch: false, slide: false, seen: this.clock(), ammo: SNOW.maxBalls, char: 'knight', ld: { ...LOADOUT_DEFAULT } };
    this.players.set(pid, p);
    if (pid !== this.pid) this.events.push({ type: 'player', pid });
    return p;
  }

  team() {
    const t = this.clock();
    return [...this.players.values()].filter((p) => p.local || t - p.seen < 8000);
  }
  canStart() { return this.host && this.state === 'lobby' && (this.practice || this.team().length >= 2); }
  teamOf(pid) { return this.players.get(pid)?.team ?? 0; }
  members(t) { return this.team().filter((p) => p.team === t); }
  setTeam(p, t) { p.team = t; p.color = TEAMS[t].color; }
  // Ask to play on the other team (only in the waiting room, and only if it has room).
  switchTeam() {
    if (this.state !== 'lobby') return false;
    const want = 1 - this.me.team;
    if (this.members(want).length >= SNOW.teamSize) return false;
    this.send({ type: 'team', tm: want });
    return true;
  }

  // The host picks the map in the waiting room; everyone gets it with the start.
  chooseMap(id) {
    if (!this.host || this.state !== 'lobby') return false;
    this.map = mapById(id).id;
    if (!this.practice) this.send({ type: 'map', map: this.map });
    this.events.push({ type: 'map', map: this.map });
    return true;
  }
  setLoadout(ld) { this.ld = packLoadout(ld); this.me.ld = unpackLoadout(this.ld); }

  send(msg) {
    const m = { ...msg, from: this.pid, name: this.name, uid: uid(this.pid) };
    this.seen.add(m.uid);
    if (!this.practice) this.net.publish(m);
    this.handle(m, true);
  }

  startMatch() {
    if (!this.canStart()) return false;
    const team = this.team();
    // everyone gets their team; if one team is empty, the host evens them out
    const teams = Object.fromEntries(team.map((p) => [p.pid, p.team]));
    if (team.length >= 2 && (team.every((p) => teams[p.pid] === 0) || team.every((p) => teams[p.pid] === 1))) team.forEach((p, i) => (teams[p.pid] = i % 2));
    const slots = {}, n = [0, 0];
    for (const p of team) slots[p.pid] = n[teams[p.pid]]++;
    this.send({ type: 'start', at: this.now() + SNOW.countdownMs, slots, teams, names: Object.fromEntries(team.map((p) => [p.pid, p.name])), chars: Object.fromEntries(team.map((p) => [p.pid, p.char])), lds: Object.fromEntries(team.map((p) => [p.pid, packLoadout(p.ld)])), map: this.map });
    return true;
  }

  handle(m, own = false) {
    if (!own) {
      if (!m || m.from === this.pid || this.seen.has(m.uid)) return;
      this.seen.add(m.uid);
      if (m.type !== 'hello' || (this.host && (this.players.has(m.from) || this.team().length < SNOW.maxPlayers))) this.touch(m.from, m.name, m.ch, m.tm, m.ld);
    }
    switch (m.type) {
      case 'hello':
        if (!this.host) break;
        if (!this.players.has(m.from)) { this.send({ type: 'full', to: m.from }); break; }
        this.send({ type: 'room', to: m.from, hostTime: this.now(), state: this.state, startAt: this.startAt, map: this.map, players: this.team().map((p) => [p.pid, p.name, p.char, p.team, packLoadout(p.ld)]) });
        break;
      case 'full':
        if (m.to === this.pid && !this.synced) { this.state = 'full'; this.events.push({ type: 'full' }); }
        break;
      case 'room':
        if (this.host || m.to !== this.pid || this.synced) break;
        this.offset = m.hostTime - this.clock();
        this.synced = true;
        if (m.map) { this.map = mapById(m.map).id; this.events.push({ type: 'map', map: this.map }); }
        for (const [pid, name, ch, tm, ld] of m.players || []) { const p = this.touch(pid, name, ch, undefined, ld); if (pid !== this.pid && (tm === 0 || tm === 1)) this.setTeam(p, tm); }
        // I join the smaller team
        { const c = [0, 0]; for (const q of this.team()) if (q.pid !== this.pid) c[q.team]++; this.setTeam(this.me, c[1] < c[0] ? 1 : 0); this.send({ type: 'team', tm: this.me.team }); }
        this.events.push({ type: 'joined' });
        if (m.state === 'countdown' || m.state === 'play') this.begin(m.at || m.startAt);
        break;
      case 'map':
        if (!this.host && this.state === 'lobby' && m.map) { this.map = mapById(m.map).id; this.events.push({ type: 'map', map: this.map }); }
        break;
      case 'start':
        if (m.slots && !(this.pid in m.slots)) break;
        if (m.map) this.map = mapById(m.map).id;
        for (const [pid, ld] of Object.entries(m.lds || {})) { const q = this.players.get(pid); if (q && pid !== this.pid) q.ld = unpackLoadout(ld); }
        for (const [pid, slot] of Object.entries(m.slots || {})) {
          const p = pid === this.pid ? this.me : this.touch(pid, m.names?.[pid], m.chars?.[pid]);
          if (p) { p.slot = slot; this.setTeam(p, m.teams?.[pid] ?? p.team); this.toSpawn(p, slot); }
        }
        this.begin(m.at);
        break;
      case 'team': { // someone picked a team in the waiting room
        const p = this.players.get(m.from);
        if (p && (m.tm === 0 || m.tm === 1) && this.state === 'lobby') { this.setTeam(p, m.tm); this.events.push({ type: 'teams' }); }
        break;
      }
      case 'p': { // where a player is
        const p = this.players.get(m.from);
        if (!p || p.local) break;
        Object.assign(p, { x: m.x, z: m.z, y: m.y || 0, yaw: m.yaw, pitch: m.pitch, crouch: !!m.c, slide: !!m.s, alive: m.a !== 0, hp: m.hp ?? p.hp });
        if (m.ld && m.ld !== packLoadout(p.ld)) p.ld = unpackLoadout(m.ld);
        if (typeof m.ammo === 'number') p.ammo = m.ammo;
        break;
      }
      case 'throw':
        if (!this.balls.has(m.id)) this.balls.set(m.id, { id: m.id, owner: m.from, o: m.o, v: m.v, t0: m.t0, done: false, pw: m.pw ? 1 : 0, lo: unpackLoadout(m.ld) });
        if (m.from !== this.pid) this.events.push({ type: 'thrown', pid: m.from, id: m.id });
        break;
      case 'hit': { // a hit decided by the victim's phone
        const ball = this.balls.get(m.ball);
        if (ball) ball.done = true;
        const victim = this.players.get(m.victim), by = this.players.get(m.by);
        if (victim) {
          victim.hp = m.hp;
          if (typeof m.sh === 'number') { victim.shieldLeft = m.sh; if (m.sh <= 0 && victim.boost) victim.boost.shield = 0; }
          if (m.ko) { victim.alive = false; victim.outs++; victim.respawnAt = m.respawnAt; victim.boost = {}; victim.shieldLeft = 0; } // a splat loses your power-ups
        }
        if (m.ko && this.host && this.state === 'play' && victim) {
          // the host drops a power-up where the first player of the match fell, and where a top scorer fell
          const others = [...this.players.values()].filter((q) => q !== victim);
          const wasTop = victim.kos > 0 && others.every((q) => victim.kos >= q.kos);
          const first = !this.firstBlood;
          this.firstBlood = true;
          if (first || wasTop) this.dropPowerUp(m.at || victim, first ? 'first' : 'top', victim.pid);
        }
        if (by && m.ko) by.kos++;
        this.events.push({ type: 'hit', victim: m.victim, by: m.by, dmg: m.dmg, head: m.head, hp: m.hp, ko: !!m.ko, at: m.at, mine: m.by === this.pid, me: m.victim === this.pid, blocked: m.blocked || 0, pw: !!m.pw, fx: typeof m.fx === 'string' ? m.fx : 'classic', ball: m.ball });
        break;
      }
      case 'splat': { // a ball hit the snow or a wall
        const ball = this.balls.get(m.ball);
        if (!ball || ball.splat) break;
        // On a slow connection the thrower's "it landed" can arrive before this phone has flown the ball far
        // enough to see whether it hit me first. Fly it up to where it landed before agreeing.
        if (!own && !ball.done && typeof m.t === 'number' && this.judgeBall(ball, ball.t0 + m.t * 1000)) break;
        ball.splat = true; ball.done = true;
        this.events.push({ type: 'splat', at: m.at, what: m.what, id: m.ball });
        break;
      }
      case 'pu': // a new power-up on the field (sent by the host)
        if (this.state !== 'play' || this.taken.has(m.id) || !POWERUPS[m.kind]) break;
        if (!this.pus.has(m.id)) { this.pus.set(m.id, { id: m.id, kind: m.kind, x: m.x, z: m.z }); this.events.push({ type: 'pu', id: m.id, kind: m.kind, why: m.why || '', pid: m.pid }); }
        break;
      case 'pus': // the host's list of power-ups, now and then, in case a message got lost
        if (this.host || this.state !== 'play') break;
        for (const [id, kind, x, z] of m.list || []) if (!this.taken.has(id) && !this.pus.has(id) && POWERUPS[kind]) this.pus.set(id, { id, kind, x, z });
        for (const id of [...this.pus.keys()]) if (!(m.list || []).some((u) => u[0] === id)) this.pus.delete(id);
        break;
      case 'take': { // someone picked up a power-up
        const u = this.pus.get(m.id);
        if (!u || this.taken.has(m.id)) break;
        this.pus.delete(m.id); this.taken.add(m.id);
        const p = this.players.get(m.pid);
        this.applyPowerUp(p, u.kind);
        this.events.push({ type: 'power', pid: m.pid, kind: u.kind, at: { x: u.x, z: u.z }, me: m.pid === this.pid, id: m.id });
        break;
      }
      case 'back': { // came back after a splat
        const p = this.players.get(m.pid || m.from);
        if (p) { p.alive = true; p.hp = SNOW.hp; p.x = m.x; p.z = m.z; p.yaw = m.yaw; p.safeUntil = m.safeUntil; p.y = 0; p.vy = 0; p.slide = false; }
        this.events.push({ type: 'back', pid: p?.pid });
        break;
      }
      case 'end':
        if (this.state === 'play' || this.state === 'countdown') {
          this.state = 'over';
          for (const [pid, kos, outs] of m.scores || []) { const p = this.players.get(pid); if (p) { p.kos = kos; p.outs = outs; } }
          this.result = { winner: m.winner, winTeam: m.winTeam ?? null, draw: !!m.draw, teamScores: m.teamScores || this.teamScores(), scores: m.scores };
          this.events.push({ type: 'end', ...this.result });
        }
        break;
    }
  }

  touch(pid, name, ch, tm, ld) {
    let p = this.players.get(pid);
    if (!p) p = this.addPlayer(pid, name);
    p.seen = this.clock();
    if (name) p.name = name;
    if (typeof ch === 'string' && ch && pid !== this.pid) p.char = ch.slice(0, 20);
    if ((tm === 0 || tm === 1) && pid !== this.pid && this.state === 'lobby') this.setTeam(p, tm);
    if (ld && pid !== this.pid) p.ld = unpackLoadout(ld);
    return p;
  }

  toSpawn(p, slot = p.slot) {
    const sp = TEAM_SPAWNS[p.team][slot % 5];
    p.x = sp.x; p.z = sp.z; p.yaw = sp.yaw; p.pitch = 0;
  }

  begin(at) {
    if (this.state !== 'lobby') return;
    setMap(this.map);
    this.startAt = at;
    this.state = 'countdown';
    for (const p of this.players.values()) { p.hp = SNOW.hp; p.alive = true; p.kos = 0; p.outs = 0; p.boost = {}; p.shieldLeft = 0; if (p.local) p.ammo = SNOW.maxBalls; }
    this.pus.clear(); this.taken.clear(); this.firstBlood = false;
    this.nextPu = at + SNOW.puFirst;
    this.ammo = SNOW.maxBalls;
    this.events.push({ type: 'countdown', at });
  }

  // ---------- power-ups ----------
  gearOf(p) { return GEAR[p?.ld?.gear] || GEAR.hands; }
  boosted(p, kind) { return !!p && (p.boost?.[kind] || 0) > this.now(); }
  boostLeft(p, kind) { return p ? Math.max(0, (p.boost?.[kind] || 0) - this.now()) : 0; }
  maxBalls(p) { return this.boosted(p, 'ammo') ? SNOW.bigBag : SNOW.maxBalls; }
  speedMul(pid) { return this.boosted(this.players.get(pid), 'speed') ? SNOW.speedBoost : 1; }
  // The host puts a new power-up on a free spot now and then.
  randomKind() {
    const total = PU_KINDS.reduce((a, k) => a + POWERUPS[k].weight, 0);
    let r = this.rand() * total;
    for (const k of PU_KINDS) { r -= POWERUPS[k].weight; if (r <= 0) return k; }
    return PU_KINDS[0];
  }
  spawnPowerUp() {
    const avoid = [...this.pus.values(), ...[...this.players.values()].filter((q) => q.alive)];
    const spot = randomOpenSpot(this.rand, avoid, 3);
    if (!spot) return null;
    const id = uid(this.pid);
    this.send({ type: 'pu', id, kind: this.randomKind(), x: spot.x, z: spot.z });
    return id;
  }
  // A power-up dropped where someone fell (first splat of the match, or the top scorer splatted).
  dropPowerUp(at, why, pid) {
    const spot = at && openSpotNear(at.x, at.z);
    if (!spot) return;
    this.send({ type: 'pu', id: uid(this.pid), kind: this.randomKind(), x: spot.x, z: spot.z, why, pid });
  }
  // A player picks one up (decided by the phone that moves that player).
  takePowerUp(pid, id) { this.send({ type: 'take', id, pid }); }
  applyPowerUp(p, kind) {
    const def = POWERUPS[kind];
    if (!p || !def) return;
    p.boost = p.boost || {};
    if (def.ms) p.boost[kind] = this.now() + def.ms;
    if (kind === 'heal') p.hp = SNOW.hp;
    if (kind === 'ammo' && p.local) p.ammo = SNOW.bigBag;
    if (kind === 'shield') p.shieldLeft = SNOW.shieldHp;
    if (p.pid === this.pid) this.ammo = p.ammo;
  }

  timeLeft() { return Math.max(0, this.startAt + SNOW.matchMs - this.now()); }
  playing() { return this.state === 'play'; }

  // A local player (me or a bot) moves by (dx, dz) metres; walls stop them.
  walk(pid, dx, dz) {
    const p = this.players.get(pid);
    if (!p || !p.alive || !(this.state === 'play' || this.state === 'countdown')) return;
    const r = move(p.x, p.z, dx, dz, BODY.radius);
    p.x = r.x; p.z = r.z;
  }

  // Jump (only from the ground).
  jump(pid) {
    const p = this.players.get(pid);
    if (!p || !p.alive || this.state !== 'play' || (p.y || 0) > 0 || p.vy > 0 || p.slideUntil > this.now()) return false;
    p.vy = SNOW.jumpSpeed;
    p.y = 0.001;
    return true;
  }

  // Slide along the snow in direction (dx, dz) (any length); low and fast for a moment.
  slide(pid, dx, dz) {
    const p = this.players.get(pid), t = this.now();
    if (!p || !p.alive || this.state !== 'play' || (p.y || 0) > 0.01 || t < (p.nextSlide || 0)) return false;
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) { dx = -Math.sin(p.yaw); dz = -Math.cos(p.yaw); } else { dx /= l; dz /= l; }
    p.slideDir = { x: dx, z: dz };
    p.slideUntil = t + SNOW.slideMs;
    p.slideT = 0;
    p.nextSlide = t + SNOW.slideMs + SNOW.slideEvery;
    p.slide = true;
    return true;
  }

  // Falling after a jump, and the slide's push. Call every frame for my own players.
  stepBody(pid, dt) {
    // small steps, so a slow phone jumps and slides just as far
    for (let left = Math.min(dt, 0.3); left > 1e-6; left -= 1 / 30) this.stepBodyOnce(pid, Math.min(left, 1 / 30));
  }
  stepBodyOnce(pid, dt) {
    const p = this.players.get(pid);
    if (!p) return;
    if ((p.y || 0) > 0 || p.vy > 0) {
      p.vy = (p.vy || 0) - SNOW.gravity * dt;
      p.y = Math.max(0, (p.y || 0) + p.vy * dt);
      if (p.y === 0) { p.vy = 0; p.landed = this.now(); }
    }
    if (p.slide) {
      p.slideT = (p.slideT || 0) + dt * 1000;
      const left = 1 - p.slideT / SNOW.slideMs;
      if (left <= 0 || !p.alive) p.slide = false;
      else {
        const sp = SNOW.slideSpeed * (0.35 + 0.65 * left) * dt;
        const before = { x: p.x, z: p.z };
        this.walk(pid, p.slideDir.x * sp, p.slideDir.z * sp);
        if (Math.hypot(p.x - before.x, p.z - before.z) < sp * 0.3) p.slide = false; // ran into a wall
      }
    }
  }

  // Throw from a local player. o: start point, v: velocity (m/s). Returns { thrown, why }.
  throwBall(pid, o, v) {
    const p = this.players.get(pid);
    if (!p || !this.judge.has(pid)) return { thrown: false, why: 'not-mine' };
    if (this.state !== 'play') return { thrown: false, why: 'not-yet' };
    if (!p.alive) return { thrown: false, why: 'out' };
    if (p.ammo <= 0) return { thrown: false, why: 'empty' };
    const t = this.now();
    if (t - (p.lastThrow || -1e12) < this.gearOf(p).cd) return { thrown: false, why: 'cooldown' };
    p.lastThrow = t;
    p.ammo--;
    if (pid === this.pid) this.ammo = p.ammo;
    const id = uid(pid);
    const pw = this.boosted(p, 'power') ? 1 : 0; // a double-damage snowball
    const ld = packLoadout(p.ld); // the gear and looks travel with the snowball
    if (pid === this.pid) this.send({ type: 'throw', id, o, v, t0: t, pw, ld });
    else this.handle({ type: 'throw', id, o, v, t0: t, pw, ld, from: pid, uid: id }, true); // a practice bot: nothing goes out
    return { thrown: true, id };
  }

  // Make one more snowball (the caller times the hold).
  scoop(pid) {
    const p = this.players.get(pid);
    if (!p || !p.alive || p.ammo >= this.maxBalls(p)) return false;
    p.ammo++;
    if (pid === this.pid) this.ammo = p.ammo;
    return true;
  }

  // Fly one ball up to time t (match ms). Returns true if it hit one of my players (or splatted) on the way.
  judgeBall(b, t) {
    const ownerTeam = this.teamOf(b.owner);
    const judged = [...this.judge].map((pid) => this.players.get(pid)).filter((p) => p && p.alive && t >= p.safeUntil && (p.team !== ownerTeam || p.pid === b.owner));
    const from = ((b.last ?? b.t0) - b.t0) / 1000, to = (t - b.t0) / 1000;
    if (to <= from) return false;
    const hit = flyBall(b, from, to, judged);
    b.last = t;
    if (!hit) return false;
    b.done = true;
    if (hit.what === 'player') this.landHit(b, this.players.get(hit.pid), hit.head, hit.at);
    else if (b.owner === this.pid || this.judge.has(b.owner)) this.send({ type: 'splat', ball: b.id, at: hit.at, what: hit.what, t: +hit.t.toFixed(3) });
    else this.events.push({ type: 'splat', at: hit.at, what: hit.what, id: b.id, local: true });
    return hit.what === 'player';
  }

  // Move every ball forward and decide hits on the players this phone judges.
  stepBalls() {
    const t = this.now();
    for (const b of this.balls.values()) if (!b.done) this.judgeBall(b, t);
    // forget old balls
    for (const [id, b] of this.balls) if (b.done && t - b.t0 > 8000) this.balls.delete(id);
  }

  landHit(ball, victim, head, at) {
    if (!victim || !victim.alive || this.state !== 'play') return;
    let dmg = Math.round((head ? SNOW.head : SNOW.body) * (GEAR[ball.lo?.gear] || GEAR.hands).dmg) * (ball.pw ? 2 : 1);
    let blocked = 0;
    if (this.boosted(victim, 'shield') && victim.shieldLeft > 0) { // the shield soaks up damage first
      blocked = Math.min(victim.shieldLeft, dmg);
      victim.shieldLeft -= blocked; dmg -= blocked;
      if (victim.shieldLeft <= 0) victim.boost.shield = 0;
    }
    victim.hp = Math.max(0, victim.hp - dmg);
    const ko = victim.hp === 0;
    const respawnAt = ko ? this.now() + SNOW.respawnMs : 0;
    this.send({ type: 'hit', ball: ball.id, victim: victim.pid, by: ball.owner, dmg, head, hp: victim.hp, ko, respawnAt, at, blocked, sh: victim.shieldLeft || 0, pw: ball.pw ? 1 : 0, fx: ball.lo?.splat || 'classic' });
  }

  update() {
    const t = this.now();
    if (this.state === 'countdown' && t >= this.startAt) { this.state = 'play'; this.events.push({ type: 'fight' }); }
    if (this.state === 'play') {
      this.stepBalls();
      // my splatted players come back at the corner farthest from everyone
      for (const pid of this.judge) {
        const p = this.players.get(pid);
        if (p && !p.alive && p.respawnAt && t >= p.respawnAt) {
          const others = [...this.players.values()].filter((q) => q !== p && q.alive && q.team !== p.team);
          let best = TEAM_SPAWNS[p.team][p.slot % 5], bestD = -1;
          for (const sp of TEAM_SPAWNS[p.team]) { const d = Math.min(...others.map((q) => Math.hypot(q.x - sp.x, q.z - sp.z)), 99); if (d > bestD) { bestD = d; best = sp; } }
          p.ammo = SNOW.maxBalls; if (pid === this.pid) this.ammo = p.ammo;
          this.send({ type: 'back', pid, x: best.x, z: best.z, yaw: best.yaw, safeUntil: t + SNOW.safeMs });
          p.respawnAt = 0;
        }
      }
      // power-ups: the host puts them out; my players pick up what they walk over
      if (this.host && t >= this.nextPu) {
        this.nextPu = t + SNOW.puEvery;
        for (let i = 0; i < SNOW.puWave && this.pus.size < SNOW.puMax; i++) this.spawnPowerUp();
      }
      if (this.host && !this.practice && t - this.lastPuList > 4000) {
        this.lastPuList = t;
        this.send({ type: 'pus', list: [...this.pus.values()].map((u) => [u.id, u.kind, u.x, u.z]) });
      }
      for (const pid of this.judge) {
        const p = this.players.get(pid);
        if (!p || !p.alive) continue;
        if (!this.boosted(p, 'ammo') && p.ammo > SNOW.maxBalls) { p.ammo = SNOW.maxBalls; if (pid === this.pid) this.ammo = p.ammo; } // the big sack ran out
        for (const u of this.pus.values()) if (Math.hypot(u.x - p.x, u.z - p.z) < SNOW.puReach && (p.y || 0) < 1.2) { this.takePowerUp(pid, u.id); break; }
      }
      if (this.host && this.timeLeft() <= 0) this.end();
    }
    if (!this.host && !this.synced && this.state !== 'full' && this.clock() - this.lastHello > 2000) {
      this.lastHello = this.clock();
      this.send({ type: 'hello' });
    }
    if (!this.practice && this.synced && this.clock() - this.lastSent > (this.team().length > 4 ? 110 : 80)) {
      this.lastSent = this.clock();
      const me = this.me;
      this.send({ type: 'p', ch: this.char, ld: this.ld, tm: me.team, x: +me.x.toFixed(2), z: +me.z.toFixed(2), y: +(me.y || 0).toFixed(2), yaw: +me.yaw.toFixed(3), pitch: +me.pitch.toFixed(3), c: me.crouch ? 1 : 0, s: me.slide ? 1 : 0, a: me.alive ? 1 : 0, hp: me.hp, ammo: me.ammo });
    }
    const ev = this.events;
    this.events = [];
    return ev;
  }

  standings() {
    return this.team().map((p) => ({ pid: p.pid, name: p.name, kos: p.kos, outs: p.outs, color: p.color, team: p.team, char: p.char })).sort((a, b) => b.kos - a.kos || a.outs - b.outs);
  }
  teamScores() {
    const s = [0, 0];
    for (const p of this.team()) s[p.team] += p.kos;
    return s;
  }

  end() {
    if (this.endSent) return;
    this.endSent = true;
    const s = this.standings(), ts = this.teamScores();
    const draw = ts[0] === ts[1];
    const winTeam = draw ? null : ts[0] > ts[1] ? 0 : 1;
    const best = s.find((p) => p.team === winTeam);
    this.send({ type: 'end', winTeam, winner: best?.pid ?? null, draw, teamScores: ts, scores: s.map((p) => [p.pid, p.kos, p.outs]) });
  }
}
