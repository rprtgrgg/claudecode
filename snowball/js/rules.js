// Barkada Snowball Fight - match rules (no browser parts, so they can be tested in Node).
// Up to 4 friends (or you and 3 practice bots) in a snowy arena. Throw snowballs; a hit takes health
// (more on the head). At 0 health you're splatted, and you come back at a fort a few seconds later.
// When time runs out, whoever splatted the most players wins.
// Fairness: each phone judges hits on its own player (and on its bots in practice), then tells everyone.

import { flyBall, SPAWNS, move, BODY } from './world.js';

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
  maxPlayers: 4,
  walk: 4.2, crouchWalk: 1.8, // m/s
  jumpSpeed: 5.4, gravity: 15, // a jump about 1 m high
  slideMs: 650, slideSpeed: 9, slideEvery: 1100, // a quick low dash
};
export const COLORS = [0xe8424f, 0x2f7de1, 0x2fb36a, 0xf2a31b];

let uidCounter = 0;
const uid = (pid) => `${pid}.${++uidCounter}.${Math.floor(Math.random() * 1e6)}`;

export class Match {
  constructor({ pid, name, host, transport, clock = () => Date.now(), practice = false, bots = 0 }) {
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
    this.judge = new Set([pid]); // players whose hits this phone decides
    this.addPlayer(pid, name, true);
    for (let i = 0; i < bots; i++) {
      const bp = `bot${i + 1}`;
      this.addPlayer(bp, ['Test Bot Ana', 'Test Bot Ben', 'Test Bot Cai'][i] || `Test Bot ${i + 1}`, true, true);
      this.judge.add(bp);
    }
    this.net.onMessage((m) => this.handle(m));
    if (!this.host) { this.lastHello = clock(); this.send({ type: 'hello', color: this.me.color }); }
  }

  get me() { return this.players.get(this.pid); }
  now() { return this.clock() + this.offset; }

  addPlayer(pid, name, local = false, bot = false) {
    if (this.players.has(pid)) return this.players.get(pid);
    const i = this.players.size;
    const sp = SPAWNS[i % SPAWNS.length];
    const p = { pid, name: name || 'Player', color: COLORS[i % COLORS.length], slot: i, bot, local, hp: SNOW.hp, kos: 0, outs: 0, alive: true, respawnAt: 0, safeUntil: 0,
      x: sp.x, z: sp.z, y: 0, vy: 0, yaw: sp.yaw, pitch: 0, crouch: false, slide: false, seen: this.clock(), ammo: SNOW.maxBalls };
    this.players.set(pid, p);
    if (pid !== this.pid) this.events.push({ type: 'player', pid });
    return p;
  }

  team() {
    const t = this.clock();
    return [...this.players.values()].filter((p) => p.local || t - p.seen < 8000);
  }
  canStart() { return this.host && this.state === 'lobby' && (this.practice || this.team().length >= 2); }

  send(msg) {
    const m = { ...msg, from: this.pid, name: this.name, uid: uid(this.pid) };
    this.seen.add(m.uid);
    if (!this.practice) this.net.publish(m);
    this.handle(m, true);
  }

  startMatch() {
    if (!this.canStart()) return false;
    const team = this.team();
    // the host deals out the four corners
    const slots = Object.fromEntries(team.map((p, i) => [p.pid, i]));
    this.send({ type: 'start', at: this.now() + SNOW.countdownMs, slots, names: Object.fromEntries(team.map((p) => [p.pid, p.name])) });
    return true;
  }

  handle(m, own = false) {
    if (!own) {
      if (!m || m.from === this.pid || this.seen.has(m.uid)) return;
      this.seen.add(m.uid);
      if (m.type !== 'hello' || (this.host && (this.players.has(m.from) || this.team().length < SNOW.maxPlayers))) this.touch(m.from, m.name);
    }
    switch (m.type) {
      case 'hello':
        if (!this.host) break;
        if (!this.players.has(m.from)) { this.send({ type: 'full', to: m.from }); break; }
        this.send({ type: 'room', to: m.from, hostTime: this.now(), state: this.state, startAt: this.startAt, players: this.team().map((p) => [p.pid, p.name]) });
        break;
      case 'full':
        if (m.to === this.pid && !this.synced) { this.state = 'full'; this.events.push({ type: 'full' }); }
        break;
      case 'room':
        if (this.host || m.to !== this.pid || this.synced) break;
        this.offset = m.hostTime - this.clock();
        this.synced = true;
        for (const [pid, name] of m.players || []) this.touch(pid, name);
        this.events.push({ type: 'joined' });
        if (m.state === 'countdown' || m.state === 'play') this.begin(m.at || m.startAt);
        break;
      case 'start':
        if (m.slots && !(this.pid in m.slots)) break;
        for (const [pid, slot] of Object.entries(m.slots || {})) {
          const p = this.touch(pid, m.names?.[pid]);
          if (p) { p.slot = slot; p.color = COLORS[slot % COLORS.length]; this.toSpawn(p, slot); }
        }
        this.begin(m.at);
        break;
      case 'p': { // where a player is
        const p = this.players.get(m.from);
        if (!p || p.local) break;
        Object.assign(p, { x: m.x, z: m.z, y: m.y || 0, yaw: m.yaw, pitch: m.pitch, crouch: !!m.c, slide: !!m.s, alive: m.a !== 0, hp: m.hp ?? p.hp });
        if (typeof m.ammo === 'number') p.ammo = m.ammo;
        break;
      }
      case 'throw':
        if (!this.balls.has(m.id)) this.balls.set(m.id, { id: m.id, owner: m.from, o: m.o, v: m.v, t0: m.t0, done: false });
        if (m.from !== this.pid) this.events.push({ type: 'thrown', pid: m.from, id: m.id });
        break;
      case 'hit': { // a hit decided by the victim's phone
        const ball = this.balls.get(m.ball);
        if (ball) ball.done = true;
        const victim = this.players.get(m.victim), by = this.players.get(m.by);
        if (victim) { victim.hp = m.hp; if (m.ko) { victim.alive = false; victim.outs++; victim.respawnAt = m.respawnAt; } }
        if (by && m.ko) by.kos++;
        this.events.push({ type: 'hit', victim: m.victim, by: m.by, dmg: m.dmg, head: m.head, hp: m.hp, ko: !!m.ko, at: m.at, mine: m.by === this.pid, me: m.victim === this.pid });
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
          this.result = { winner: m.winner, draw: !!m.draw, scores: m.scores };
          this.events.push({ type: 'end', ...this.result });
        }
        break;
    }
  }

