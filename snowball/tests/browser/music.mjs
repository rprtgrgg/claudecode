// Version 10: background music made in code. Calm in the menus, fast in games, and the music button cycles on, loud, off.
import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
await p.evaluate(() => { localStorage.removeItem('bsnow_music'); });
await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden, { timeout: 60000 }); p.errorsSeen.length = 0;
// both songs really make sound: render a few bars offline and measure how loud they are
const lv = await p.evaluate(async () => {
  const { makeMusic } = await import('./js/music.js?v=10');
  const out = {};
  for (const song of ['menu', 'game']) {
    const oc = new OfflineAudioContext(1, 44100 * 3, 44100);
    const m = makeMusic(() => oc); m.setVolume(0.5);
    for (let i = 0; i < 16; i++) m._stepForTests(song, i);
    const buf = await oc.startRendering(), d = buf.getChannelData(0);
    let sum = 0, peak = 0; for (const x of d) { sum += x * x; peak = Math.max(peak, Math.abs(x)); }
    out[song] = { rms: +Math.sqrt(sum / d.length).toFixed(4), peak: +peak.toFixed(3) };
  }
  return out;
});
check('both songs play sound and never clip', lv.menu.rms > 0.005 && lv.game.rms > 0.005 && lv.menu.peak < 1 && lv.game.peak < 1, JSON.stringify(lv));
await p.mouse.click(600, 200); await sleep(500);
check('the menu music starts after the first tap', await p.evaluate(() => __game.music.song === 'menu'));
await p.click('#practice');
await p.waitForFunction(() => __game.match?.state === 'play', { timeout: 30000 });
await sleep(800);
check('the game music plays during a game', await p.evaluate(() => __game.music.song === 'game'));
await p.click('#musicHud'); await sleep(200);
check('the music button makes it loud', await p.evaluate(() => __game.music.volume === 1 && localStorage.getItem('bsnow_music') === '1'), await p.evaluate(() => JSON.stringify([__game.music.volume, __game.music.song, localStorage.getItem('bsnow_music'), document.elementFromPoint(30, 128)?.id])));
await p.click('#musicHud'); await sleep(200);
check('and then turns it off', await p.evaluate(() => __game.music.song === null && !__game.music.on && document.getElementById('musicHud').classList.contains('off')));
await p.click('#musicHud'); await sleep(300);
check('and on again', await p.evaluate(() => __game.music.song === 'game'));
await p.evaluate(() => __game.match.end());
await p.waitForFunction(() => !document.getElementById('end').hidden, { timeout: 20000 });
check('back to the calm music after the game', await p.evaluate(() => __game.music.song === 'menu'));
const errs = [...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED') && !e.includes('blob:')), ...(await p.evaluate(() => __game.errors.map(String)))];
check('no errors on the page', errs.length === 0, errs.slice(0, 3).join(' || '));
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
