// Barkada Snowball Fight - practice bots. They walk around, keep a throwing distance, dodge sideways,
// crouch to make snowballs when they run out, and throw with a little bit of miss so they're beatable.

import { SNOW } from './rules.js';
import { yawTo, clearLine, aimAt, BODY, bodyShape, BALL, ballAt } from './world.js';

export const BOT_LEVEL = { aimError: 0.07, thinkMs: [1100, 1900], reactMs: 600, dodge: 0.3 };

export class Bot {
  constructor(pid, rand = Math.random) {
    this.pid = pid;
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
      if (b.done || b.owner === this.pid || match.teamOf(b.owner) === me.team || this.dodged.has(b.id)) continue;
      const t = (now - b.t0) / 1000, p = ballAt(b.o, b.v, t);
      const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz);
      if (d > 7 || d < 1.5 || dx * b.v.x + dz * b.v.z <= 0) continue;
      this.dodged.add(b.id);
      if (this.rand() > BOT_LEVEL.dodge) continue;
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
      if (p.pid === this.pid || p.team === me.team || !p.alive || now < (p.safeUntil || 0)) continue;
      const head = { x: p.x, y: bodyShape(p).headY, z: p.z };
      const seen = clearLine(eye, head) || clearLine(eye, { x: p.x, y: 1.0, z: p.z });
      const d = Math.hypot(p.x - me.x, p.z - me.z) + (seen ? 0 : 12);
      if (d < best) { best = d; target = { p, seen }; }
    }
    // a power-up close by is worth a detour, unless an enemy is right on top of me
    let pu = null, puD = 9;
    for (const u of match.pus?.values?.() || []) { const d = Math.hypot(u.x - me.x, u.z - me.z); if (d < puD) { puD = d; pu = u; } }
    if (pu && (!target || Math.hypot(target.p.x - me.x, target.p.z - me.z) > 6 || puD < 3)) {
      const sp = SNOW.walk * 0.85 * match.speedMul(this.pid) * dt;
      me.yaw = yawTo(me.x, me.z, pu.x, pu.z);
      match.walk(this.pid, ((pu.x - me.x) / puD) * Math.min(sp, puD), ((pu.z - me.z) / puD) * Math.min(sp, puD));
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
    // throw
    if (!target.seen) { this.seenAt.delete(t.pid); return; }
    if (!this.seenAt.has(t.pid)) this.seenAt.set(t.pid, now);
    const prev = this.last.get(t.pid);
    this.last.set(t.pid, { x: t.x, z: t.z, at: now });
    if (now - this.seenAt.get(t.pid) < BOT_LEVEL.reactMs || now < this.nextThrow || dist > 24) return;
    const o = { x: me.x - Math.cos(me.yaw) * 0.25, y: BODY.eye - 0.1, z: me.z + Math.sin(me.yaw) * 0.25 };
    const speed = Math.min(SNOW.maxSpeed, Math.max(SNOW.minSpeed, Math.sqrt(BALL.gravity * dist) * 1.35));
    // lead a moving target a little
    // aim at the chest, or at the head if a wall hides the chest
    const chest = { x: t.x, y: bodyShape(t).headY - 0.35, z: t.z };
    let aim = clearLine(eye, chest) ? chest : { x: t.x, y: bodyShape(t).headY, z: t.z };
    if (prev && now - prev.at > 0 && now - prev.at < 500) {
      const flight = dist / speed, k = flight / ((now - prev.at) / 1000);
      aim = { ...aim, x: t.x + (t.x - prev.x) * k * 0.7, z: t.z + (t.z - prev.z) * k * 0.7 };
    }
    let v = aimAt(o, aim, speed);
    if (!v) return;
    // a human-like miss
    const err = BOT_LEVEL.aimError * (1 + dist / 12);
    const ang = (this.rand() - 0.5) * 2 * err, up = (this.rand() - 0.5) * 2 * err * 0.6;
    const c = Math.cos(ang), s = Math.sin(ang);
    v = { x: v.x * c - v.z * s, y: v.y + up * speed, z: v.x * s + v.z * c };
    const r = match.throwBall(this.pid, o, v);
    if (r.thrown) this.nextThrow = now + BOT_LEVEL.thinkMs[0] + this.rand() * (BOT_LEVEL.thinkMs[1] - BOT_LEVEL.thinkMs[0]);
  }
}
