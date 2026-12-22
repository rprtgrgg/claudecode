// Two phones playing the new modes together (tab channel instead of the internet relay).
import { launch, open, sleep, check, results } from './lib.mjs';
const b = await launch();
for (const mode of (process.env.MODES || 'defense,ctf,ffa').split(',')) {
  const A = await open(b, '?tabs&lowgfx&view=3#debug');
  const B = await open(b, '?tabs&lowgfx&view=3#debug');
  await A.evaluate((m) => { localStorage.setItem('bsnow_mode', m); localStorage.setItem('bsnow_target', '5'); localStorage.setItem('bsnow_map', 'park'); }, mode);
  await A.reload(); await A.waitForFunction(() => window.__game);
  await A.$eval('#name', (e) => (e.value = 'Test Player 1'));
  await A.click('#host');
  await A.waitForFunction(() => !document.getElementById('lobby').hidden);
  const code = await A.$eval('#lobbyCode', (e) => e.textContent);
  await B.$eval('#name', (e) => (e.value = 'Test Player 2'));
  await B.type('#code', code); await B.click('#join');
  await sleep(4000);
  check(`${mode}: the friend sees the mode in the waiting room`, (await B.$eval('#lobbyMap', (e) => e.textContent)).includes({ defense: 'Snowman', ctf: 'Flag', ffa: 'Free' }[mode]), await B.$eval('#lobbyMap', (e) => e.textContent));
  await A.click('#startMatch');
  await Promise.all([A, B].map((p) => p.waitForFunction(() => __game.match.state === 'play', { timeout: 20000 }).catch(() => {})));
  await sleep(mode === 'defense' ? 5000 : 1500);
  const sa = await A.evaluate(() => { const m = __game.match; return { mode: m.mode, teams: [...m.players.values()].filter((p) => !p.bot).map((p) => p.team), bots: [...m.players.values()].filter((p) => p.bot && !p.gone && p.alive).length, flags: m.flags.length, sm: m.snowman, wave: m.wave }; });
  const sb = await B.evaluate(() => { const m = __game.match; return { mode: m.mode, state: m.state, bots: [...m.players.values()].filter((p) => p.bot && !p.gone && p.alive).map((p) => [p.pid, +p.x.toFixed(1), +p.z.toFixed(1)]), flags: m.flags.map((f) => [f.x, f.z]), sm: m.snowman, wave: m.wave, foe: m.foes(m.me, [...m.players.values()].find((p) => p.pid !== m.pid && !p.bot)) }; });
  console.log(mode, 'A', JSON.stringify(sa)); console.log(mode, 'B', JSON.stringify(sb));
  if (mode === 'defense') check('defense: both players defend together and the friend sees the host\u2019s bots move in', sa.teams.every((t) => t === 0) && sb.bots.length >= 2 && sb.sm && sb.wave >= 1 && sb.foe === false, '');
  if (mode === 'ctf') {
    check('ctf: both phones have the same two flags', sb.flags.length === 2 && sa.flags === 2);
    await B.evaluate(() => { const m = __game.match, f = m.flags[1 - m.me.team]; m.me.safeUntil = m.now() + 1e6; window.__hold = setInterval(() => { if (!m.flags[1 - m.me.team].carrier) { m.me.x = f.home.x; m.me.z = f.home.z; } }, 20); });
    await A.waitForFunction(() => __game.match.flags.some((f) => f.carrier && f.carrier !== __game.match.pid), { timeout: 15000 }).catch(() => {});
    const car = await A.evaluate(() => __game.match.flags.map((f) => f.carrier));
    check('ctf: the friend takes the flag and the host sees them carry it', car.some((c) => c && c !== 'me'), JSON.stringify(car));
    await B.evaluate(() => { clearInterval(window.__hold); const m = __game.match, h = m.flags[m.me.team].home; window.__hold = setInterval(() => { m.me.x = h.x; m.me.z = h.z; }, 20); });
    await A.waitForFunction(() => __game.match.caps.some((c) => c > 0), { timeout: 15000 }).catch(() => {});
    const caps = await Promise.all([A, B].map((p) => p.evaluate(() => __game.match.caps)));
    check('ctf: bringing it home scores on both phones', caps.every((c) => c[0] + c[1] === 1), JSON.stringify(caps));
    await B.evaluate(() => clearInterval(window.__hold));
  }
  if (mode === 'ffa') check('ffa: the friend is a foe even if on the same colour team', sb.foe === true && sb.mode === 'ffa');
  await B.screenshot({ path: `shots/two-${mode}.png` });
  if (mode === 'defense') { // a bot moves on the friend's screen too
    const p0 = sb.bots[0]; await sleep(3000);
    const p1 = await B.evaluate((id) => { const p = __game.match.players.get(id); return [p.x, p.z]; }, p0[0]);
    check('defense: the bots walk on the friend\u2019s screen', Math.hypot(p1[0] - p0[1], p1[1] - p0[2]) > 0.5, JSON.stringify([p0, p1]));
  }
  const errs = [];
  for (const p of [A, B]) errs.push(...p.errorsSeen.filter((e) => !e.includes('ERR_FAILED') && !e.includes('blob:')), ...(await p.evaluate(() => __game.errors.map(String))));
  check(`${mode}: no errors on either phone`, errs.length === 0, errs.slice(0, 3).join(' || '));
  await A.close(); await B.close();
}
await b.close();
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
