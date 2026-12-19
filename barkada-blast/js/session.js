// Barkada Blast - one player's view of a match. No browser APIs: the transport and clock are passed in.
// The host phone decides when the match and each wave start, keeps the shrine's health and judges each wave's goal.
// Every phone builds the same zombies from the seed.
import { CFG, makeWave, enemyPos, reachTime, strikes, alive, pickTarget, blastTargets, defaultShrine } from './core.js?v=11';

let uidCounter = 0;
const uid = (pid) => `${pid}.${++uidCounter}.${Math.floor(Math.random() * 1e6)}`;

export class Session {
  constructor({ pid, name, host, transport, clock = () => Date.now(), solo = false, mode = 'shrine' }) {
    this.pid = pid;
    this.name = name;
    this.host = host;
    this.hostPid = host ? pid : null;
    this.solo = solo;
    this.mode = mode;
    this.net = transport;
    this.clock = clock;
    this.offset = 0; // host time minus local time
    this.synced = host;
    this.state = 'lobby'; // lobby | countdown | play | won | lost
    this.seed = 0;
    this.n = 0;
    this.waveStart = 0;
    this.startAt = 0;
    this.cleared = 0; // last wave the squad finished
    this.enemies = [];
    this.S = defaultShrine();
    this.shrineHp = CFG.shrineHp;
    this.steps = 0; // my steps this wave
    this.stepsOk = false; // this phone can count steps
    this.seen = new Set();
    this.events = [];
    this.lastSent = 0;
    this.dirty = false;
    this.endSent = false;
    this.me = { pid, name, score: 0, hp: CFG.hp, down: false, kills: 0 };
    this.ammo = CFG.mag;
    this.grenades = CFG.grenades;
    this.reloadUntil = 0;
    this.lastShot = 0;
    this.players = new Map([[pid, { ...this.me, steps: 0, stepsOk: false, seen: clock() }]]);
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

  // Where this phone's shrine stands (in front of the player when the match starts).
  setShrine(x, z) { this.S = { x, z }; }

  // Host only: start the match after a short countdown.
  startMatch() {
    if (!this.host || this.state !== 'lobby') return;
    const seed = Math.floor(Math.random() * 2 ** 31);
    this.send({ type: 'start', seed, mode: this.mode, at: this.now() + CFG.countdownMs });
  }

  handle(m, own = false) {
    if (!own) {
      if (!m || m.from === this.pid || this.seen.has(m.uid)) return;
      this.seen.add(m.uid);
      if (m.from) this.touch(m.from, m.name);
    }
    switch (m.type) {
      case 'hello':
        if (this.host) this.send({ type: 'room', to: m.from, hostTime: this.now(), state: this.state, mode: this.mode, seed: this.seed, n: this.n, waveStart: this.waveStart, startAt: this.startAt, shrineHp: this.shrineHp });
        break;
      case 'room':
        if (this.host || m.to !== this.pid || this.synced) break;
        this.offset = m.hostTime - this.clock();
        this.synced = true;
        this.hostPid = m.from;
        this.mode = m.mode || this.mode;
        this.shrineHp = m.shrineHp ?? this.shrineHp;
        this.events.push({ type: 'joined' });
        if (m.state === 'countdown') this.beginCountdown(m.seed, m.startAt, m.mode);
        else if (m.state === 'play') { this.seed = m.seed; this.startAt = m.startAt; this.beginWave(m.n, m.waveStart); }
        break;
      case 'start':
        this.beginCountdown(m.seed, m.at, m.mode);
        break;
      case 'wave':
        if (m.n > this.n) {
          if (m.cleared) { this.cleared = m.cleared; this.events.push({ type: 'cleared', n: m.cleared, mode: this.mode }); }
          this.beginWave(m.n, m.start);
        }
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
        if (p && m.from !== this.pid) Object.assign(p, { score: m.score, hp: m.hp, down: m.down, kills: m.kills, steps: m.steps || 0, stepsOk: !!m.stepsOk });
        if (m.from === this.hostPid && !this.host && typeof m.shrineHp === 'number') {
          if (m.shrineHp < this.shrineHp) this.events.push({ type: 'shrineHit' });
          this.shrineHp = m.shrineHp;
        }
        break;
      }
      case 'end':
        if (this.state !== 'won' && this.state !== 'lost') {
          this.state = m.result;
          this.events.push({ type: 'end', result: m.result, why: m.why });
        }
        break;
    }
  }

  touch(pid, name) {
    const p = this.players.get(pid);
    if (p) { p.seen = this.clock(); if (name) p.name = name; }
    else {
      this.players.set(pid, { pid, name: name || 'Player', score: 0, hp: CFG.hp, down: false, kills: 0, steps: 0, stepsOk: false, seen: this.clock() });
      this.events.push({ type: 'player', pid });
    }
  }

  beginCountdown(seed, at, mode) {
    if (this.state !== 'lobby') return;
    this.seed = seed;
    this.startAt = at;
    if (mode) this.mode = mode;
    this.state = 'countdown';
    this.events.push({ type: 'countdown', at });
  }

