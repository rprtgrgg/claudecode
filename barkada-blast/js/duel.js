// Barkada Blast - Duel and Practice rules (no browser APIs, so they can be tested in Node).
// Duel: two friends in the same place. A shot counts when the shooter's crosshair is on a person the phone can see.
// Each hit takes health off the rival's bar, by body part (head most, feet least); a player is out when their bar is empty.
// The player who gets hit is the judge of their own health and confirms each hit back to the shooter.
// Practice: one phone, shoot any person in view to empty a practice target's bar.

export const DUEL = {
  hp: 1000,
  // damage by the body part under the crosshair
  parts: { head: 250, body: 100, arm: 60, leg: 70, foot: 40 },
  dmg: 100, // body shot (kept for older code)
  headDmg: 250,
  matchMs: 180000,
  mag: 12,
  reloadMs: 2000,
  fireMs: 280,
  immuneMs: 500, // after a hit, a short moment where you can't be hit again
  countdownMs: 3000,
  maxPlayers: 2,
};

export const PART_NAMES = { head: 'HEADSHOT', body: 'BODY', arm: 'ARM', leg: 'LEG', foot: 'FOOT' };
export const partOf = (zone) => (typeof zone === 'string' && Object.hasOwn(DUEL.parts, zone) ? zone : 'body');
export const dmgFor = (zone) => DUEL.parts[partOf(zone)];

let uidCounter = 0;
const uid = (pid) => `${pid}.${++uidCounter}.${Math.floor(Math.random() * 1e6)}`;

export class DuelSession {
  constructor({ pid, name, host, transport, clock = () => Date.now(), practice = false }) {
    this.kind = practice ? 'practice' : 'duel';
    this.pid = pid;
    this.name = name;
    this.host = host || practice;
    this.practice = practice;
    this.net = transport;
    this.clock = clock;
    this.offset = 0;
    this.synced = this.host;
    this.state = 'lobby'; // lobby | countdown | play | won | lost | draw
    this.startAt = 0;
    this.me = { pid, name, hits: 0, hp: DUEL.hp };
    this.ammo = DUEL.mag;
    this.reloadUntil = 0;
    this.lastShot = 0;
    this.lastHitAt = -1e12;
    this.target = { hp: DUEL.hp, downs: 0 }; // practice target
    this.seen = new Set();
    this.events = [];
    this.lastSent = 0;
    this.endSent = false;
    this.players = new Map([[pid, { pid, name, hits: 0, hp: DUEL.hp, seen: clock() }]]);
    this.net.onMessage((m) => this.handle(m));
    if (!this.host) { this.lastHello = clock(); this.send({ type: 'hello' }); }
  }

  now() { return this.clock() + this.offset; }

  send(msg) {
    const m = { ...msg, from: this.pid, name: this.name, uid: uid(this.pid) };
    this.seen.add(m.uid);
    if (!this.practice) this.net.publish(m);
    this.handle(m, true);
  }

  team() {
    const t = this.clock();
    return [...this.players.values()].filter((p) => p.pid === this.pid || t - p.seen < 8000);
  }
  rival() { return this.team().find((p) => p.pid !== this.pid) || null; }
  canStart() { return this.host && this.state === 'lobby' && (this.practice || this.team().length === DUEL.maxPlayers); }

  startMatch() {
    if (!this.canStart()) return false;
    this.send({ type: 'start', at: this.now() + DUEL.countdownMs, players: this.team().map((p) => p.pid) });
    return true;
  }

  handle(m, own = false) {
    if (!own) {
      if (!m || m.from === this.pid || this.seen.has(m.uid)) return;
      this.seen.add(m.uid);
      // a hello only joins the host's room, and only while there's space
      if (m.type !== 'hello' || (this.host && (this.players.has(m.from) || this.team().length < DUEL.maxPlayers))) this.touch(m.from, m.name);
    }
    switch (m.type) {
      case 'hello':
        if (!this.host) break;
        if (!this.players.has(m.from)) { this.send({ type: 'full', to: m.from }); break; }
        this.send({ type: 'room', to: m.from, hostTime: this.now(), state: this.state, startAt: this.startAt });
        break;
      case 'full':
        if (m.to === this.pid && !this.synced) { this.state = 'full'; this.events.push({ type: 'full' }); }
        break;
      case 'room':
        if (this.host || m.to !== this.pid || this.synced) break;
        this.offset = m.hostTime - this.clock();
        this.synced = true;
        this.events.push({ type: 'joined' });
        if (m.state === 'countdown' || m.state === 'play') this.begin(m.startAt);
        break;
      case 'start':
        if (!m.players || m.players.includes(this.pid)) this.begin(m.at);
        break;
      case 'tag': // someone's shot landed on a person while I'm their rival
        if (m.to !== this.pid || this.state !== 'play' || this.me.hp <= 0) break;
        if (this.now() - this.lastHitAt < DUEL.immuneMs) break;
        this.lastHitAt = this.now();
        const zone = partOf(m.zone), dmg = dmgFor(zone);
        this.me.hp = Math.max(0, this.me.hp - dmg);
        this.events.push({ type: 'hurt', by: this.players.get(m.from)?.name || 'Your rival', dmg, zone, hp: this.me.hp, hd: typeof m.hd === 'number' ? m.hd : null });
        this.send({ type: 'hitc', to: m.from, hp: this.me.hp, dmg, zone });
        break;
      case 'hitc': { // a hit confirmed by the player who took it
        const shooter = this.players.get(m.to), victim = this.players.get(m.from);
        if (shooter) shooter.hits++;
        if (victim) victim.hp = m.hp;
        if (m.to === this.pid) { this.me.hits++; this.events.push({ type: 'confirmed', hp: m.hp, dmg: m.dmg, zone: m.zone }); }
        if (this.host && m.hp <= 0) this.end(m.to);
        break;
      }
      case 'state': {
        const p = this.players.get(m.from);
        if (p && m.from !== this.pid) { p.hits = Math.max(p.hits, m.hits || 0); p.hp = Math.min(p.hp, m.hp ?? p.hp); }
        break;
      }
      case 'end':
        if (this.state === 'play' || this.state === 'countdown') {
          this.state = m.draw ? 'draw' : m.winner === this.pid ? 'won' : 'lost';
          this.events.push({ type: 'end', result: this.state, winner: m.winner });
        }
        break;
    }
  }

