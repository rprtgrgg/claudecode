import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
register('./hooks.mjs', import.meta.url);

const html = readFileSync(new URL('./game/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { pretendToBeVisual: false, url: 'https://example.test/' });
const w = dom.window;
let T = 1_700_000_000_000, P = 1000;
const realNow = Date.now;
Date.now = () => T;
const rafs = [];
const g = globalThis;
Object.assign(g, { location: w.location, window: w.window, document: w.document, localStorage: w.localStorage, screen: w.screen, HTMLElement: w.HTMLElement });
Object.defineProperty(g, 'navigator', { value: w.navigator, configurable: true });
w.requestAnimationFrame = g.requestAnimationFrame = (f) => rafs.push(f);
w.matchMedia = () => ({ matches: false, addEventListener() {} });
Object.defineProperty(w, 'innerWidth', { value: 900, configurable: true });
Object.defineProperty(w, 'innerHeight', { value: 420, configurable: true });
g.performance = { now: () => P };
const errors = [];
process.on('uncaughtException', (e) => errors.push(e));
process.on('unhandledRejection', (e) => errors.push(e));

let sensorRead = null, sensorQ = [0,0,0,1];
w.AbsoluteOrientationSensor = class { constructor(){ this.l={}; } addEventListener(t,f){ this.l[t]=f; } start(){ sensorRead = () => { this.quaternion = sensorQ; this.l.reading && this.l.reading(); }; } stop(){} };
const THREE = await import('three');
await import('./game/js/main.js');
const $ = (id) => w.document.getElementById(id);
const tick = async (n, ms = 16, each) => {
  for (let i = 0; i < n; i++) {
    T += ms; P += ms;
    const fs = rafs.splice(0);
    for (const f of fs) { try { f(P); } catch (e) { errors.push(e); } }
    if (each) each(i);
    if (i % 20 === 0) await new Promise((r) => setImmediate(r));
  }
};
const fire = (on) => $('fire').dispatchEvent(new w.Event(on ? 'pointerdown' : 'pointerup'));
const orient = (alpha, beta, gamma) => { const e = new w.Event('deviceorientationabsolute'); Object.assign(e, { alpha, beta, gamma }); w.dispatchEvent(e); };

$('name').value = 'Test Player 1';
$('solo').click();
await new Promise((r) => setTimeout(r, 50));
console.log('home hidden', $('home').hidden, 'hud shown', !$('hud').hidden, 'nocam shown', !$('nocam').hidden);
await tick(60);
console.log('banner', JSON.stringify($('banner').textContent));
await tick(250);
console.log('after countdown banner', JSON.stringify($('banner').textContent), 'wave', $('waveInfo').textContent, 'clock', $('clock').textContent);

// Point the "phone" at the nearest enemy each frame using the motion sensor, hold fire.
const scene = () => globalThis.__scene;
let hits = 0;
fire(true);
await tick(600, 16, () => {
  const s = scene();
  const enemies = s.children.filter((c) => c.userData && c.userData.body);
  if (!enemies.length) return;
  enemies.sort((a, b) => a.position.length() - b.position.length());
  const p = enemies[0].position;
  const yaw = Math.atan2(p.x, -p.z) * 180 / Math.PI;          // clockwise from north
  const pitch = Math.atan2(p.y, Math.hypot(p.x, p.z)) * 180 / Math.PI;
  const hr = yaw * Math.PI / 180;
  const right = new THREE.Vector3(Math.cos(hr), -Math.sin(hr), 0), upv = new THREE.Vector3(0, 0, 1), back = new THREE.Vector3(-Math.sin(hr), -Math.cos(hr), 0);
  const qq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, upv, back));
  const pq = new THREE.Quaternion().setFromAxisAngle(right, pitch * Math.PI / 180); qq.premultiply(pq);
  sensorQ = [qq.x, qq.y, qq.z, qq.w]; sensorRead && sensorRead();
});
console.log('score', $('score').textContent, 'ammo', $('ammo').textContent, 'hp', $('hpNum').textContent, 'wave', $('waveInfo').textContent);
// Stop shooting and let enemies reach us until the game ends.
fire(false);
await tick(6000, 50);
console.log('end shown', !$('end').hidden, $('endTitle').textContent, '|', $('endSub').textContent, '|', $('endList').textContent);
console.log('renders', globalThis.__renders, 'errors', errors.length);
for (const e of errors.slice(0, 5)) console.log('ERR', e && e.stack || e);
process.exit(0);
