// Version 9: every mode starts and plays against bots, with its own score line and pieces on the field.
import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
for (const mode of (process.env.MODES || 'ffa,ctf,defense').split(',')) {
  const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
  await p.evaluate((m) => { localStorage.setItem('bsnow_mode', m); localStorage.setItem('bsnow_target', '5'); localStorage.setItem('bsnow_map', 'park'); localStorage.setItem('bsnow_view', '3'); }, mode);
  await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden, { timeout: 60000 }); p.errorsSeen.length = 0;
  check(`${mode}: the home screen shows the mode`, await p.$eval('#modeName', (e) => e.textContent.length > 2), await p.$eval('#modeName', (e) => e.textContent));
  await p.click('#practice'); await sleep(9000);
  const st = await p.evaluate(() => { const m = __game.match; return { mode: m.mode, state: m.state, flags: m.flags.length, sm: m.snowman?.hp, wave: m.wave, splats: document.getElementById('mySplats').textContent, clock: document.getElementById('clock').textContent, target: m.target, bots: [...m.players.values()].filter((q) => q.bot && !q.gone).length }; });
  const ok = mode === 'ffa' ? st.target === 5 && /First to 5/.test(st.splats) : mode === 'ctf' ? st.flags === 2 && /Flags/.test(st.splats) : st.sm > 0 && st.wave >= 1 && /Wave/.test(st.clock);
  check(`${mode}: the game runs with its own score line`, st.mode === mode && st.state === 'play' && ok, JSON.stringify(st));
  await p.screenshot({ path: `shots/mode-${mode}.png` });
  await sleep(15000);
  await p.screenshot({ path: `shots/mode-${mode}-2.png` });
  const later = await p.evaluate(() => { const m = __game.match; return { kos: [...m.players.values()].reduce((t, q) => t + q.kos, 0), caps: m.caps, sm: m.snowman?.hp, wave: m.wave, throws: m.balls.size }; });
  console.log(mode, 'later', JSON.stringify(later));
  const errs = [...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED') && !e.includes('blob:')), ...(await p.evaluate(() => __game.errors.map(String)))];
  check(`${mode}: no errors`, errs.length === 0, errs.slice(0, 3).join(' || '));
  await p.close();
}
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
