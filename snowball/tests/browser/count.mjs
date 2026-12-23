import { launch, open, sleep } from './lib.mjs';
const b = await launch();
const p = await open(b, '?lowgfx#debug', { w: 915, h: 412 });
await p.waitForFunction(() => document.getElementById('loadNote').hidden, { timeout: 60000 });
await p.click('#practice'); await sleep(5000);
console.log(await p.evaluate(() => {
  const out = [];
  for (const a of __game.avatars.values()) { if (!a.ch) continue; const c = {}; let n = 0;
    a.ch.model.traverse((o) => { if (!o.isMesh || !o.visible) return; let vis = true; for (let q = o; q; q = q.parent) if (!q.visible) vis = false; if (!vis) return; n++;
      const k = o.userData.outlineOf ? 'outline' : o.userData.follow ? 'chain' : o.isSkinnedMesh ? 'skinned' : o.parent?.isBone ? 'onbone' : 'other:' + (o.parent?.name || o.parent?.type);
      c[k] = (c[k] || 0) + 1; });
    out.push(a.ch.id + ' ' + n + ' ' + JSON.stringify(c)); }
  let sc = 0; __game.showcase.g.traverse((o) => { if (o.isMesh) sc++; });
  out.push('scene meshes ' + (() => { let n = 0; __game.renderer && 0; return n; })());
  return out.join('\n');
}));
await b.close();
