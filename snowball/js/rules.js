// Barkada Snowball Fight - match rules (no browser parts, so they can be tested in Node).
// Two teams, Red and Blue, up to 5 a side (or you and 2 bot friends against 3 bots) in a snowy arena.
// Snowballs don't hurt your own team. Throw snowballs; a hit takes health
// (more on the head). At 0 health you're splatted, and you come back at a fort a few seconds later.
// When time runs out, the team with the most splats wins.
// Fairness: each phone judges hits on its own player (and on its bots in practice), then tells everyone.

import { flyBall, TEAM_SPAWNS, SPAWNS, move, BODY, BALL, randomOpenSpot, openSpotNear, setMap, setExtras, mapById, insideObstacle, ARENA, clearLine, turnThrow } from './world.js?v=12';

export const SNOW = {
  hp: 100,
  body: 34, // 3 hits splat you (2 in Capture the Flag, see HITS)
  head: 51, // a head hit counts one and a half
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
  flagReach: 1.4, flagCaps: 3, flagReturnMs: 20000, // capture the flag: first to 3, a dropped flag goes home by itself after 20 s
  snowmanHp: 500, snowmanHit: 10, waves: 10, waveBreakMs: 6000, // snowman defense
  bossEvery: 5, bossHp: 300, bossBig: 1.55, snowmanHeal: 50, // a giant yeti leads waves 5 and 10; the snowman gets some snow back after each wave
  superMax: 100, superPerSec: 0.6, superHit: 0.22, superSplat: 10, superHurt: 0.12, // the SUPER fills by hitting, getting hit, and slowly by itself (so everyone gets one)
  freezeMs: 2500, freezeSlow: 0.5, // hit by a Deep Freeze snowball: half speed for 2.5 s
  frenzyMs: 30000, // Team Splat: splats count double in the last 30 s
  multiMs: 5000, // splats this close together make a double, triple...
  hostGoneMs: 9000, // the player running the game went quiet: someone else takes over
};
// Ways to play. The host picks one in the waiting room (and the target for Free for All).
// Damage by mode: a body hit, a head hit. 100 health, so 3 body hits splat (2 in Capture the Flag).
export const HITS = { ctf: { body: 50, head: 75 } };
export const MODES = {
  team: { name: 'Team Splat', short: 'Team', text: 'Two teams. Most splats in 3 minutes wins.' },
  ffa: { name: 'Free for All', short: 'Free for All', text: 'Everyone for themselves. First to the target wins.' },
  ctf: { name: 'Capture the Flag', short: 'Flag', text: 'Grab their flag and bring it to yours. First to 3.' },
  defense: { name: 'Snowman Defense', short: 'Defense', text: 'Bots attack your snowman in waves. Keep it standing.' },
};
export const MODE_IDS = Object.keys(MODES);
export const FFA_TARGETS = [5, 10, 15, 20];
const FFA_COLORS = [0xe8424f, 0x2f7de1, 0x2fb36b, 0xffb11f, 0x9b5cff, 0x17b8c4, 0xff6fb0, 0x8a5a2b, 0x5d6b7a, 0xf26b1d];
// Power-ups that appear around the field. Walk over one to take it.
export const POWERUPS = {
  ammo: { name: 'Snow Sack', text: 'Carry 10 snowballs', ms: 15000, color: 0x5fd3ff, icon: '❄', weight: 3 },
  power: { name: 'Ice Blast', text: 'Double damage', ms: 15000, color: 0xff6a2a, icon: '💥', weight: 3 },
  speed: { name: 'Speed Boots', text: 'Run faster', ms: 15000, color: 0xffd23f, icon: '⚡', weight: 2 },
  shield: { name: 'Snow Shield', text: 'Blocks one hit', ms: 15000, color: 0x9b7bff, icon: '🛡', weight: 2 },
  heal: { name: 'Hot Cocoa', text: 'Full health', ms: 0, color: 0x3ee07f, icon: '♥', weight: 2 },
  triple: { name: 'Triple Throw', text: '3 snowballs at once', ms: 12000, color: 0xff5fa2, icon: '×3', weight: 2 },
  giant: { name: 'Giant Snowballs', text: 'Big and hard to miss', ms: 12000, color: 0xf4f8ff, icon: '⛄', weight: 2 },
  freeze: { name: 'Deep Freeze', text: 'Hits slow them down', ms: 12000, color: 0x35c8ff, icon: '🧊', weight: 2 },
  star: { name: 'Super Star', text: 'Your SUPER is ready', ms: 0, color: 0xffb400, icon: '★', weight: 1 },
};
export const PU_KINDS = Object.keys(POWERUPS);
// Throwing gear from the store. Each has a trade-off, so nobody buys a straight win.
// speed: [quick tap, full charge] in m/s; cd: ms between throws; dmg: damage multiplier; charge: false = always the same shot.
export const GEAR = {
  // Snowballs fly straight where you aim. Holding longer throws faster and farther (range in metres before it drops).
  hands: { speed: [17, 28], range: [12, 30], cd: 380, dmg: 1 },
  sling: { speed: [21, 34], range: [18, 42], cd: 560, dmg: 1 }, // faster and farther, slower to reload
  blaster: { speed: [30, 30], range: [26, 26], cd: 230, dmg: 0.75, charge: false }, // quick shots that hit a bit softer
  shovel: { speed: [17, 21], range: [6.5, 9], cd: 900, dmg: 0.45, pellets: 4, spread: 0.075 }, // a scoop of 4 small snowballs: strong up close, weak far away, slow
  cannon: { speed: [15, 25], range: [7, 17], cd: 1200, dmg: 1.2, r: 0.17, splash: { r: 2.5, dmg: 0.95 } }, // bursts where it lands, so it also gets people behind walls; slowest of all
};
// The SUPER: fills up as you play, then one big move. Each player brings the one they picked in the Store.
export const SUPERS = {
  mega: { name: 'Mega Snowball', text: 'A huge snowball that bursts over a wide area', icon: '☄' },
  ring: { name: 'Blizzard Ring', text: '14 snowballs in every direction at once', icon: '❋' },
  angel: { name: 'Snow Angel', text: 'Full health and a shield for you and teammates close by', icon: '♥' },
};
const MEGA = { r: 0.7, dm: 3, splash: { r: 4.2, dmg: 2.4 } };
// What a thrown snowball is like, worked out from its throw message (i: which ball of the throw).
function ballSpec(m, ld, i) {
  if (m.su === 'mega') return { r: MEGA.r, dm: MEGA.dm, splash: MEGA.splash, noHead: true };
  if (m.su === 'ring') return { r: 0.17, dm: 1, splash: null, noHead: true };
  const g = GEAR[ld.gear] || GEAR.hands, side = i >= (g.pellets || 1); // the extra balls of a Triple Throw hit a bit softer
  return { r: (g.r || BALL.r) * (m.gi ? 2.4 : 1), dm: g.dmg * (side ? 0.7 : 1), splash: g.splash || null, noHead: !!g.pellets };
}
// A player's look and gear, as sent to the other phones: gear, snowball, splat effect, trail, hat, outfit, scarf, cape.
export const LOADOUT_KEYS = ['gear', 'ball', 'splat', 'trail', 'hat', 'outfit', 'scarf', 'cape', 'super'];
export const LOADOUT_DEFAULT = { gear: 'hands', ball: 'classic', splat: 'classic', trail: 'none', hat: 'none', outfit: 'default', scarf: 'team', cape: 'default', super: 'mega' };
export const packLoadout = (ld) => LOADOUT_KEYS.map((k) => (ld && ld[k]) || LOADOUT_DEFAULT[k]).join('.');
export function unpackLoadout(s) {
  const parts = typeof s === 'string' ? s.split('.') : [];
  const ld = {};
  LOADOUT_KEYS.forEach((k, i) => { const v = parts[i]; ld[k] = v && /^[a-z]{1,12}$/.test(v) ? v : LOADOUT_DEFAULT[k]; });
  if (!GEAR[ld.gear]) ld.gear = 'hands';
  if (!SUPERS[ld.super]) ld.super = 'mega';
  return ld;
}
const bodyMid = (p) => (p.y || 0) + (p.slide ? 0.3 : p.crouch ? 0.5 : 0.8) * (p.big || 1); // the middle of someone's body
export const TEAMS = [{ name: 'Red', color: 0xe8424f }, { name: 'Blue', color: 0x2f7de1 }];
export const COLORS = TEAMS.map((t) => t.color);

