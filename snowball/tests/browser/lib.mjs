import puppeteer from 'puppeteer-core';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
export const GAME = process.env.GAME || '/mnt/project-files/snowball';
const THREE_DIR = '/home/user/smoke/node_modules/three';
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.task': 'application/octet-stream', '.tflite': 'application/octet-stream' };
export async function launch() {
  return puppeteer.launch({ executablePath: '/home/user/chrome/b/chrome-headless-shell/linux-131.0.6778.85/chrome-headless-shell-linux64/chrome-headless-shell',
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });
}
export async function open(browser, query = '', { w = 900, h = 420, touch = true } = {}) {
  const p = await browser.newPage();
  await p.setViewport({ width: w, height: h, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 });
  await p.setRequestInterception(true);
  p.on('request', async (r) => {
    const u = new URL(r.url());
    try {
      let file = null;
      if (u.host === 'game.test') file = path.join(GAME, decodeURIComponent(u.pathname));
      else if (u.host === 'cdn.jsdelivr.net' && u.pathname.startsWith('/npm/three@0.170.0/')) file = path.join(THREE_DIR, u.pathname.slice('/npm/three@0.170.0/'.length));
      if (file) { const body = await readFile(file); return r.respond({ status: 200, contentType: types[path.extname(file)] || 'application/octet-stream', body, headers: { 'Access-Control-Allow-Origin': '*' } }); }
      if (u.host === 'unpkg.com') return r.respond({ status: 200, contentType: 'text/javascript', body: '/* relay library not needed in tests */' });
      return r.abort();
    } catch (e) { return r.respond({ status: 404, body: '' }); }
  });
  p.errorsSeen = [];
  if (process.env.VERBOSE) { p.on("console", (m) => console.log("console:", m.type(), m.text())); p.on("requestfailed", (r) => console.log("failed:", r.url())); p.on("pageerror", (e) => console.log("pageerror:", String(e))); }
  p.on('pageerror', (e) => p.errorsSeen.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') p.errorsSeen.push(m.text()); });
  await p.goto(`http://game.test/index.html${query}`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__game, { timeout: 30000 });
  return p;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const results = [];
export function check(name, ok, info = '') { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' | ' + info : ''}`); }
