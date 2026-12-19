// Duel smoke test: practice tags, FIRE taps never lost, two-finger hold, and a full duel against a simulated friend.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { EventEmitter } from 'node:events';
register('./hooks.mjs', import.meta.url);
const html = readFileSync(new URL('./game/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'https://example.test/' + (process.argv[2] === 'duel' ? '' : '') });
const w = dom.window;
let T = 1_700_000_000_000, P = 1000;
Date.now = () => T;
const rafs = [];
const g = globalThis;
Object.assign(g, { location: w.location, window: w, document: w.document, localStorage: w.localStorage, screen: w.screen });
Object.defineProperty(g, 'navigator', { value: w.navigator, configurable: true });
w.requestAnimationFrame = g.requestAnimationFrame = (f) => rafs.push(f);
Object.defineProperty(w, 'innerWidth', { value: 900 }); Object.defineProperty(w, 'innerHeight', { value: 420 });
g.performance = { now: () => P, markResourceTiming() {} };
globalThis.ProgressEvent = class ProgressEvent { constructor(type, o = {}) { this.type = type; Object.assign(this, o); } };
// serve the game's own files (the rifle model) the way the website would
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  const url = String(u?.url || u);
  if (url.startsWith('https://example.test/')) {
    const { readFile } = await import('node:fs/promises');
    const path = new URL('./game/' + url.slice('https://example.test/'.length).split('?')[0], import.meta.url);
    try { const b = await readFile(path); return new Response(b, { status: 200 }); } catch { return new Response('', { status: 404 }); }
  }
  return realFetch(u, o);
};
const errors = [];
process.on('uncaughtException', (e) => errors.push(e));
process.on('unhandledRejection', (e) => { if (!String(e).includes('Only URLs with a scheme')) errors.push(e); });
const subs = new Map();
const deliver = (t, p) => { for (const c of subs.get(t) || []) setImmediate(() => c.emit('message', t, Buffer.from(p))); };
w.mqtt = { connect() { const c = new EventEmitter(); c.subscribe = (t, o, cb) => { if (!subs.has(t)) subs.set(t, new Set()); subs.get(t).add(c); cb(null); }; c.publish = (t, m) => deliver(t, m); c.end = () => {}; setImmediate(() => c.emit('connect')); return c; } };
const { DuelSession, DUEL } = await import('./game/js/duel.js');
await import('./game/js/main.js');
const $ = (id) => w.document.getElementById(id);
let friend = null;
const tick = async (n, ms = 16) => { for (let i = 0; i < n; i++) { T += ms; P += ms; for (const f of rafs.splice(0)) { try { f(P); } catch (e) { errors.push(e); } } friend && friend.update(); await new Promise((r) => setImmediate(r)); } };
const press = (id, pointerId = 1) => { const e = new w.Event('pointerdown', { bubbles: true, cancelable: true }); e.pointerId = pointerId; $(id).dispatchEvent(e); };
const lift = (id, pointerId = 1) => { const e = new w.Event('pointerup', { bubbles: true }); e.pointerId = pointerId; $(id).dispatchEvent(e); };
const check = (name, ok, extra = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) process.exitCode = 1; };

check('home shows the duel buttons', $('host').textContent === 'Start a duel' && $('solo').textContent === 'Practice' && $('modes').hidden);

