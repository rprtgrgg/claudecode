import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
for (const [gear, char] of (process.env.GEARS ? JSON.parse(process.env.GEARS) : [['blaster', 'pip'], ['sling', 'yuki']])) {
  const p = await open(b, '?lowgfx&noLockNote#debug', { w: 915, h: 412 });
  p.on('console', async (m) => { if (m.type() === 'error') { for (const a of m.args()) { try { console.log('ARG', await a.evaluate((e) => (e && e.stack) || String(e))); } catch {} } } });
  await p.evaluate(([g, c]) => { localStorage.setItem('bsnow_owner', 'true'); localStorage.setItem('bsnow_char', c); localStorage.setItem('bsnow_equip', JSON.stringify({ gear: g, hat: g === 'sling' ? 'elf' : 'santa', scarf: 'candy' })); localStorage.setItem('bsnow_view', '3'); }, [gear, char]);
  await p.reload(); await p.waitForFunction(() => window.__game && document.getElementById('loadNote').hidden, { timeout: 60000 }); p.errorsSeen.length = 0;
  await p.click('#practice'); await sleep(4500);
  await p.evaluate(() => { __game.bots.length = 0; const m = __game.match; m.nextPu = Infinity; m.me.x = 12; m.me.z = 8; m.me.yaw = 0.5; m.me.pitch = -0.05; m.me.safeUntil = m.now() + 1e6; });
  await sleep(1500);
  await p.evaluate(() => __game.startThrow());
  await sleep(gear === 'sling' ? 900 : 350);
  await p.screenshot({ path: `shots/anim-${gear}-hold.png` });
  await p.evaluate(() => __game.releaseThrow());
  await sleep(60);
  await p.screenshot({ path: `shots/anim-${gear}-after.png` });
  console.log('ERRS', JSON.stringify(await p.evaluate(() => __game.errors.map(String))));
  const errs = [...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED')), ...(await p.evaluate(() => __game.errors))];
  check(`no errors with the ${gear} on ${char}`, errs.length === 0, errs.slice(0, 3).join(' || '));
  await p.close();
}
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
