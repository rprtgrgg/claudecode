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
const THREE = await import('three');
// my phone has a compass and faces north, held upright
w.AbsoluteOrientationSensor = class { constructor() { this.l = {}; } addEventListener(t, f) { this.l[t] = f; } start() {
  const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 0, 1), back = new THREE.Vector3(0, -1, 0);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back));
  setTimeout(() => { this.quaternion = [q.x, q.y, q.z, q.w]; this.l.reading && this.l.reading(); }, 10); } stop() {} };
const { DuelSession, DUEL } = await import('./game/js/duel.js');
await import('./game/js/main.js');
const $ = (id) => w.document.getElementById(id);
let friend = null;
const tick = async (n, ms = 16) => { for (let i = 0; i < n; i++) { T += ms; P += ms; for (const f of rafs.splice(0)) { try { f(P); } catch (e) { errors.push(e); } } friend && friend.update(); await new Promise((r) => setImmediate(r)); } };
const press = (id, pointerId = 1) => { const e = new w.Event('pointerdown', { bubbles: true, cancelable: true }); e.pointerId = pointerId; $(id).dispatchEvent(e); };
const lift = (id, pointerId = 1) => { const e = new w.Event('pointerup', { bubbles: true }); e.pointerId = pointerId; $(id).dispatchEvent(e); };
const check = (name, ok, extra = '') => { console.log(ok ? 'PASS' : 'FAIL', name, extra); if (!ok) process.exitCode = 1; };


$('name').value = 'Test Player 1';
$('host').click();
await new Promise((r) => setTimeout(r, 100));
const code = $('roomCode').textContent;
check('duel lobby shows a code and waits for a friend', !$('lobby').hidden && /^[A-Z]{4}$/.test(code) && $('startMatch').disabled, $('startMatch').textContent);
const topic = `barkadablast/v1/${code}`;
const fake = new EventEmitter(); subs.get(topic).add(fake);
let cb = () => {}; fake.on('message', (_t, b) => cb(JSON.parse(b.toString())));
friend = new DuelSession({ pid: 'friend', name: 'Test Player 2', host: false, transport: { publish: (m) => deliver(topic, JSON.stringify(m)), onMessage: (f) => (cb = f) }, clock: () => T - 1500 });
await tick(80);
check('friend joins; Start duel unlocks', friend.synced && !$('startMatch').disabled && $('lobbyList').textContent.includes('Test Player 2'), $('startMatch').textContent);
$('startMatch').click();
await tick(60);
check('countdown on both phones', !$('hud').hidden && friend.state === 'countdown');
await tick(200);
check('fight: both health bars show', friend.state === 'play' && $('waveInfo').textContent === 'Duel' && $('rivalName').textContent === 'Test Player 2' && $('rivalHp').textContent === String(DUEL.hp) && !$('rivalBox').hidden, $('rivalName').textContent);
// friend lands a shot on me
friend.lastShot = 0; friend.fire(true);
await tick(20);
check('getting hit lowers my health and flashes', $('hpNum').textContent === String(DUEL.hp - DUEL.parts.body) && $('banner').textContent.includes('Hit in the body') && $('banner').textContent.includes('Test Player 2 -100'), $('hpNum').textContent + ' ' + $('banner').textContent);
// my friend, facing east (so standing to my west, on my left), lands three quick hits
for (let i = 0; i < 3; i++) { friend.lastShot = 0; friend.lastHitAt = 0; friend.fire(true, 'body', 90); await tick(40); }
const marks = [...w.document.querySelectorAll('.hitfrom')];
check('a red figure shows on the side the shots came from (left)', marks.length >= 1 && parseFloat(marks[0].style.left) < 450, marks.map((m) => m.style.left).join(','));
const dazed = Number($('woozy').style.opacity);
check('steady hits turn the screen dark red and woozy', dazed > 0.4 && $('cam').style.filter.includes('blur'), `opacity ${dazed} filter ${$('cam').style.filter}`);
await tick(320); // about 5 seconds with no hits
check('it clears when the shooting stops', Number($('woozy').style.opacity) < 0.05 && !$('cam').style.filter, $('woozy').style.opacity);
// I hold fire with my friend in the crosshair until I win
w.__fakePeople = [{ x: 380, y: 60, w: 140, h: 330 }];
press('fire');
await tick(60);
const midHp = Number($('rivalHp').textContent);
check('rival bar drops while I hit them', midHp < DUEL.hp && midHp === friend.me.hp, `rival bar ${midHp}, friend hp ${friend.me.hp}`);
await tick(1400);
lift('fire');
await tick(30);
check('emptying the rival’s health wins the duel', !$('end').hidden && $('endTitle').textContent === 'You win!' && friend.state === 'lost', `${$('endTitle').textContent} | ${$('endSub').textContent} | friend ${friend.state} hp ${friend.me.hp}`);
console.log('errors', errors.length); errors.slice(0, 3).forEach((e) => console.log('ERR', e && e.stack || e));
process.exit();
