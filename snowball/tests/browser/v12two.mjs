// Two players in one browser: the host leaves and the other plays on; play again together keeps the same room.
import { launch, open, sleep, check, results, SHOTS } from './lib.mjs';
const b = await launch();
async function pair(mode) {
  const A = await open(b, '?tabs&lowgfx', { w: 640, h: 360 }), B = await open(b, '?tabs&lowgfx', { w: 640, h: 360 });
  await A.evaluate((m) => { localStorage.setItem('bsnow_mode', m); localStorage.setItem('bsnow_map', 'lake'); localStorage.setItem('bsnow_mute', '1'); localStorage.setItem('bsnow_music', '0'); }, mode);
  await A.reload(); await A.waitForFunction(() => window.__game, { polling: 100 });
  await A.evaluate(() => { document.getElementById('name').value = 'Test Player 1'; document.getElementById('host').click(); });
  await A.waitForFunction(() => !document.getElementById('lobby').hidden, { polling: 100 });
  const code = await A.evaluate(() => document.getElementById('lobbyCode').textContent);
  await B.evaluate((c) => { document.getElementById('name').value = 'Test Player 2'; document.getElementById('code').value = c; document.getElementById('join').click(); }, code);
  await A.waitForFunction(() => !document.getElementById('startMatch').disabled, { timeout: 20000, polling: 100 });
  await A.evaluate(() => document.getElementById('startMatch').click());
  for (const p of [A, B]) await p.waitForFunction(() => __game.match?.state === 'play', { timeout: 40000, polling: 100 });
  return { A, B, code };
}
const over = (p) => p.evaluate(() => { __game.match.startAt = __game.match.now() - 181000; });
{
  const { A, B, code } = await pair('team');
  await over(B); await over(A);
  for (const p of [A, B]) await p.waitForFunction(() => !document.getElementById('end').hidden, { timeout: 20000, polling: 100 });
  const labels = [await A.$eval('#again', (e) => e.textContent), await B.$eval('#again', (e) => e.textContent)];
  check('the end screen offers another game together', labels[0] === 'Play again together' && /Waiting for Test Player 1/.test(labels[1]), labels.join(' / '));
  await A.evaluate(() => document.getElementById('again').click());
  await B.waitForFunction(() => !document.getElementById('lobby').hidden, { timeout: 10000, polling: 100 });
  check('both are back in the same room', (await A.$eval('#lobbyCode', (e) => e.textContent)) === code && (await B.$eval('#lobbyCode', (e) => e.textContent)) === code);
  await sleep(600); await A.evaluate(() => document.getElementById('startMatch').click());
  for (const p of [A, B]) await p.waitForFunction(() => __game.match?.state === 'play' && !document.getElementById('hud').hidden, { timeout: 40000, polling: 100 });
  check('and the second game starts for both', true);
  await A.evaluate(() => { __game.match.me.super = 100; __game.doSuper(); });
  await B.waitForFunction(() => /Mega Snowball/.test(document.getElementById('banner').textContent), { timeout: 8000, polling: 50 }).then(() => check('the friend sees the SUPER', true), () => check('the friend sees the SUPER', false));
  await A.evaluate(() => document.getElementById('leave').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await B.waitForFunction(() => __game.match.host, { timeout: 10000, polling: 100 });
  await B.waitForFunction(() => !document.getElementById('end').hidden, { timeout: 20000, polling: 100 });
  check('the host leaves: the friend is not stuck and gets the end screen', true); await B.screenshot({ path: `${SHOTS}/v12-hostleft.png` });
  for (const [n, p] of [['host', A], ['friend', B]]) check(`${n}: no page errors`, !p.errorsSeen.length, p.errorsSeen.slice(0, 2).join(' | '));
  await A.close(); await B.close();
}
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED'); await b.close();
