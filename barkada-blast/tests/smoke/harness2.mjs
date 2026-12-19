import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { EventEmitter } from 'node:events';
register('./hooks.mjs', import.meta.url);

const html = readFileSync(new URL('./game/index.html', import.meta.url), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'https://example.test/' });
const w = dom.window;
let T = 1_700_000_000_000, P = 1000;
Date.now = () => T;
const rafs = [];
const g = globalThis;
Object.assign(g, { location: w.location, window: w.window, document: w.document, localStorage: w.localStorage, screen: w.screen });
Object.defineProperty(g, 'navigator', { value: w.navigator, configurable: true });
w.requestAnimationFrame = g.requestAnimationFrame = (f) => rafs.push(f);
Object.defineProperty(w, 'innerWidth', { value: 900 }); Object.defineProperty(w, 'innerHeight', { value: 420 });
g.performance = { now: () => P };
const errors = [];
process.on('uncaughtException', (e) => errors.push(e));
process.on('unhandledRejection', (e) => errors.push(e));

// In-memory stand-in for the MQTT relay.
const subs = new Map(); const published = [];
function deliver(topic, payload) { for (const c of subs.get(topic) || []) setImmediate(() => c.emit('message', topic, Buffer.from(payload))); }
w.mqtt = { connect(url, opts) {
  const c = new EventEmitter(); c.url = url;
  c.subscribe = (t, o, cb) => { if (!subs.has(t)) subs.set(t, new Set()); subs.get(t).add(c); cb(null); };
  c.publish = (t, m) => { published.push(t); deliver(t, m); };
  c.end = () => {};
  setImmediate(() => c.emit('connect'));
  return c;
} };

const { Session } = await import('./game/js/session.js');
await import('./game/js/main.js');
const $ = (id) => w.document.getElementById(id);
const tick = async (n, ms = 16) => { for (let i = 0; i < n; i++) { T += ms; P += ms; for (const f of rafs.splice(0)) { try { f(P); } catch (e) { errors.push(e); } } guest && guest.update(); await new Promise((r) => setImmediate(r)); } };

$('name').value = 'Test Player 1';
$('host').click();
await new Promise((r) => setTimeout(r, 100));
const code = $('roomCode').textContent;
console.log('lobby shown', !$('lobby').hidden, 'code', code, 'status', $('netStatus').textContent);
// A friend's phone joins with the code.
const topic = `barkadablast/v1/${code}`;
const fake = new EventEmitter(); subs.get(topic).add(fake);
let cb = () => {}; fake.on('message', (_t, b) => cb(JSON.parse(b.toString())));
let guest = new Session({ pid: 'friend', name: 'Test Player 2', host: false, transport: { publish: (m) => deliver(topic, JSON.stringify(m)), onMessage: (f) => (cb = f) }, clock: () => T + 2500 });
await tick(80);
console.log('guest synced', guest.synced, '| lobby list:', $('lobbyList').textContent, '| button:', $('startMatch').textContent);
$('startMatch').click();
await tick(250);
console.log('hud shown', !$('hud').hidden, 'guest state', guest.state, 'guest wave', guest.n, '| squad list:', $('squad').textContent);
console.log('relay used', [...new Set(published)].join(','), 'errors', errors.length);
for (const e of errors.slice(0, 5)) console.log('ERR', e && e.stack || e);
process.exit(0);
