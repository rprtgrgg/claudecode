// Several files in one .zip, because browsers block a page from saving many files by itself. Videos are already small, so nothing is squeezed.
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n });
const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0 };
export async function zip(files) {                              // [{ name, blob }]
  const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate(), out = [], list = []; let at = 0, size = 0;
  for (const f of files) { const n = new TextEncoder().encode(f.name), c = crc(new Uint8Array(await f.blob.arrayBuffer())), head = (sig, extra) => { const b = new DataView(new ArrayBuffer(extra ? 46 : 30)); let p = 0; const w = (v, s) => { s === 4 ? b.setUint32(p, v, true) : b.setUint16(p, v, true); p += s }; w(sig, 4); if (extra) w(20, 2); w(20, 2); w(0x800, 2); w(0, 2); w(time, 2); w(day, 2); w(c, 4); w(f.blob.size, 4); w(f.blob.size, 4); w(n.length, 2); w(0, 2); if (extra) { w(0, 2); w(0, 2); w(0, 2); w(0, 4); w(at, 4) } return b };
    list.push(head(0x02014b50, true), n); size += 46 + n.length; out.push(head(0x04034b50, false), n, f.blob); at += 30 + n.length + f.blob.size }
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true); return new Blob([...out, ...list, e], { type: 'application/zip' });
}