  beginWave(n, start) {
    this.n = n;
    this.waveStart = start;
    this.enemies = makeWave(n, this.seed, start, this.mode);
    this.state = 'play';
    this.steps = 0;
    this.dirty = true;
    if (this.host && this.mode === 'shrine') this.shrineHp = CFG.shrineHp;
    else if (this.mode === 'shrine') this.shrineHp = CFG.shrineHp;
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

  // Count one step (from the phone's motion), for portal mode.
  addStep() {
    this.stepsOk = true;
    if (this.state !== 'play' || this.now() < this.waveStart || this.me.down) return;
    this.steps++;
    this.dirty = true;
  }

  // Wave goal progress, 0..1, and a short label for the screen.
  goal() {
    const t = this.now();
    if (this.state !== 'play') return { p: 0, label: '' };
    if (t < this.waveStart) return { p: 0, label: `Starts in ${Math.ceil((this.waveStart - t) / 1000)}` };
    if (this.mode === 'shrine') {
      const left = this.waveStart + CFG.waveMs(this.n) - t;
      return { p: 1 - left / CFG.waveMs(this.n), label: `Hold ${fmt(left)}`, left };
    }
    const team = this.team();
    const counting = team.some((p) => (p.pid === this.pid ? this.stepsOk : p.stepsOk));
    if (counting) {
      const total = team.reduce((a, p) => a + (p.pid === this.pid ? this.steps : p.steps || 0), 0);
      const need = CFG.stepsNeeded(this.n);
      return { p: total / need, label: `Steps ${Math.min(total, need)}/${need}`, counting };
    }
    const left = this.waveStart + CFG.portalFallbackMs(this.n) - t;
    return { p: 1 - left / CFG.portalFallbackMs(this.n), label: `Portal in ${fmt(left)}`, counting };
  }

  update() {
    const t = this.now();
    this.reloading();
    this.players.set(this.pid, { ...this.players.get(this.pid), ...this.me, steps: this.steps, stepsOk: this.stepsOk, seen: this.clock() });

    if (this.state === 'countdown' && t >= this.startAt && this.host) this.send({ type: 'wave', n: 1, start: this.startAt });

    if (this.state === 'play') {
      for (const e of this.enemies) {
        if (!alive(e, t)) continue;
        const k = strikes(e, t, this.S);
        if (k <= e.hits) continue;
        const fresh = k - e.hits;
        if (!e.hits) this.events.push({ type: 'arrived', id: e.id, target: e.target });
        e.hits = k;
        const dmg = CFG.types[e.type].dmg * fresh;
        if (e.target === 'shrine') {
          this.events.push({ type: 'shrineHit', id: e.id });
          if (this.host) { this.shrineHp = Math.max(0, this.shrineHp - dmg); this.dirty = true; }
        } else if (!this.me.down) {
          this.me.hp = Math.max(0, this.me.hp - dmg);
          this.events.push({ type: 'hurt', dmg, id: e.id });
          if (this.me.hp === 0) {
            this.me.down = true;
            this.events.push({ type: 'down' });
            this.dirty = true;
          }
        }
      }

      if (this.host && t >= this.waveStart) {
        const team = this.team();
        if (this.mode === 'shrine' && this.shrineHp <= 0) this.end('lost', 'shrine');
        else if (team.length && team.every((p) => p.down)) this.end('lost', 'down');
        else if (this.goal().p >= 1) this.clearWave(t);
      }
    }

    if (!this.host && !this.synced && this.clock() - (this.lastHello || 0) > 2000) {
      this.lastHello = this.clock();
      this.send({ type: 'hello' });
    }
    const gap = this.clock() - this.lastSent;
    if (gap > 1000 || (this.dirty && gap > 250)) this.sendState();
    const ev = this.events;
    this.events = [];
    return ev;
  }

  clearWave(t) {
    if (this.n >= CFG.waves) { this.cleared = this.n; this.events.push({ type: 'cleared', n: this.n, mode: this.mode }); this.end('won'); return; }
    this.send({ type: 'wave', n: this.n + 1, start: t + CFG.breakMs, cleared: this.n });
  }

  end(result, why = '') {
    if (this.endSent) return;
    this.endSent = true;
    this.send({ type: 'end', result, why });
  }

  sendState() {
    this.lastSent = this.clock();
    this.dirty = false;
    if (this.solo) return;
    const m = { type: 'state', score: this.me.score, hp: this.me.hp, down: this.me.down, kills: this.me.kills, steps: this.steps, stepsOk: this.stepsOk };
    if (this.host) m.shrineHp = this.shrineHp;
    this.send(m);
  }

  // You can shoot any time the game is on and you're not down, target or no target.
  canShoot() {
    return (this.state === 'countdown' || this.state === 'play') && !this.me.down;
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

  // dir: unit aim vector. Every allowed press fires a shot; it hits only if a zombie is in the way.
  fire(dir, assist) {
    const c = this.clock();
    if (!this.canShoot() || this.reloading() || c - this.lastShot < CFG.fireMs) return { shot: false };
    if (this.ammo <= 0) { this.reload(); return { shot: false, empty: true }; }
    this.lastShot = c;
    this.ammo--;
    const hit = this.state === 'play' ? pickTarget(this.enemies, this.now(), dir, assist, this.S) : null;
    if (hit) this.send({ type: 'dmg', id: hit.e.id, amt: 1 });
    if (this.ammo === 0) this.reload();
    return { shot: true, hit: hit ? hit.e : null, point: hit ? hit.p : null };
  }

  grenade(dir) {
    if (!this.canShoot() || this.grenades <= 0) return null;
    this.grenades--;
    const { center, hits } = blastTargets(this.enemies, this.now(), dir, this.S);
    if (this.state === 'play') for (const e of hits) this.send({ type: 'dmg', id: e.id, amt: CFG.grenadeDmg });
    return { center, count: hits.length };
  }

  aliveEnemies() {
    const t = this.now();
    return this.enemies.filter((e) => alive(e, t));
  }

  pos(e) { return enemyPos(e, this.now(), this.S); }
  reachTime(e) { return reachTime(e, this.S); }
}

function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
