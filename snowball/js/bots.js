// Barkada Snowball Fight - practice bots. They walk around, keep a throwing distance, dodge sideways,
// crouch to make snowballs when they run out, and throw with a little bit of miss so they're beatable.

import { SNOW } from './rules.js?v=12';
import { yawTo, clearLine, aimStraight, BODY, bodyShape, BALL, ballAt } from './world.js?v=12';

// How good the bots are. In practice the other team starts at level 2; win and they get better, lose and they ease off.
export const BOT_LEVELS = [
  { aimError: 0.11, thinkMs: [1700, 2700], reactMs: 950, dodge: 0.1, supers: false },
  { aimError: 0.09, thinkMs: [1350, 2250], reactMs: 760, dodge: 0.2, supers: false },
  { aimError: 0.07, thinkMs: [1100, 1900], reactMs: 600, dodge: 0.3, supers: true },
  { aimError: 0.055, thinkMs: [900, 1600], reactMs: 480, dodge: 0.42, supers: true },
  { aimError: 0.043, thinkMs: [750, 1350], reactMs: 390, dodge: 0.55, supers: true },
];
export const botLevel = (n) => BOT_LEVELS[Math.max(1, Math.min(BOT_LEVELS.length, n)) - 1];

export class Bot {
  constructor(pid, rand = Math.random, level = 3) {
    this.pid = pid;
    this.lv = botLevel(level);
    this.rand = rand;
    this.side = rand() < 0.5 ? -1 : 1;
    this.nextSide = 0;
    this.nextThrow = 0;
    this.scoopUntil = 0;
    this.seenAt = new Map(); // when I first saw each player (reaction time)
    this.last = new Map(); // last positions, to lead moving targets
    this.dodged = new Set();
  }

