/* Kislapp shared album. Used when the page is opened with an event link (?e=...).
   The key below is the public one that every guest's browser needs. It can only call the album's own functions. */
const KAPI = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? '' : 'https://qchfyuvzxlowjnmazagl.supabase.co', KKEY = 'sb_publishable_Fk1f8Uear1vwyUdq2LdLjg_LzY3wouE';
class Cloud {
  constructor(slug, key) { this.slug = slug; this.key = key || null; this.rev = 0; this.roll = 0; this.items = new Map; }
  async call(path, opt, ms) {
    const c = new AbortController, t = setTimeout(() => c.abort(), ms);
    try { return await fetch(KAPI + path, {...opt, signal: c.signal, headers: {apikey: KKEY, ...opt.headers}}); } finally { clearTimeout(t); }
  }
  async rpc(fn, args) {
    const r = await this.call('/rest/v1/rpc/' + fn, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({p_slug: this.slug, ...args})}, 20000);
    if (!r.ok) throw Object.assign(new Error(fn + ' ' + r.status), {status: r.status});
    return r.json();
  }
  url(file, small) { return `${KAPI}/storage/v1/object/public/kislap/${file}${small ? '_s' : ''}.jpg`; }
  file(name, bucket) { return `${KAPI}/storage/v1/object/public/${bucket}/${name}`; }
  /* a video message comes back in the same small pieces it was sent in */
  async clip(m, bucket) {
    const out = new Array(m.parts); let i = 0;
    const work = async () => { while (i < m.parts) { const k = i++; for (let t = 0; ; t++) try { const c = new AbortController, z = setTimeout(() => c.abort(), 60000), r = await fetch(this.file(`${m.file}_${String(k).padStart(2, '0')}`, bucket), {signal: c.signal}); if (!r.ok) throw new Error('piece ' + r.status); out[k] = await r.blob(); clearTimeout(z); break; } catch (e) { if (t > 3) throw e; await new Promise(r => setTimeout(r, 700 * 2 ** t)); } } };
    await Promise.all([work(), work(), work()]); return new Blob(out, {type: m.mime});
  }
  event() { return this.rpc('k_event', {p_key: this.key}); }
  state() { return this.rpc('k_state', {}); }
  host(set) { return this.rpc('k_host', {p_key: this.key, p_set: set}); }
  /* only what changed since last time */
  async list() {
    const r = await this.rpc('k_list', {p_key: this.key, p_since: this.rev});
    if (!r || r.error) return null;
    if (r.roll !== this.roll) { const again = this.rev > 0; this.roll = r.roll; this.items.clear(); this.rev = 0; if (again) return this.list(); }
    for (const p of r.add) this.items.set(p.id, {...p, url: this.url(p.file), thumb: this.url(p.file, 1)});
    for (const id of r.gone) this.items.delete(id);
    this.rev = r.rev; return [...this.items.values()];
  }
  async put(name, blob, bucket = 'kislap', type = 'image/jpeg') {
    const r = await this.call(`/storage/v1/object/${bucket}/${name}`, {method: 'POST', headers: {'Content-Type': type, 'Cache-Control': 'max-age=31536000'}, body: blob}, 90000);
    if (r.ok) return; const e = await r.json().catch(() => ({}));
    if (String(e.statusCode) === '409' || /duplicate|exists/i.test(e.error || '')) return;   // it arrived on an earlier try
    throw Object.assign(new Error('upload ' + r.status), {status: r.status});
  }
  /* reserve a place, send both sizes, then mark it as arrived; safe to repeat after a lost connection */
  async send(p, me) {
    const r = await this.rpc('k_add', {p_id: p.id, p_guest: me.id, p_secret: me.key, p_by: me.name || 'Guest', p_look: p.look, p_at: p.at, p_roll: p.roll});
    if (r.error) throw Object.assign(new Error(r.error), {code: r.error});
    if (!r.ready) { await this.put(r.file + '_s.jpg', await small(p.blob)); await this.put(r.file + '.jpg', p.blob);
      const d = await this.rpc('k_done', {p_id: p.id, p_secret: me.key}); if (d.error) throw new Error(d.error); }
    return r.file;
  }
  async remove(id, me) { const r = await this.rpc('k_remove', {p_id: id, p_key: this.key, p_secret: me.key}); if (r.error) throw Object.assign(new Error(r.error), {code: r.error}); this.items.delete(id); await this.drop(r.files); }
  async drop(files, bucket = 'kislap') { for (let i = 0; i < files.length; i += 200) await this.call('/storage/v1/object/' + bucket, {method: 'DELETE', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({prefixes: files.slice(i, i + 200)})}, 30000).catch(() => {}); }
}
async function small(blob, w = 420) {
  const u = URL.createObjectURL(blob), i = new Image; i.src = u; await i.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * i.naturalHeight / i.naturalWidth);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
  return new Promise(r => c.toBlob(r, 'image/jpeg', .74));
}
/* ---------- a plain zip, made on this device, for "Save all photos" ---------- */
const CRC = Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
function zip(files) {   // [{name, data: Uint8Array, at: Date}]
  const out = [], dir = []; let pos = 0; const enc = new TextEncoder;
  for (const f of files) {
    const n = enc.encode(f.name); let c = ~0; for (let i = 0; i < f.data.length; i++) c = CRC[(c ^ f.data[i]) & 255] ^ c >>> 8; c = ~c >>> 0;
    const d = f.at, t = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, y = Math.max(0, d.getFullYear() - 1980) << 9 | d.getMonth() + 1 << 5 | d.getDate();
    const h = new DataView(new ArrayBuffer(30)); [[0,0x04034b50,4],[4,20,2],[6,0x800,2],[8,0,2],[10,t,2],[12,y,2],[14,c,4],[18,f.data.length,4],[22,f.data.length,4],[26,n.length,2],[28,0,2]].forEach(([o, v, s]) => s === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
    const g = new DataView(new ArrayBuffer(46)); [[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x800,2],[10,0,2],[12,t,2],[14,y,2],[16,c,4],[20,f.data.length,4],[24,f.data.length,4],[28,n.length,2],[42,pos,4]].forEach(([o, v, s]) => s === 4 ? g.setUint32(o, v, true) : g.setUint16(o, v, true));
    out.push(h.buffer, n, f.data); dir.push(g.buffer, n); pos += 30 + n.length + f.data.length;
  }
  const size = dir.reduce((s, b) => s + b.byteLength, 0), e = new DataView(new ArrayBuffer(22)); [[0,0x06054b50,4],[8,files.length,2],[10,files.length,2],[12,size,4],[16,pos,4]].forEach(([o, v, s]) => s === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true));
  return new Blob([...out, ...dir, e.buffer], {type: 'application/zip'});
}
