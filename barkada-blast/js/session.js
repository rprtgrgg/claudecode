// Barkada Blast - one player's view of a match. No browser APIs: the transport and clock are passed in.
// The host phone decides when the match and each wave start; every phone builds the same waves from the seed.
import { CFG, makeWave, reachTime, alive, pickTarget, blastTargets } from './core.js?v=8';

let uidCounter = 0;
const uid = (pid) => `${pid}.${++uidCounter}.${Math.floor(Math.random() * 1e6)}`;

export class Session {
  constructor({ pid, name, host, transport, clock = () => Date.now(), solo = false }) {
    this.pid = pid;
    this.name = name;
    this.host = host;
    this.solo = solo;
    this.net = transport;
    this.clock = clock;
    this.offset = 0; // host time minus local time
    this.synced = host;
    this.state = 'lobby'; // lobby | countdown | play | break | won | lost
    this.seed = 0;
    this.n = 0;
    this.waveStart = 0;
    this.nextAt = 0;
    this.startAt = 0;
    this.enemies = [];
    this.seen = new Set();
    this.events = [];
    this.lastSent = 0;
    this.endSent = false;
    this.me = { pid, name, score: 0, hp: CFG.hp, down: false, kills: 0 };
    this.ammo = CFG.mag;
    this.grenades = CFG.grenades;
    this.reloadUntil = 0;
    this.lastShot = 0;
    this.players = new Map([[pid, { ...this.me, seen: clock() }]]);
    this.net.onMessage((m) => this.handle(m));
    if (!host) { this.lastHello = clock(); this.send({ type: 'hello' }); }
  }

  now() { return this.clock() + this.offset; }

  send(msg) {
    const m = { ...msg, from: this.pid, name: this.name, uid: uid(this.pid) };
    this.seen.add(m.uid);
    this.net.publish(m);
    this.handle(m, true);
  }

  // Host only: start the match after a short countdown.
  startMatch() {
    if (!this.host || this.state !== 'lobby') return;
    const seed = Math.floor(Math.random() * 2 ** 31);
    this.send({ type: 'start', seed, at: this.now() + CFG.countdownMs });
  }

  handle(m, own = false) {
    if (!own) {
      if (!m || m.from === this.pid || this.seen.has(m.uid)) return;
      this.seen.add(m.uid);
      if (m.from) this.touch(m.from, m.name);
    }
    switch (m.type) {
      case 'hello':
        if (this.host) this.send({ type: 'room', to: m.from, hostTime: this.now(), state: this.state, seed: this.seed, n: this.n, waveStart: this.waveStart, startAt: this.startAt });
        break;
      case 'room':
        if (this.host || m.to !== this.pid || this.synced) break;
        this.offset = m.hostTime - this.clock();
        this.synced = true;
        this.events.push({ type: 'joined' });
        if (m.state === 'countdown') this.beginCountdown(m.seed, m.startAt);
        else if (m.state === 'play' || m.state === 'break') { this.seed = m.seed; this.beginWave(m.n, m.waveStart); }
        break;
      case 'start':
        this.beginCountdown(m.seed, m.at);
        break;
      case 'wave':
        if (m.n > this.n) this.beginWave(m.n, m.start);
        break;
      case 'dmg': {
        const e = this.enemies.find((x) => x.id === m.id);
        if (!e || e.dead) break;
        e.hp -= m.amt;
        if (e.hp <= 0) {
          e.dead = true;
          this.events.push({ type: 'kill', id: e.id, by: m.from, mine: m.from === this.pid });
          if (m.from === this.pid) { this.me.score += CFG.types[e.type].score; this.me.kills++; }
        } else this.events.push({ type: 'hit', id: e.id });
        break;
      }
      case 'state': {
        const p = this.players.get(m.from);
        if (p && m.from !== this.pid) Object.assign(p, { score: m.score, hp: m.hp, down: m.down, kills: m.kills });
        break;
      }
      case 'end':
        if (this.state !== 'won' && this.state !== 'lost') {
          this.state = m.result;
          this.events.push({ type: 'end', result: m.result });
        }
        break;
    }
  }

  touch(pid, name) {
    const p = this.players.get(pid);
    if (p) { p.seen = this.clock(); if (name) p.name = name; }
    else {
      this.players.set(pid, { pid, name: name || 'Player', score: 0, hp: CFG.hp, down: false, kills: 0, seen: this.clock() });
      this.events.push({ type: 'player', pid });
    }
  }