  touch(pid, name) {
    const p = this.players.get(pid);
    if (p) { p.seen = this.clock(); if (name) p.name = name; return; }
    this.players.set(pid, { pid, name: name || 'Player', hits: 0, hp: DUEL.hp, seen: this.clock() });
    this.events.push({ type: 'player', pid });
  }

  begin(at) {
    if (this.state !== 'lobby') return;
    this.startAt = at;
    this.state = 'countdown';
    this.events.push({ type: 'countdown', at });
  }

  timeLeft() {
    return this.practice ? Infinity : Math.max(0, this.startAt + DUEL.matchMs - this.now());
  }

  update() {
    const t = this.now();
    this.reloading();
    this.players.set(this.pid, { ...this.players.get(this.pid), ...this.me, seen: this.clock() });
    if (this.state === 'countdown' && t >= this.startAt) { this.state = 'play'; this.events.push({ type: 'fight' }); }
    if (this.host && !this.practice && this.state === 'play' && this.timeLeft() <= 0) {
      // time's up: whoever has more health left wins
      const ps = this.team().sort((a, b) => b.hp - a.hp);
      if (ps.length > 1 && ps[0].hp === ps[1].hp) this.end(null, true);
      else this.end(ps[0].pid);
    }
    if (!this.host && !this.synced && this.state !== 'full' && this.clock() - (this.lastHello || 0) > 2000) {
      this.lastHello = this.clock();
      this.send({ type: 'hello' });
    }
    if (!this.practice && this.synced && this.clock() - this.lastSent > 1000) {
      this.lastSent = this.clock();
      this.send({ type: 'state', hits: this.me.hits, hp: this.me.hp });
    }
    const ev = this.events;
    this.events = [];
    return ev;
  }

  end(winner, draw = false) {
    if (this.endSent) return;
    this.endSent = true;
    this.send({ type: 'end', winner, draw });
  }

  reloading() {
    if (this.reloadUntil && this.clock() >= this.reloadUntil) { this.reloadUntil = 0; this.ammo = DUEL.mag; }
    return this.reloadUntil > 0;
  }

  reload() {
    if (this.reloading() || this.ammo === DUEL.mag) return false;
    this.reloadUntil = this.clock() + DUEL.reloadMs;
    return true;
  }

  canShoot() { return (this.state === 'countdown' || this.state === 'play') && this.me.hp > 0; }

  // onPerson: the crosshair was on a person the camera could see when FIRE was pressed.
  // zone: 'head' | 'body' | 'arm' | 'leg' | 'foot'.
  // Returns { shot } and why not: 'cooldown' | 'reloading' | 'empty' | 'off'.
  // heading: the shooter's compass direction in degrees (or null), so the rival can see where the shot came from.
  fire(onPerson, zone = 'body', heading = null) {
    const c = this.clock();
    if (!this.canShoot()) return { shot: false, tagged: false, why: 'off' };
    if (this.reloading()) return { shot: false, tagged: false, why: 'reloading' };
    if (c - this.lastShot < DUEL.fireMs) return { shot: false, tagged: false, why: 'cooldown' };
    if (this.ammo <= 0) { this.reload(); return { shot: false, tagged: false, why: 'empty' }; }
    this.lastShot = c;
    this.ammo--;
    if (this.ammo === 0) this.reload();
    let tagged = false;
    if (onPerson && this.state === 'play') {
      if (this.practice) {
        zone = partOf(zone);
        const dmg = dmgFor(zone);
        this.me.hits++; tagged = true;
        this.target.hp = Math.max(0, this.target.hp - dmg);
        this.events.push({ type: 'confirmed', practice: true, dmg, zone, hp: this.target.hp });
        if (this.target.hp === 0) { this.target.downs++; this.events.push({ type: 'targetDown' }); this.target.hp = DUEL.hp; }
      } else {
        const r = this.rival();
        if (r) { this.send({ type: 'tag', to: r.pid, zone, hd: heading }); tagged = true; }
      }
    }
    return { shot: true, tagged };
  }
}
