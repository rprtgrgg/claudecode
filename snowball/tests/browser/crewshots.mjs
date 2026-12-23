import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 915, h: 412 });
await p.setViewport({ width: 915, height: 412, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
for (const c of (process.env.CHARS || 'migs,lia,jojo,bea,ben').split(',')) {
  await p.evaluate((c) => { localStorage.setItem('bsnow_char', c); localStorage.setItem('bsnow_equip', process.env?.x || '{}'); }, c).catch(() => p.evaluate((c) => { localStorage.setItem('bsnow_char', c); localStorage.removeItem('bsnow_equip'); }, c));
  await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden && window.__game.showcase.ch, { timeout: 60000 });
  await sleep(1500);
  for (const [yaw, tag, demo] of [[0, 'front', {}], [-0.9, 'side', { speed: 4 }], [2.6, 'back', { speed: 4 }]]) {
    await p.evaluate((yaw, demo) => { window.__demo = demo; window.__game.showcase.ch.model.rotation.y = Math.PI + yaw; }, yaw, demo);
    await sleep(1600);
    await p.screenshot({ path: `shots/crew-${c}-${tag}.png`, clip: { x: 430, y: 40, width: 240, height: 280 } });
  }
}
console.log('errors', p.errorsSeen.filter((e) => !e.includes('ERR_FAILED') && !e.includes('blob:')));
await b.close();