let uidCounter = 0;
const uid = (pid) => `${pid}.${++uidCounter}.${Math.floor(Math.random() * 1e6)}`;

export class Match {
  constructor({ pid, name, host, transport, clock = () => Date.now(), practice = false, bots = 0, char = 'knight', botChars = [], botTeams = [], loadout = LOADOUT_DEFAULT, botLoadouts = [], map = 'park', mode = 'team', target = 10 }) {
    this.char = char;
    this.ld = packLoadout(loadout);
    this.map = mapById(map).id;
    this.mode = MODES[mode] ? mode : 'team';
    this.target = FFA_TARGETS.includes(target) ? target : 10;
    this.flags = []; this.caps = [0, 0]; this.snowman = null; this.wave = 0; this.waveAt = 0; this.flagAsk = {};
    this.pid = pid;
    this.name = name;
    this.host = host || practice;
    this.hostPid = this.host ? pid : null; // who runs the game (power-ups, flags, waves, the end)
    this.term = 0; // goes up each time someone takes over as host
    this.lastClaim = 0;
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
      const b = this.addPlayer(bp, ['Test Bot Ana', 'Test Bot Ben', 'Test Bot Cai', 'Test Bot Dee', 'Test Bot Eli', 'Test Bot Fay', 'Test Bot Gus', 'Test Bot Hal', 'Test Bot Ivy', 'Test Bot Jo'][i] || `Test Bot ${i + 1}`, true, true);
      if (botChars[i]) b.char = botChars[i];
      if (botLoadouts[i]) b.ld = unpackLoadout(packLoadout(botLoadouts[i]));
      if (botTeams[i] !== undefined) this.setTeam(b, botTeams[i]);
      this.judge.add(bp);
    }
    this.net.onMessage((m) => this.handle(m));
    if (!this.host) { this.lastHello = clock(); this.send({ type: 'hello', ch: this.char, tm: this.me.team, ld: this.ld }); }
  }

  get me() { return this.players.get(this.pid); }
  // The host adds bots in the waiting room (the attackers in Snowman Defense with friends). Returns their ids.
  addBots(n, team) {
    const names = ['Test Bot Ana', 'Test Bot Ben', 'Test Bot Cai', 'Test Bot Dee', 'Test Bot Eli', 'Test Bot Fay', 'Test Bot Gus', 'Test Bot Hal', 'Test Bot Ivy', 'Test Bot Jo'];
    const ids = [];
    for (let i = 0; i < n; i++) {
      const id = `hb${i + 1}`;
      const b = this.players.get(id) || this.addPlayer(id, names[i] || `Test Bot ${i + 1}`, true, true);
      this.setTeam(b, team); this.judge.add(id); ids.push(id);
    }
    return ids;
  }
  // Leaving on purpose: tell the others, so nobody waits for me.
  leave() { if (!this.practice && !this.left) { this.left = true; this.send({ type: 'bye' }); } }
  // The game is over: the host brings everyone back to the waiting room for another one (same code).
  rematch() {
    if (!this.host || this.practice || this.state !== 'over') return false;
    this.send({ type: 'again' });
    return true;
  }
  toLobby() {
    for (const [id, p] of this.players) if (p.bot) { this.players.delete(id); this.judge.delete(id); }
    this.state = 'lobby'; this.result = null; this.endSent = false; this.frenzyOn = false;
    this.balls.clear(); this.pus.clear(); this.taken.clear(); this.flags = []; this.snowman = null; this.wave = 0; this.waveCleared = false;
    setExtras([]);
    for (const p of this.players.values()) { p.hp = SNOW.hp; p.alive = true; p.gone = false; p.boost = {}; p.respawnAt = 0; this.setTeam(p, p.team); }
    this.events.push({ type: 'lobby' });
  }
  // If the player running the game leaves or goes quiet, the first of the others (by id) takes over, so the game goes on.
  checkHost() {
    if (this.practice || !this.synced || this.state === 'full') return;
    const t = this.clock();
    if (this.host) { if (t - this.lastClaim > 3000) { this.lastClaim = t; this.send({ type: 'claim', term: this.term }); } return; }
    if (!this.hostPid) return;
    const h = this.players.get(this.hostPid);
    if (h && t - h.seen < SNOW.hostGoneMs) return;
    const first = this.team().filter((p) => !p.bot && p.pid !== this.hostPid).map((p) => p.pid).sort()[0];
    if (first === this.pid) { this.lastClaim = t; this.send({ type: 'claim', term: this.term + 1 }); }
  }
  removeBots() { for (const [id, p] of this.players) if (p.bot && p.local) { this.players.delete(id); this.judge.delete(id); } }
  now() { return this.clock() + this.offset; }

  addPlayer(pid, name, local = false, bot = false) {
    if (this.players.has(pid)) return this.players.get(pid);
    const i = this.players.size;
    // join the smaller team
    const counts = [0, 0];
    for (const q of this.players.values()) counts[q.team]++;
    const team = counts[1] < counts[0] ? 1 : 0;
    const sp = TEAM_SPAWNS[team][counts[team] % 5];
    const p = { pid, name: String(name || 'Player').slice(0, 16), team, color: TEAMS[team].color, slot: counts[team], bot, local, hp: SNOW.hp, kos: 0, outs: 0, alive: true, respawnAt: 0, safeUntil: 0,
      x: sp.x, z: sp.z, y: 0, vy: 0, yaw: sp.yaw, pitch: 0, crouch: false, slide: false, seen: this.clock(), ammo: SNOW.maxBalls, char: 'knight', ld: { ...LOADOUT_DEFAULT }, pts: 0, streak: 0, bestStreak: 0, multi: 0, lastKoAt: -1e12, super: 0, slowUntil: 0, big: 1 };
    this.players.set(pid, p);
    if (pid !== this.pid) this.events.push({ type: 'player', pid });
    return p;
  }

  team() {
    const t = this.clock();
    return [...this.players.values()].filter((p) => p.local || t - p.seen < 8000);
  }
  canStart() { return this.host && this.state === 'lobby' && (this.practice || this.team().length >= 2 || (this.mode === 'defense' && this.team().length >= 1)); }
  teamOf(pid) { return this.players.get(pid)?.team ?? 0; }
  members(t) { return this.team().filter((p) => p.team === t); }
  setTeam(p, t) { p.team = t; p.color = TEAMS[t].color; }
  // Can a and b hit each other? Teams protect each other, except in Free for All.
  foes(a, b) {
    if (!a || !b || a.pid === b.pid) return false;
    return this.mode === 'ffa' ? true : a.team !== b.team;
  }
  // The host picks the way to play in the waiting room.
  chooseMode(mode, target = this.target) {
    if (!this.host || this.state !== 'lobby' || !MODES[mode]) return false;
    this.mode = mode; this.target = FFA_TARGETS.includes(target) ? target : this.target;
    if (!this.practice) this.send({ type: 'mode', mode: this.mode, target: this.target });
    this.events.push({ type: 'mode', mode: this.mode });
    return true;
  }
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
    if (this.mode === 'defense') for (const p of team) teams[p.pid] = p.bot && p.team === 1 ? 1 : 0; // everyone together against the bots
    else if (team.length >= 2 && (team.every((p) => teams[p.pid] === 0) || team.every((p) => teams[p.pid] === 1))) team.forEach((p, i) => (teams[p.pid] = i % 2));
    const slots = {}, n = [0, 0];
    for (const p of team) slots[p.pid] = n[teams[p.pid]]++;
    this.send({ type: 'start', at: this.now() + SNOW.countdownMs, slots, teams, names: Object.fromEntries(team.map((p) => [p.pid, p.name])), chars: Object.fromEntries(team.map((p) => [p.pid, p.char])), lds: Object.fromEntries(team.map((p) => [p.pid, packLoadout(p.ld)])), map: this.map, mode: this.mode, target: this.target });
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
        this.send({ type: 'room', to: m.from, hostTime: this.now(), term: this.term, state: this.state, startAt: this.startAt, map: this.map, mode: this.mode, target: this.target, players: this.team().map((p) => [p.pid, p.name, p.char, p.team, packLoadout(p.ld)]) });
        break;
      case 'full':
        if (m.to === this.pid && !this.synced) { this.state = 'full'; this.events.push({ type: 'full' }); }
        break;
      case 'room':
        if (this.host || m.to !== this.pid || this.synced) break;
        this.offset = m.hostTime - this.clock();
        this.synced = true; this.hostPid = m.from; this.term = m.term || 0;
        if (m.map) { this.map = mapById(m.map).id; this.events.push({ type: 'map', map: this.map }); }
        if (MODES[m.mode]) { this.mode = m.mode; this.target = FFA_TARGETS.includes(m.target) ? m.target : this.target; }
        for (const [pid, name, ch, tm, ld] of m.players || []) { const p = this.touch(pid, name, ch, undefined, ld); if (pid !== this.pid && (tm === 0 || tm === 1)) this.setTeam(p, tm); }
        // I join the smaller team
        { const c = [0, 0]; for (const q of this.team()) if (q.pid !== this.pid) c[q.team]++; this.setTeam(this.me, c[1] < c[0] ? 1 : 0); this.send({ type: 'team', tm: this.me.team }); }
        this.events.push({ type: 'joined' });
        if (m.state === 'countdown' || m.state === 'play') this.begin(m.at || m.startAt);
        break;
      case 'map':
        if (!this.host && this.state === 'lobby' && m.map) { this.map = mapById(m.map).id; this.events.push({ type: 'map', map: this.map }); }
        break;
      case 'mode':
        if (!this.host && this.state === 'lobby' && MODES[m.mode]) { this.mode = m.mode; this.target = FFA_TARGETS.includes(m.target) ? m.target : this.target; this.events.push({ type: 'mode', mode: this.mode }); }
        break;
      case 'start':
        if (m.slots && !(this.pid in m.slots)) break;
        if (this.state === 'over') this.toLobby(); // missed the message that brought everyone back to the room
        if (m.map) this.map = mapById(m.map).id;
        if (MODES[m.mode]) { this.mode = m.mode; this.target = FFA_TARGETS.includes(m.target) ? m.target : this.target; }
        for (const [pid, ld] of Object.entries(m.lds || {})) { const q = this.players.get(pid); if (q && pid !== this.pid) q.ld = unpackLoadout(ld); }
        for (const [pid, slot] of Object.entries(m.slots || {})) {
          const p = pid === this.pid ? this.me : this.touch(pid, m.names?.[pid], m.chars?.[pid]);
          if (p) { p.slot = slot; this.setTeam(p, m.teams?.[pid] ?? p.team); this.toSpawn(p, slot); }
        }
        this.begin(m.at);
        break;
      case 'claim': { // who runs the game (sent now and then, and when someone takes over)
        const newer = m.term > this.term || (m.term === this.term && m.from < (this.hostPid || '~'));
        if (m.from === this.hostPid && m.term >= this.term) { this.term = m.term; break; }
        if (!newer) break;
        const was = this.hostPid, me = m.from === this.pid;
        this.hostPid = m.from; this.term = m.term; this.host = me;
        // the bots of Snowman Defense move to the new host's phone
        for (const p of this.players.values()) if (p.bot) { p.local = me; if (me) this.judge.add(p.pid); else this.judge.delete(p.pid); }
        if (me) { this.nextPu = Math.max(this.nextPu, this.now() + 3000); this.endSent = false; this.firstBlood = this.firstBlood || [...this.players.values()].some((p) => p.kos > 0); }
        if (was) this.events.push({ type: 'host', me, pid: m.from });
        break;
      }
      case 'bye': { // someone left on purpose
        const p = this.players.get(m.from);
        if (!p || own) break;
        this.events.push({ type: 'left', pid: p.pid, name: p.name });
        p.seen = -1e12;
        if (this.state === 'lobby' || this.state === 'over') this.players.delete(p.pid);
        break;
      }
      case 'again':
        if (this.state === 'over' && (own || m.from === this.hostPid)) this.toLobby();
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
      case 'throw': {
        const lo = unpackLoadout(m.ld);
        // one throw can be several snowballs (the shovel, a Triple Throw, the Blizzard Ring)
        [m.v, ...(m.ex || []).slice(0, 20)].forEach((v, i) => {
          const id = i ? `${m.id}~${i}` : m.id;
          if (!this.balls.has(id)) this.balls.set(id, { id, owner: m.from, o: m.o, v, t0: m.t0, done: false, pw: m.pw ? 1 : 0, fz: m.fz ? 1 : 0, su: m.su || '', lo, ...ballSpec(m, lo, i) });
        });
        if (m.from !== this.pid) this.events.push({ type: 'thrown', pid: m.from, id: m.id });
        if (m.su) this.events.push({ type: 'super', pid: m.from, kind: m.su, me: m.from === this.pid });
        break;
      }
      case 'angel': { // the Snow Angel super: full health and a shield for them and teammates close by
        const by = this.players.get(m.from);
        for (const p of this.players.values()) {
          if (!by || !p.alive || p.gone || (p !== by && (this.foes(p, by) || Math.hypot(p.x - m.at.x, p.z - m.at.z) > 7))) continue;
          p.hp = Math.max(p.hp, SNOW.hp); p.boost = p.boost || {}; p.boost.shield = this.now() + 10000; p.shieldLeft = this.hit().body; p.slowUntil = 0;
          if (p.pid === this.pid) this.events.push({ type: 'healed', by: m.from });
        }
        this.events.push({ type: 'super', pid: m.from, kind: 'angel', at: m.at, me: m.from === this.pid });
        break;
      }
      case 'hit': { // a hit decided by the victim's phone
        const ball = this.balls.get(m.ball);
        if (ball) ball.done = true;
        const victim = this.players.get(m.victim), by = this.players.get(m.by);
        const tk = this.now();
        let ended = 0;
        if (victim) {
          victim.hp = m.hp;
          if (m.fz && !m.ko) victim.slowUntil = tk + SNOW.freezeMs;
          if (this.judge.has(victim.pid)) this.addSuper(victim, m.dmg * SNOW.superHurt);
          if (m.ko) { ended = victim.streak; victim.streak = 0; victim.slowUntil = 0; }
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
        if (by && m.ko) {
          by.kos++;
          by.pts += m.pts || 1;
          by.streak++; by.bestStreak = Math.max(by.bestStreak, by.streak);
          by.multi = tk - by.lastKoAt < SNOW.multiMs ? by.multi + 1 : 1; by.lastKoAt = tk;
          // a splat refills the thrower: full health and a full hand of snowballs
          if (this.judge.has(by.pid) && by.alive && this.state === 'play') { by.hp = Math.max(by.hp, SNOW.hp); by.ammo = Math.max(by.ammo, this.maxBalls(by)); if (by.pid === this.pid) this.ammo = by.ammo; }
        }
        if (by && this.judge.has(by.pid) && !m.su) this.addSuper(by, m.dmg * SNOW.superHit + (m.ko ? SNOW.superSplat : 0));
        if (m.ko && victim) for (const f of this.flags) if (f.carrier === victim.pid) { // the flag falls where its carrier was splatted
          const at = m.at || victim;
          Object.assign(f, { carrier: null, atHome: false, x: +at.x.toFixed(2), z: +at.z.toFixed(2), droppedAt: this.now() });
          this.events.push({ type: 'flag', act: 'drop', team: f.team, pid: victim.pid });
        }
        this.events.push({ type: 'hit', victim: m.victim, by: m.by, dmg: m.dmg, head: m.head, hp: m.hp, ko: !!m.ko, at: m.at, mine: m.by === this.pid, refill: !!m.ko && m.by === this.pid, me: m.victim === this.pid, blocked: m.blocked || 0, pw: !!m.pw, fx: typeof m.fx === 'string' ? m.fx : 'classic', ball: m.ball,
          streak: m.ko && by ? by.streak : 0, multi: m.ko && by ? by.multi : 0, ended, pts: m.pts || 1, fz: !!m.fz, sp: !!m.sp, su: !!m.su });
        if (ball && !m.sp) this.burst(ball, m.at, m.victim);
        break;
      }
      case 'splat': { // a ball hit the snow or a wall
        const ball = this.balls.get(m.ball);
        if (!ball || ball.splat) break;
        // On a slow connection the thrower's "it landed" can arrive before this phone has flown the ball far
        // enough to see whether it hit me first. Fly it up to where it landed before agreeing.
        if (!own && !ball.done && typeof m.t === 'number' && this.judgeBall(ball, ball.t0 + m.t * 1000)) break;
        ball.splat = true; ball.done = true;
        if (this.host && this.snowman && this.state === 'play' && m.at && this.teamOf(ball.owner) === 1 && Math.hypot(m.at.x - this.snowman.x, m.at.z - this.snowman.z) < this.snowman.r + 0.6) {
          this.send({ type: 'snowman', hp: Math.max(0, this.snowman.hp - SNOW.snowmanHit * (ball.su === 'mega' ? 6 : 1)), at: m.at });
        }
        this.events.push({ type: 'splat', at: m.at, what: m.what, id: m.ball });
        this.burst(ball, m.at);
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
        if (p) { p.alive = true; p.hp = m.hp || SNOW.hp; p.big = m.big || 1; if (m.ch) p.char = m.ch; p.slowUntil = 0; p.x = m.x; p.z = m.z; p.yaw = m.yaw; p.safeUntil = m.safeUntil; p.y = 0; p.vy = 0; p.slide = false; p.gone = false; if (p.local) p.ammo = SNOW.maxBalls; }
        this.events.push({ type: 'back', pid: p?.pid });
        break;
      }
      case 'flagReq': // someone asks the host to take, return or score a flag
        if (this.host) this.flagMove(m.act, m.team, m.pid);
        break;
      case 'flag': { // the host's decision about a flag
        const f = this.flags[m.team];
        if (!f || this.state !== 'play') break;
        if (m.act === 'take') Object.assign(f, { carrier: m.pid, atHome: false });
        else if (m.act === 'return' || m.act === 'cap') Object.assign(f, { carrier: null, atHome: true, x: f.home.x, z: f.home.z });
        if (m.act === 'cap') this.caps[1 - m.team] = Math.max(this.caps[1 - m.team] + 1, m.caps?.[1 - m.team] ?? 0);
        this.events.push({ type: 'flag', act: m.act, team: m.team, pid: m.pid, me: m.pid === this.pid });
        break;
      }
      case 'flags': // the host's view of the flags now and then, in case a message got lost
        if (this.host || this.state !== 'play') break;
        (m.l || []).forEach(([carrier, x, z, home], i) => { const f = this.flags[i]; if (f) Object.assign(f, { carrier: carrier || null, x, z, atHome: !!home }); });
        if (m.caps) this.caps = m.caps;
        break;
      case 'snowman':
        if (this.snowman && typeof m.hp === 'number') { this.snowman.hp = m.hp; this.events.push({ type: 'snowman', hp: m.hp, at: m.at, heal: !!m.heal }); }
        break;
      case 'wave':
        this.wave = m.n; this.waveAt = m.at || 0; this.waveCleared = !!m.cleared; this.events.push({ type: 'wave', n: m.n, at: m.at, cleared: !!m.cleared, boss: !m.cleared && m.n % SNOW.bossEvery === 0 });
        break;
      case 'bp': // where the host's bots are (in a game with friends)
        if (this.host || this.state === 'lobby') break;
        for (const [pid, name, tm, x, z, y, yaw, a, hp, gone, ch, ld] of m.l || []) {
          const p = this.touch(pid, name, ch, undefined, ld);
          p.bot = true; if (tm === 0 || tm === 1) this.setTeam(p, tm);
          Object.assign(p, { x, z, y: y || 0, yaw, alive: !!a, hp, gone: !!gone });
        }
        break;
      case 'end':
        if (this.hostPid && m.from !== this.hostPid) break; // only the one running the game ends it
        if (this.state === 'play' || this.state === 'countdown') {
          this.state = 'over';
          for (const [pid, kos, outs] of m.scores || []) { const p = this.players.get(pid); if (p) { p.kos = kos; p.outs = outs; } }
          this.result = { winner: m.winner, winTeam: m.winTeam ?? null, draw: !!m.draw, teamScores: m.teamScores || this.teamScores(), scores: m.scores, mode: this.mode, wave: m.wave || this.wave };
          this.events.push({ type: 'end', ...this.result });
        }
        break;
    }
  }

  touch(pid, name, ch, tm, ld) {
    let p = this.players.get(pid);
    if (!p) p = this.addPlayer(pid, name);
    p.seen = this.clock();
    if (name) p.name = String(name).slice(0, 16);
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
    setExtras([]);
    setMap(this.map);
    this.startAt = at;
    this.state = 'countdown';
    for (const p of this.players.values()) { p.hp = SNOW.hp; p.alive = true; p.kos = 0; p.outs = 0; p.pts = 0; p.streak = 0; p.bestStreak = 0; p.multi = 0; p.lastKoAt = -1e12; p.super = p.bot ? this.rand() * 40 : 0; p.slowUntil = 0; p.big = 1; p.baseChar = p.char; p.boost = {}; p.shieldLeft = 0; if (p.local) p.ammo = SNOW.maxBalls; }
    this.pus.clear(); this.taken.clear(); this.firstBlood = false; this.frenzyOn = false; this.endSent = false; this.lastSuper = 0;
    if (this.mode === 'ffa') [...this.players.values()].sort((a, b) => (a.pid < b.pid ? -1 : 1)).forEach((p, i) => { p.color = FFA_COLORS[i % FFA_COLORS.length]; });
    this.caps = [0, 0]; this.flags = []; this.snowman = null; this.wave = 0; this.waveCleared = false;
    // capture the flag: a flag at each team's fort
    if (this.mode === 'ctf') this.flags = [0, 1].map((t) => { const h = openSpotNear(0, t === 0 ? -15.2 : 15.2) || { x: 0, z: t === 0 ? -15 : 15 }; return { team: t, home: h, x: h.x, z: h.z, carrier: null, atHome: true, droppedAt: 0 }; });
    // snowman defense: a big snowman on the red side; the bots start out of sight and come in waves
    if (this.mode === 'defense') {
      // an open spot on the red half where the snowman can be seen from around it (so it can be attacked and defended)
      let spot = { x: 0, z: -10 }, bestScore = -1;
      for (let gx = -8; gx <= 8; gx += 1) for (let gz = -14; gz <= -6; gz += 1) {
        if (insideObstacle(gx, 1, gz, 2)) continue;
        let score = 0;
        for (let a = 0; a < 12; a++) { const ox = gx + Math.cos(a / 12 * Math.PI * 2) * 8, oz = gz + Math.sin(a / 12 * Math.PI * 2) * 8; if (clearLine({ x: ox, y: 1.5, z: oz }, { x: gx, y: 1.3, z: gz })) score++; }
        score -= Math.hypot(gx, gz + 10) * 0.15; // prefer near the middle of the red half
        if (score > bestScore) { bestScore = score; spot = { x: gx, z: gz }; }
      }
      this.snowman = { x: +spot.x.toFixed(2), z: +spot.z.toFixed(2), r: 1.1, hp: SNOW.snowmanHp };
      setExtras([{ kind: 'round', x: this.snowman.x, z: this.snowman.z, r: 1.1, h: 2.9, look: 'guard' }]);
      for (const p of this.players.values()) if (p.team === 1 && p.bot) { p.alive = false; p.gone = true; p.respawnAt = 0; }
      this.waveAt = at + 1500;
    }
    this.nextPu = at + SNOW.puFirst;
    this.ammo = SNOW.maxBalls;
    this.events.push({ type: 'countdown', at });
  }

  // ---------- power-ups ----------
  gearOf(p) { return GEAR[p?.ld?.gear] || GEAR.hands; }
  hit() { return HITS[this.mode] || { body: SNOW.body, head: SNOW.head }; } // damage in this mode
  boosted(p, kind) { return !!p && (p.boost?.[kind] || 0) > this.now(); }
  boostLeft(p, kind) { return p ? Math.max(0, (p.boost?.[kind] || 0) - this.now()) : 0; }
  maxBalls(p) { return this.boosted(p, 'ammo') ? SNOW.bigBag : SNOW.maxBalls; }
  slowed(p) { return !!p && (p.slowUntil || 0) > this.now(); }
  speedMul(pid) { const p = this.players.get(pid); return (this.boosted(p, 'speed') ? SNOW.speedBoost : 1) * (this.slowed(p) ? SNOW.freezeSlow : 1); }
  // Team Splat: splats count double in the last 30 seconds, so a losing team can still turn it around.
  frenzy() { return this.mode === 'team' && this.state === 'play' && this.timeLeft() <= SNOW.frenzyMs; }
  // ---------- the SUPER ----------
  addSuper(p, n) { if (p && n > 0) p.super = Math.min(SNOW.superMax, (p.super || 0) + n); }
  superReady(p) { return !!p && p.super >= SNOW.superMax; }
  // Use it. o, v: where from and which way (only the Mega Snowball needs aiming).
  useSuper(pid, o, v) {
    const p = this.players.get(pid);
    if (!p || !this.judge.has(pid) || this.state !== 'play' || !p.alive || p.gone || !this.superReady(p)) return { used: false };
    const kind = p.ld.super || 'mega';
    p.super = 0; p.lastThrow = this.now();
    if (kind === 'angel') { this.sendAs(pid, { type: 'angel', at: { x: +p.x.toFixed(2), z: +p.z.toFixed(2) } }); return { used: true, kind }; }
    const msg = { type: 'throw', id: uid(pid), o, v, t0: this.now(), su: kind, ld: packLoadout(p.ld) };
    if (kind === 'ring') {
      const s = 15, dir = (a) => ({ x: +(Math.cos(a) * s).toFixed(3), y: 0, z: +(Math.sin(a) * s).toFixed(3), fl: 0.6 });
      const h = (p.y || 0) + 1.05;
      msg.o = { x: p.x, y: h, z: p.z };
      const all = Array.from({ length: 14 }, (_, i) => dir((i / 14) * Math.PI * 2 - p.yaw - Math.PI / 2));
      msg.v = all[0]; msg.ex = all.slice(1);
    }
    this.sendAs(pid, msg);
    return { used: true, kind };
  }
  // A message from one of my players: me, or a bot this phone runs (in a game with friends the others see its moves too).
  sendAs(pid, msg) {
    if (pid === this.pid) { this.send(msg); return; }
    const m = { ...msg, from: pid, name: this.players.get(pid)?.name, uid: uid(pid) };
    this.seen.add(m.uid);
    if (!this.practice) this.net.publish(m);
    this.handle(m, true);
  }
  // A snowball that bursts (the Candy Cannon, the Mega Snowball) also gets people near where it landed.
  // Like every hit, each phone decides this for its own players. Walls in between protect you.
  burst(ball, at, skip = '') {
    if (!ball.splash || ball.burst || !at) return;
    ball.burst = true;
    this.events.push({ type: 'burst', at, r: ball.splash.r, su: ball.su, by: ball.owner });
    const owner = this.players.get(ball.owner), t = this.now();
    if (!owner) return;
    for (const pid of [...this.judge]) {
      const p = this.players.get(pid);
      if (!p || pid === skip || !p.alive || p.gone || t < p.safeUntil || !this.foes(p, owner)) continue;
      const s = bodyMid(p), d = Math.hypot(p.x - at.x, s - at.y, p.z - at.z);
      if (d > ball.splash.r) continue;
      const from = { x: at.x + (p.x - at.x) * 0.12, y: Math.max(at.y, 0.35), z: at.z + (p.z - at.z) * 0.12 };
      if (d > 0.8 && !clearLine(from, { x: p.x, y: s, z: p.z })) continue;
      const dmg = Math.round(this.hit().body * ball.splash.dmg * (1 - 0.6 * (d / ball.splash.r))) * (ball.pw ? 2 : 1);
      this.landHit(ball, p, false, { x: p.x, y: s, z: p.z }, dmg);
    }
  }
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
    if (kind === 'heal') p.hp = Math.max(p.hp, SNOW.hp);
    if (kind === 'star') p.super = SNOW.superMax;
    if (kind === 'ammo' && p.local) p.ammo = SNOW.bigBag;
    if (kind === 'shield') p.shieldLeft = this.hit().body; // soaks up one body hit
    if (p.pid === this.pid) this.ammo = p.ammo;
  }

  timeLeft() { return this.mode === 'defense' ? Infinity : Math.max(0, this.startAt + SNOW.matchMs - this.now()); }
  // capture the flag: which flag (if any) a player carries
  carrying(pid) { return this.flags.find((f) => f.carrier === pid) || null; }
  // A player's phone asks for a flag move; the host checks it and tells everyone.
  askFlag(act, team, pid) {
    const k = act + team + pid, t = this.now();
    if (t - (this.flagAsk[k] || 0) < 500) return;
    this.flagAsk[k] = t;
    if (this.host) this.flagMove(act, team, pid); else this.send({ type: 'flagReq', act, team, pid });
  }
  flagMove(act, team, pid) {
    const f = this.flags[team], p = this.players.get(pid);
    if (!f || !p || !p.alive || this.state !== 'play') return;
    if (act === 'take' && !f.carrier && p.team !== team && !this.carrying(pid)) this.send({ type: 'flag', act, team, pid });
    else if (act === 'return' && !f.carrier && !f.atHome && p.team === team) this.send({ type: 'flag', act, team, pid });
    else if (act === 'cap' && f.carrier === pid && this.flags[p.team]?.atHome) this.send({ type: 'flag', act, team, pid, caps: [this.caps[0] + (team === 1 ? 1 : 0), this.caps[1] + (team === 0 ? 1 : 0)] });
  }
  // flags my players walk into
  touchFlags(p) {
    if (!p.alive || (p.y || 0) > 1.4) return;
    for (const f of this.flags) {
      if (f.carrier || Math.hypot(f.x - p.x, f.z - p.z) > SNOW.flagReach) continue;
      if (f.team !== p.team && !this.carrying(p.pid)) this.askFlag('take', f.team, p.pid);
      else if (f.team === p.team && !f.atHome) this.askFlag('return', f.team, p.pid);
    }
    const mine = this.carrying(p.pid), home = this.flags[p.team];
    if (mine && home?.atHome && Math.hypot(home.home.x - p.x, home.home.z - p.z) < SNOW.flagReach + 0.4) this.askFlag('cap', mine.team, p.pid);
  }
  // snowman defense: send in the next wave of bots (the host does this)
  waveBots() { return [...this.players.values()].filter((p) => p.bot && p.team === 1); }
  nextWave() {
    const n = this.wave + 1, pool = this.waveBots(), count = Math.min(pool.length, 1 + n);
    this.send({ type: 'wave', n });
    const t = this.now();
    pool.slice(0, count).forEach((p, i) => {
      const x = Math.max(-ARENA + 2, Math.min(ARENA - 2, (i - (count - 1) / 2) * 3.2)), z = 18;
      const sp = openSpotNear(x, z) || { x, z };
      const boss = i === 0 && n % SNOW.bossEvery === 0; // every fifth wave is led by a giant yeti
      this.send({ type: 'back', pid: p.pid, x: sp.x, z: sp.z, yaw: 0, safeUntil: t + 800, ch: boss ? 'yuki' : p.baseChar || p.char, ...(boss ? { hp: SNOW.bossHp, big: SNOW.bossBig } : {}) });
    });
  }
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
    const g = this.gearOf(p), ex = [];
    if (g.pellets) for (let i = 1; i < g.pellets; i++) { const a = (i / (g.pellets - 1)) * Math.PI * 2; ex.push(turnThrow(v, Math.cos(a) * g.spread, Math.sin(a) * g.spread * 0.6)); }
    if (this.boosted(p, 'triple')) ex.push(turnThrow(v, 0.12), turnThrow(v, -0.12));
    const msg = { type: 'throw', id, o, v, t0: t, pw, ld };
    if (ex.length) msg.ex = ex.map((e) => ({ x: +e.x.toFixed(3), y: +e.y.toFixed(3), z: +e.z.toFixed(3), ...(e.fl !== undefined ? { fl: e.fl } : {}) }));
    if (this.boosted(p, 'giant')) msg.gi = 1;
    if (this.boosted(p, 'freeze')) msg.fz = 1;
    this.sendAs(pid, msg);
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
    const owner = this.players.get(b.owner);
    const judged = [...this.judge].map((pid) => this.players.get(pid)).filter((p) => p && p.alive && t >= p.safeUntil && (owner ? this.foes(p, owner) || p.pid === b.owner : p.team !== ownerTeam));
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

  // splash: the damage when it is from a burst close by, not a direct hit
  landHit(ball, victim, head, at, splash = 0) {
    if (!victim || !victim.alive || this.state !== 'play') return;
    if (ball.noHead) head = false;
    let dmg = splash || Math.round((head ? this.hit().head : this.hit().body) * (ball.dm ?? (GEAR[ball.lo?.gear] || GEAR.hands).dmg)) * (ball.pw ? 2 : 1);
    let blocked = 0;
    if (this.boosted(victim, 'shield') && victim.shieldLeft > 0) { // the shield soaks up damage first
      blocked = Math.min(victim.shieldLeft, dmg);
      victim.shieldLeft -= blocked; dmg -= blocked;
      if (victim.shieldLeft <= 0) victim.boost.shield = 0;
    }
    victim.hp = Math.max(0, victim.hp - dmg);
    const ko = victim.hp === 0;
    const respawnAt = ko && !(this.mode === 'defense' && victim.bot && victim.team === 1) ? this.now() + SNOW.respawnMs : 0;
    this.send({ type: 'hit', ball: ball.id, victim: victim.pid, by: ball.owner, dmg, head, hp: victim.hp, ko, respawnAt, at, blocked, sh: victim.shieldLeft || 0, pw: ball.pw ? 1 : 0, fx: ball.lo?.splat || 'classic',
      ...(ko ? { pts: this.frenzy() ? 2 : 1 } : {}), ...(ball.fz ? { fz: 1 } : {}), ...(splash ? { sp: 1 } : {}), ...(ball.su ? { su: 1 } : {}) });
  }

  update() {
    const t = this.now();
    if (this.state === 'countdown' && t >= this.startAt) { this.state = 'play'; this.events.push({ type: 'fight' }); }
    if (this.state === 'play') {
      this.stepBalls();
      // the SUPER fills slowly by itself
      const sdt = Math.min(1, Math.max(0, (t - (this.lastSuper || t)) / 1000)); this.lastSuper = t;
      for (const pid of this.judge) this.addSuper(this.players.get(pid), sdt * SNOW.superPerSec);
      if (!this.frenzyOn && this.frenzy()) { this.frenzyOn = true; this.events.push({ type: 'frenzy' }); if (this.host) this.nextPu = Math.min(this.nextPu, t); }
      // my splatted players come back at the corner farthest from everyone
      for (const pid of this.judge) {
        const p = this.players.get(pid);
        if (p && !p.alive && p.respawnAt && t >= p.respawnAt) {
          const others = [...this.players.values()].filter((q) => q !== p && q.alive && this.foes(p, q));
          let best = TEAM_SPAWNS[p.team][p.slot % 5], bestD = -1;
          for (const sp of this.mode === 'ffa' ? SPAWNS : TEAM_SPAWNS[p.team]) { const d = Math.min(...others.map((q) => Math.hypot(q.x - sp.x, q.z - sp.z)), 99); if (d > bestD) { bestD = d; best = sp; } }
          p.ammo = SNOW.maxBalls; if (pid === this.pid) this.ammo = p.ammo;
          this.send({ type: 'back', pid, x: best.x, z: best.z, yaw: best.yaw, safeUntil: t + SNOW.safeMs });
          p.respawnAt = 0;
        }
      }
      // power-ups: the host puts them out; my players pick up what they walk over
      if (this.host && t >= this.nextPu) {
        this.nextPu = t + SNOW.puEvery * (this.frenzyOn ? 0.6 : 1);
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
      if (this.flags.length) for (const pid of this.judge) { const p = this.players.get(pid); if (p) this.touchFlags(p); }
      if (this.host) {
        if (this.timeLeft() <= 0) this.end();
        else if (!this.practice && this.mode !== 'defense' && this.team().length < 2) this.end(); // everyone else left
        else if (this.mode === 'ffa' && [...this.players.values()].some((p) => p.kos >= this.target)) this.end();
        else if (this.mode === 'ctf' && Math.max(...this.caps) >= SNOW.flagCaps) this.end();
        else if (this.mode === 'ctf') {
          for (const f of this.flags) if (f.carrier && !this.team().some((p) => p.pid === f.carrier)) this.send({ type: 'flag', act: 'return', team: f.team, pid: '' }); // left the game with a flag
          for (const f of this.flags) if (!f.carrier && !f.atHome && t - f.droppedAt > SNOW.flagReturnMs) this.send({ type: 'flag', act: 'return', team: f.team, pid: '' });
          if (!this.practice && t - (this.lastFlags || 0) > 3000) { this.lastFlags = t; this.send({ type: 'flags', l: this.flags.map((f) => [f.carrier || '', f.x, f.z, f.atHome ? 1 : 0]), caps: this.caps }); }
        } else if (this.mode === 'defense') {
          if (this.snowman.hp <= 0) this.end();
          else {
            const active = this.waveBots().filter((p) => !p.gone && p.alive);
            if (!active.length && this.wave >= SNOW.waves) this.end();
            else if (!active.length) {
              if (this.wave > 0 && !this.waveCleared) { this.waveCleared = true; this.waveAt = t + SNOW.waveBreakMs; this.send({ type: 'wave', n: this.wave, at: this.waveAt, cleared: 1 }); this.send({ type: 'snowman', hp: Math.min(SNOW.snowmanHp, this.snowman.hp + SNOW.snowmanHeal), heal: 1 }); this.spawnPowerUp(); }
              else if (t >= this.waveAt) { this.waveCleared = false; this.nextWave(); }
            }
          }
        }
      }
    }
    this.checkHost();
    if (!this.host && !this.synced && this.state !== 'full' && this.clock() - this.lastHello > 2000) {
      this.lastHello = this.clock();
      this.send({ type: 'hello' });
    }
    if (!this.practice && this.synced && this.clock() - this.lastSent > (this.team().length > 4 ? 110 : 80)) {
      this.lastSent = this.clock();
      const me = this.me;
      this.send({ type: 'p', ch: this.char, ld: this.ld, tm: me.team, x: +me.x.toFixed(2), z: +me.z.toFixed(2), y: +(me.y || 0).toFixed(2), yaw: +me.yaw.toFixed(3), pitch: +me.pitch.toFixed(3), c: me.crouch ? 1 : 0, s: me.slide ? 1 : 0, a: me.alive ? 1 : 0, hp: me.hp, ammo: me.ammo });
    }
    if (this.host && !this.practice && this.state !== 'lobby' && this.clock() - (this.lastBots || 0) > 120) {
      const list = [...this.players.values()].filter((p) => p.bot && p.local);
      if (list.length) { this.lastBots = this.clock(); this.send({ type: 'bp', l: list.map((p) => [p.pid, p.name, p.team, +p.x.toFixed(2), +p.z.toFixed(2), +(p.y || 0).toFixed(2), +p.yaw.toFixed(2), p.alive ? 1 : 0, p.hp, p.gone ? 1 : 0, p.char, packLoadout(p.ld)]) }); }
    }
    const ev = this.events;
    this.events = [];
    return ev;
  }

  standings() {
    return this.team().map((p) => ({ pid: p.pid, name: p.name, kos: p.kos, outs: p.outs, streak: p.streak, color: p.color, team: p.team, char: p.char })).sort((a, b) => b.kos - a.kos || a.outs - b.outs);
  }
  teamScores() {
    if (this.mode === 'ctf') return [...this.caps];
    const s = [0, 0];
    for (const p of this.players.values()) s[p.team] += p.pts; // someone who left still counts for their team
    return s;
  }

  end() {
    if (this.endSent) return;
    this.endSent = true;
    const s = this.standings(), ts = this.teamScores();
    let draw = ts[0] === ts[1], winTeam = draw ? null : ts[0] > ts[1] ? 0 : 1;
    let best = s.find((p) => p.team === winTeam);
    if (this.mode === 'ffa') { best = s[0]; draw = s.length > 1 && s[0].kos === s[1].kos; winTeam = null; }
    if (this.mode === 'defense') { draw = false; winTeam = this.snowman && this.snowman.hp > 0 ? 0 : 1; best = s.find((p) => p.team === 0); }
    this.send({ type: 'end', winTeam, winner: draw ? null : best?.pid ?? null, draw, teamScores: ts, scores: s.map((p) => [p.pid, p.kos, p.outs]), wave: this.wave });
  }
}