  beginCountdown(seed, at) {
    if (this.state !== 'lobby') return;
    this.seed = seed;
    this.startAt = at;
    this.state = 'countdown';
    this.events.push({ type: 'countdown', at });
  }

  beginWave(n, start) {
    this.n = n;
    this.waveStart = start;
    this.enemies = makeWave(n, this.seed, start);
    this.state = 'play';
    this.nextAt = 0;
    if (this.me.down) {
      this.me.down = false;
      this.me.hp = CFG.reviveHp;
      this.events.push({ type: 'revived' });
    }
    this.events.push({ type: 'wave', n });
  }

  team() {
    const t = this.clock();
    return [...this.players.values()].filter((p) => p.pid === this.pid || t - p.seen < 6000);
  }

  update() {
    const t = this.now();
    this.reloading();
    this.players.set(this.pid, { ...this.players.get(this.pid), ...this.me, seen: this.clock() });

    if (this.state === 'countdown' && t >= this.startAt) {
      if (this.host) this.send({ type: 'wave', n: 1, start: this.startAt });
    }

    if (this.state === 'play') {
      for (const e of this.enemies) {
        if (e.dead || e.reached || t < reachTime(e)) continue;
        e.reached = true;
        this.events.push({ type: 'reached', id: e.id });
        if (!this.me.down) {
          this.me.hp = Math.max(0, this.me.hp - CFG.types[e.type].dmg);
          this.events.push({ type: 'hurt', dmg: CFG.types[e.type].dmg });
          if (this.me.hp === 0) {
            this.me.down = true;
            this.events.push({ type: 'down' });
            this.sendState(true);
          }
        }
      }
      const cleared = this.enemies.every((e) => e.dead || e.reached);
      if (cleared && this.host) {
        if (this.n >= CFG.waves) this.end('won');
        else if (!this.nextAt) {
          this.nextAt = t + CFG.breakMs;
          this.state = 'break';
          this.send({ type: 'wave', n: this.n + 1, start: this.nextAt });
        }
      } else if (cleared) {
        this.state = 'break';
      }
    }

    if (this.host && (this.state === 'play' || this.state === 'break')) {
      const team = this.team();
      if (team.length && team.every((p) => p.down)) this.end('lost');
    }

    if (!this.host && !this.synced && this.clock() - (this.lastHello || 0) > 2000) {
      this.lastHello = this.clock();
      this.send({ type: 'hello' });
    }
    if (this.clock() - this.lastSent > 1000) this.sendState();
    const ev = this.events;
    this.events = [];
    return ev;
  }

  end(result) {
    if (this.endSent) return;
    this.endSent = true;
    this.send({ type: 'end', result });
  }

  sendState(force = false) {
    if (this.solo && !force) { this.lastSent = this.clock(); return; }
    this.lastSent = this.clock();
    this.send({ type: 'state', score: this.me.score, hp: this.me.hp, down: this.me.down, kills: this.me.kills });
  }

  canShoot() {
    return this.state === 'play' && !this.me.down;
  }

  reloading() {
    if (this.reloadUntil && this.clock() >= this.reloadUntil) { this.reloadUntil = 0; this.ammo = CFG.mag; }
    return this.reloadUntil > 0;
  }

  reload() {
    if (this.reloading() || this.ammo === CFG.mag) return false;
    this.reloadUntil = this.clock() + CFG.reloadMs;
    return true;
  }

  // dir: unit aim vector. Returns { shot, hit, target } for the renderer.
  fire(dir, assist) {
    const c = this.clock();
    if (!this.canShoot() || this.reloading() || c - this.lastShot < CFG.fireMs) return { shot: false };
    if (this.ammo <= 0) { this.reload(); return { shot: false, empty: true }; }
    this.lastShot = c;
    this.ammo--;
    const hit = pickTarget(this.enemies, this.now(), dir, assist);
    if (hit) this.send({ type: 'dmg', id: hit.e.id, amt: 1 });
    if (this.ammo === 0) this.reload();
    return { shot: true, hit: hit ? hit.e : null, point: hit ? hit.p : null };
  }

  grenade(dir) {
    if (!this.canShoot() || this.grenades <= 0) return null;
    this.grenades--;
    const { center, hits } = blastTargets(this.enemies, this.now(), dir);
    for (const e of hits) this.send({ type: 'dmg', id: e.id, amt: CFG.grenadeDmg });
    return { center, count: hits.length };
  }

  aliveEnemies() {
    const t = this.now();
    return this.enemies.filter((e) => alive(e, t));
  }
}