  touch(pid, name) {
    let p = this.players.get(pid);
    if (!p) p = this.addPlayer(pid, name);
    p.seen = this.clock();
    if (name) p.name = name;
    return p;
  }

  toSpawn(p, slot = p.slot) {
    const sp = SPAWNS[slot % SPAWNS.length];
    p.x = sp.x; p.z = sp.z; p.yaw = sp.yaw; p.pitch = 0;
  }

  begin(at) {
    if (this.state !== 'lobby') return;
    this.startAt = at;
    this.state = 'countdown';
    for (const p of this.players.values()) { p.hp = SNOW.hp; p.alive = true; p.kos = 0; p.outs = 0; if (p.local) p.ammo = SNOW.maxBalls; }
    this.ammo = SNOW.maxBalls;
    this.events.push({ type: 'countdown', at });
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
    if (t - (p.lastThrow || -1e12) < SNOW.throwMs) return { thrown: false, why: 'cooldown' };
    p.lastThrow = t;
    p.ammo--;
    if (pid === this.pid) this.ammo = p.ammo;
    const id = uid(pid);
    if (pid === this.pid) this.send({ type: 'throw', id, o, v, t0: t });
    else this.handle({ type: 'throw', id, o, v, t0: t, from: pid, uid: id }, true); // a practice bot: nothing goes out
    return { thrown: true, id };
  }

  // Make one more snowball (the caller times the hold).
  scoop(pid) {
    const p = this.players.get(pid);
    if (!p || !p.alive || p.ammo >= SNOW.maxBalls) return false;
    p.ammo++;
    if (pid === this.pid) this.ammo = p.ammo;
    return true;
  }

  // Fly one ball up to time t (match ms). Returns true if it hit one of my players (or splatted) on the way.
  judgeBall(b, t) {
    const judged = [...this.judge].map((pid) => this.players.get(pid)).filter((p) => p && p.alive && t >= p.safeUntil);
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
    const dmg = head ? SNOW.head : SNOW.body;
    victim.hp = Math.max(0, victim.hp - dmg);
    const ko = victim.hp === 0;
    const respawnAt = ko ? this.now() + SNOW.respawnMs : 0;
    this.send({ type: 'hit', ball: ball.id, victim: victim.pid, by: ball.owner, dmg, head, hp: victim.hp, ko, respawnAt, at });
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
          const others = [...this.players.values()].filter((q) => q !== p && q.alive);
          let best = SPAWNS[p.slot % SPAWNS.length], bestD = -1;
          for (const sp of SPAWNS) { const d = Math.min(...others.map((q) => Math.hypot(q.x - sp.x, q.z - sp.z)), 99); if (d > bestD) { bestD = d; best = sp; } }
          p.ammo = SNOW.maxBalls; if (pid === this.pid) this.ammo = p.ammo;
          this.send({ type: 'back', pid, x: best.x, z: best.z, yaw: best.yaw, safeUntil: t + SNOW.safeMs });
          p.respawnAt = 0;
        }
      }
      if (this.host && this.timeLeft() <= 0) this.end();
    }
    if (!this.host && !this.synced && this.state !== 'full' && this.clock() - this.lastHello > 2000) {
      this.lastHello = this.clock();
      this.send({ type: 'hello' });
    }
    if (!this.practice && this.synced && this.clock() - this.lastSent > 80) {
      this.lastSent = this.clock();
      const me = this.me;
      this.send({ type: 'p', x: +me.x.toFixed(2), z: +me.z.toFixed(2), y: +(me.y || 0).toFixed(2), yaw: +me.yaw.toFixed(3), pitch: +me.pitch.toFixed(3), c: me.crouch ? 1 : 0, s: me.slide ? 1 : 0, a: me.alive ? 1 : 0, hp: me.hp, ammo: me.ammo });
    }
    const ev = this.events;
    this.events = [];
    return ev;
  }

  standings() {
    return this.team().map((p) => ({ pid: p.pid, name: p.name, kos: p.kos, outs: p.outs, color: p.color })).sort((a, b) => b.kos - a.kos || a.outs - b.outs);
  }

  end() {
    if (this.endSent) return;
    this.endSent = true;
    const s = this.standings();
    const draw = s.length > 1 && s[0].kos === s[1].kos && s[0].outs === s[1].outs;
    this.send({ type: 'end', winner: draw ? null : s[0]?.pid, draw, scores: s.map((p) => [p.pid, p.kos, p.outs]) });
  }
}