  // Sometimes jump or slide out of the way of a snowball coming at me.
  dodge(match, me, now) {
    for (const b of match.balls.values()) {
      if (b.done || b.owner === this.pid || !match.foes(me, match.players.get(b.owner) || { pid: b.owner, team: match.teamOf(b.owner) }) || this.dodged.has(b.id)) continue;
      const t = (now - b.t0) / 1000, p = ballAt(b.o, b.v, t);
      const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz);
      if (d > 7 || d < 1.5 || dx * b.v.x + dz * b.v.z <= 0) continue;
      this.dodged.add(b.id);
      if (this.rand() > this.lv.dodge) continue;
      if (this.rand() < 0.5) match.jump(this.pid);
      else { const s = this.rand() < 0.5 ? -1 : 1; match.slide(this.pid, -b.v.z * s, b.v.x * s); }
      return;
    }
    if (this.dodged.size > 200) this.dodged.clear();
  }

  update(match, dt, now = match.now()) {
    const me = match.players.get(this.pid);
    if (me) match.stepBody(this.pid, dt);
    if (!me || !me.alive || match.state !== 'play') { if (me) me.crouch = false; return; }
    if (!me.slide && !(me.y > 0)) this.dodge(match, me, now);
    if (me.slide) return;
    // out of snowballs: crouch and make one
    if (me.ammo <= 0 || this.scoopUntil) {
      me.crouch = true;
      if (!this.scoopUntil) this.scoopUntil = now + SNOW.scoopMs + 150;
      if (now >= this.scoopUntil) { match.scoop(this.pid); this.scoopUntil = me.ammo < 3 ? now + SNOW.scoopMs + 150 : 0; }
      if (this.scoopUntil) return;
    }
    me.crouch = false;
    // pick the nearest player, preferring ones I can see
    const eye = { x: me.x, y: BODY.eye, z: me.z };
    let target = null, best = Infinity;
    for (const p of match.players.values()) {
      if (!match.foes(me, p) || !p.alive || p.gone || now < (p.safeUntil || 0)) continue;
      const head = { x: p.x, y: bodyShape(p).headY, z: p.z };
      const seen = clearLine(eye, head) || clearLine(eye, { x: p.x, y: 1.0, z: p.z });
      const d = Math.hypot(p.x - me.x, p.z - me.z) + (seen ? 0 : 12);
      if (d < best) { best = d; target = { p, seen }; }
    }
    // somewhere the game mode wants me to be (a flag, home, the snowman)
    const goal = this.goal(match, me, target);
    if (goal) {
      const gd = Math.hypot(goal.x - me.x, goal.z - me.z);
      if (gd > (goal.stop || 0.4)) this.walkTo(match, me, goal.x, goal.z, dt, 0.85);
      if (goal.shoot) { me.yaw = yawTo(me.x, me.z, goal.shoot.x, goal.shoot.z); this.throwAt(match, me, goal.shoot, now, eye); return; }
      if (target?.seen && Math.hypot(target.p.x - me.x, target.p.z - me.z) < 16) { me.yaw = yawTo(me.x, me.z, target.p.x, target.p.z); this.throwAt(match, me, target.p, now, eye); }
      else if (gd > 0.4) me.yaw = yawTo(me.x, me.z, goal.x, goal.z);
      return;
    }
    // a power-up close by is worth a detour, unless an enemy is right on top of me
    let pu = null, puD = 9;
    for (const u of match.pus?.values?.() || []) { const d = Math.hypot(u.x - me.x, u.z - me.z); if (d < puD) { puD = d; pu = u; } }
    if (pu && (!target || Math.hypot(target.p.x - me.x, target.p.z - me.z) > 6 || puD < 3)) {
      me.yaw = yawTo(me.x, me.z, pu.x, pu.z);
      this.walkTo(match, me, pu.x, pu.z, dt, 0.85);
      return;
    }
    if (!target) return;
    const t = target.p, dist = Math.hypot(t.x - me.x, t.z - me.z);
    me.yaw = yawTo(me.x, me.z, t.x, t.z);
    // walk: close in, back off, or step sideways
    if (now > this.nextSide) { this.side = this.rand() < 0.5 ? -1 : 1; this.nextSide = now + 900 + this.rand() * 1400; }
    const fx = (t.x - me.x) / (dist || 1), fz = (t.z - me.z) / (dist || 1);
    let mx = 0, mz = 0;
    if (dist > 13 || !target.seen) { mx += fx; mz += fz; } else if (dist < 6) { mx -= fx; mz -= fz; }
    mx += -fz * this.side * 0.8; mz += fx * this.side * 0.8;
    const ml = Math.hypot(mx, mz) || 1, sp = SNOW.walk * 0.75 * match.speedMul(this.pid) * dt;
    match.walk(this.pid, (mx / ml) * sp, (mz / ml) * sp);
    if (target.seen) this.throwAt(match, me, t, now, eye);
    else this.seenAt.delete(t.pid);
  }

  walkTo(match, me, x, z, dt, k = 0.75) {
    const d = Math.hypot(x - me.x, z - me.z) || 1, sp = Math.min(d, SNOW.walk * k * match.speedMul(this.pid) * dt);
    // step around walls: if straight ahead is blocked, try a little to one side
    const bx = me.x, bz = me.z;
    match.walk(this.pid, ((x - me.x) / d) * sp, ((z - me.z) / d) * sp);
    if (Math.hypot(me.x - bx, me.z - bz) < sp * 0.3) { const s = this.side; match.walk(this.pid, (-(z - bz) / d) * sp * s, ((x - bx) / d) * sp * s); if (this.rand() < 0.02) this.side = -this.side; }
  }

  // Where the game mode sends me: capture the flag and snowman defense. null means just fight.
  goal(match, me, target) {
    if (match.mode === 'ctf' && match.flags.length) {
      const mine = match.flags[me.team], theirs = match.flags[1 - me.team];
      if (theirs.carrier === this.pid) return { x: mine.home.x, z: mine.home.z, stop: 0.2 }; // bring it home
      if (!mine.carrier && !mine.atHome && Math.hypot(mine.x - me.x, mine.z - me.z) < 18) return { x: mine.x, z: mine.z, stop: 0.2 }; // send ours home
      if (mine.carrier) { const c = match.players.get(mine.carrier); if (c && c.alive) return { x: c.x, z: c.z, stop: 5 }; } // chase the one with our flag
      const attacker = (this.pid.charCodeAt(this.pid.length - 1) + me.team) % 2 === 0;
      if (attacker && !theirs.carrier) return { x: theirs.x, z: theirs.z, stop: 0.2 }; // go for their flag
      return null;
    }
    if (match.mode === 'defense' && match.snowman && me.team === 1) {
      const sm = match.snowman, d = Math.hypot(sm.x - me.x, sm.z - me.z);
      // fight back if a player is close, otherwise go for the snowman and throw at it
      if (target?.seen && Math.hypot(target.p.x - me.x, target.p.z - me.z) < 7) return null;
      const k = Math.max(0, (d - sm.r - 0.25) / (d || 1)); // the near side of the snowman (its middle is inside it)
      const near = d < 9 && clearLine({ x: me.x, y: BODY.eye, z: me.z }, { x: me.x + (sm.x - me.x) * k, y: 1.3, z: me.z + (sm.z - me.z) * k });
      return { x: sm.x, z: sm.z, stop: near ? 8 : 2.5, shoot: near ? { pid: 'snowman', x: sm.x, z: sm.z, y: 1.3, still: true } : null };
    }
    return null;
  }

  // Throw at a player (or a spot), with a reaction time, a little lead and a little miss.
  throwAt(match, me, t, now, eye) {
    if (!this.seenAt.has(t.pid)) this.seenAt.set(t.pid, now);
    const prev = this.last.get(t.pid);
    this.last.set(t.pid, { x: t.x, z: t.z, at: now });
    const dist = Math.hypot(t.x - me.x, t.z - me.z);
    if (now - this.seenAt.get(t.pid) < this.lv.reactMs || now < this.nextThrow || dist > 24) return;
    if (this.trySuper(match, me, t, dist)) { this.nextThrow = now + 900; return; }
    const o = { x: me.x - Math.cos(me.yaw) * 0.25, y: BODY.eye - 0.1, z: me.z + Math.sin(me.yaw) * 0.25 };
    const speed = 18 + Math.min(1, dist / 24) * 8; // bots throw harder at far targets, like players holding longer
    let aim;
    if (t.still) aim = { x: t.x, y: t.y, z: t.z };
    else {
      // aim at the chest, or at the head if a wall hides the chest; lead a moving target a little
      const chest = { x: t.x, y: bodyShape(t).headY - 0.35, z: t.z };
      aim = clearLine(eye, chest) ? chest : { x: t.x, y: bodyShape(t).headY, z: t.z };
      if (prev && now - prev.at > 0 && now - prev.at < 500) {
        const flight = dist / speed, k = flight / ((now - prev.at) / 1000);
        aim = { ...aim, x: t.x + (t.x - prev.x) * k * 0.7, z: t.z + (t.z - prev.z) * k * 0.7 };
      }
    }
    let v = aimStraight(o, aim, speed, dist + 3);
    // a human-like miss
    const err = this.lv.aimError * (1 + dist / 12);
    const ang = (this.rand() - 0.5) * 2 * err, up = (this.rand() - 0.5) * 2 * err * 0.6;
    const c = Math.cos(ang), s = Math.sin(ang);
    v = { x: v.x * c - v.z * s, y: v.y + up * speed, z: v.x * s + v.z * c, fl: v.fl };
    const r = match.throwBall(this.pid, o, v);
    if (r.thrown) this.nextThrow = now + this.lv.thinkMs[0] + this.rand() * (this.lv.thinkMs[1] - this.lv.thinkMs[0]);
  }

  // Better bots use their SUPER when it makes sense.
  trySuper(match, me, t, dist) {
    if (!this.lv.supers || !match.superReady(me)) return false;
    const kind = me.ld.super;
    if (kind === 'angel' ? me.hp > 50 : kind === 'ring' ? dist > 7 : dist < 4 || dist > 15) return false;
    const o = { x: me.x - Math.sin(me.yaw) * 0.6, y: BODY.eye, z: me.z - Math.cos(me.yaw) * 0.6 };
    return match.useSuper(this.pid, o, aimStraight(o, { x: t.x, y: 0.6, z: t.z }, 16, 18)).used;
  }
}