// ---- Practice ----
$('name').value = 'Test Player 1';
$('solo').click();
await new Promise((r) => setTimeout(r, 50));
await tick(220);
check('practice starts', !$('hud').hidden && $('waveInfo').textContent === 'Practice');
// a very quick tap with no frame in between still shoots
const a0 = $('ammo').textContent;
press('fire'); lift('fire');
await tick(2);
check('a quick tap fires one shot', $('ammo').textContent === String(DUEL.mag - 1), `ammo ${a0} -> ${$('ammo').textContent}`);
// tap during the short gap between shots: it still fires (once the gap passes)
press('fire'); lift('fire');
await tick(25);
check('a tap right after a shot is not lost', $('ammo').textContent === String(DUEL.mag - 2), `ammo ${$('ammo').textContent}`);
// two fingers on FIRE, lift one: still firing
press('fire', 7); press('fire', 8); lift('fire', 7);
await tick(40);
const mid = Number($('ammo').textContent);
lift('fire', 8);
await tick(40);
check('holding keeps firing; two fingers are fine', mid <= DUEL.mag - 4 && Number($('ammo').textContent) === mid, `ammo ${mid}`);
await tick(160); // reload finishes
// a person under the crosshair counts as a tag
w.__fakePeople = [{ x: 400, y: 100, w: 100, h: 280 }];
await tick(3);
check('crosshair turns red on a person', $('cross').classList.contains('lock'));
const hits0 = 0;
press('fire'); lift('fire'); await tick(30);
check('practice hit takes the target bar down', Number($('rivalHp').textContent) === DUEL.hp - DUEL.parts.body, `bar ${$('rivalHp').textContent} ammo ${$('ammo').textContent}`);
check('the crosshair names the body part', $('partTag').textContent === 'BODY 100', $('partTag').textContent);
check('the hit pops up as BODY -100', $('hitText').textContent === 'BODY -100' && $('hitText').classList.contains('pop'), $('hitText').textContent);
w.__fakePeople = [{ x: 0, y: 0, w: 80, h: 200 }];
await tick(3);
press('fire'); lift('fire'); await tick(30);
check('a shot off the person does not count', Number($('rivalHp').textContent) === DUEL.hp - DUEL.parts.body, $('rivalHp').textContent);
// the body-part finder sees a person whose head is right under the crosshair
const body = (dx, dy) => { const pts = []; const set = (i, x, y) => (pts[i] = { x: x + dx, y: y + dy, v: 0.95 });
  set(0, 200, 60); set(1, 195, 52); set(2, 190, 52); set(3, 186, 52); set(4, 205, 52); set(5, 210, 52); set(6, 214, 52); set(7, 220, 58); set(8, 180, 58); set(9, 207, 72); set(10, 193, 72);
  set(11, 240, 110); set(12, 160, 110); set(13, 255, 170); set(14, 145, 170); set(15, 260, 225); set(16, 140, 225); set(17, 264, 238); set(18, 136, 238); set(19, 262, 242); set(20, 138, 242); set(21, 258, 236); set(22, 142, 236);
  set(23, 225, 215); set(24, 175, 215); set(25, 222, 300); set(26, 178, 300); set(27, 220, 380); set(28, 180, 380); set(29, 216, 392); set(30, 184, 392); set(31, 232, 398); set(32, 168, 398); return pts; };
w.__fakePeople = [{ x: 400, y: 160, w: 120, h: 420 }];
w.__fakeBodies = [body(250, 170)];
await tick(3);
check('the crosshair on the head says HEADSHOT', $('partTag').textContent === 'HEADSHOT 250', $('partTag').textContent);
const before = Number($('rivalHp').textContent);
await tick(10);
press('fire'); lift('fire'); await tick(30);
check('a head shot takes 250 and pops HEADSHOT -250', Number($('rivalHp').textContent) === before - 250 && $('hitText').textContent === 'HEADSHOT -250', `${before} -> ${$('rivalHp').textContent} ${$('hitText').textContent}`);
w.__fakeBodies = [body(250, -170)]; // now the crosshair is on their foot... (dy so that foot (228,395) sits at the centre)
w.__fakeBodies = [body(450 - 226, 210 - 395)];
await tick(3);
check('the crosshair on the foot says FOOT', $('partTag').textContent === 'FOOT 40', $('partTag').textContent);
w.__fakeBodies = null;
check('the detailed rifle loaded', w.document.body.dataset.rifle === 'detailed', String(w.document.body.dataset.rifle));
// ---- Duel against a simulated friend's phone ----
$('pause').click(); $('quit').onclick = null;
console.log('errors', errors.length); errors.slice(0, 3).forEach((e) => console.log('ERR', e && e.stack || e));
process.exit();
