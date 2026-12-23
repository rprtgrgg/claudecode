import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 915, h: 412 });
await p.setViewport({ width: 915, height: 412, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
const looks = [
  ['beanie', { hat: 'beanie', outfit: 'arctic', scarf: 'candy', cape: 'blue' }],
  ['santa', { hat: 'santa', outfit: 'forest', scarf: 'mint', cape: 'red' }],
  ['antlers', { hat: 'antlers', outfit: 'royal', scarf: 'gold', cape: 'gold', gear: 'blaster' }],
  ['elf', { hat: 'elf', outfit: 'midnight', scarf: 'rainbow', cape: 'green', gear: 'sling' }],
  ['crown', { hat: 'crown', outfit: 'gold', scarf: 'black', cape: 'purple' }],
];
for (const c of (process.env.CHARS || 'migs,lia,jojo,bea,ben').split(',')) {
  await p.evaluate((c) => localStorage.setItem('bsnow_char', c), c);
  await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden && window.__game.showcase.ch, { timeout: 60000 });
  await sleep(1000);
  for (const [tag, ld] of looks) {
    await p.evaluate((ld) => { __game.dress(ld); __game.showcase.ch.model.rotation.y = Math.PI + 0.5; }, ld);
    await sleep(1200);
    await p.screenshot({ path: `shots/look-${c}-${tag}.png`, clip: { x: 430, y: 40, width: 240, height: 280 } });
  }
}
console.log('errors', p.errorsSeen.filter((e) => !e.includes('ERR_FAILED') && !e.includes('blob:')));
await b.close();
