// Barkada Snowball Fight - candy canes and the store.
// Candy canes are only for this game: you earn them by playing, and spend them on gear and looks.
// Everything is kept in this browser (no accounts), so it stays on this phone or computer.

import { LOADOUT_DEFAULT, LOADOUT_KEYS, SUPERS } from './rules.js?v=12';

export const CATEGORIES = [
  { id: 'gear', name: 'Gear', text: 'What you throw with' },
  { id: 'super', name: 'SUPER', text: 'Your big move when the SUPER button is full' },
  { id: 'ball', name: 'Snowballs', text: 'How your snowballs look' },
  { id: 'splat', name: 'Splats', text: 'What happens when your snowball hits' },
  { id: 'trail', name: 'Trails', text: 'What your snowball leaves behind' },
  { id: 'hat', name: 'Hats', text: 'Something on your head' },
  { id: 'outfit', name: 'Outfits', text: 'The colour of your clothes' },
  { id: 'scarf', name: 'Scarves', text: 'Your scarf' },
  { id: 'cape', name: 'Capes', text: 'Your cape' },
];

export const ITEMS = [
  { id: 'hands', cat: 'gear', name: 'Bare Hands', price: 0, icon: '✋', text: 'Hold to throw farther. The all-rounder.' },
  { id: 'sling', cat: 'gear', name: 'Slingshot', price: 300, icon: '🎯', text: 'Flies farther and flatter. Slower to reload.' },
  { id: 'blaster', cat: 'gear', name: 'Snowball Blaster', price: 600, icon: '🔫', text: 'Quick straight shots, a bit less damage each.' },
  { id: 'shovel', cat: 'gear', name: 'Snow Shovel', price: 450, icon: '⛏', text: '4 small snowballs at once. Strong up close, weak far away.' },
  { id: 'cannon', cat: 'gear', name: 'Candy Cannon', price: 900, icon: '🍭', text: 'Bursts where it lands and gets people behind walls. Slow to reload.' },

  { id: 'mega', cat: 'super', name: SUPERS.mega.name, price: 0, icon: '☄', text: SUPERS.mega.text + '.' },
  { id: 'ring', cat: 'super', name: SUPERS.ring.name, price: 350, icon: '❋', text: SUPERS.ring.text + '.' },
  { id: 'angel', cat: 'super', name: SUPERS.angel.name, price: 350, icon: '👼', text: SUPERS.angel.text + '.' },

  { id: 'classic', cat: 'ball', name: 'Classic', price: 0, icon: '⚪', text: 'Good old snow.' },
  { id: 'ice', cat: 'ball', name: 'Ice Crystal', price: 150, icon: '💎', text: 'A sparkly blue crystal.' },
  { id: 'fire', cat: 'ball', name: 'Fire Snowball', price: 250, icon: '🔥', text: 'Burns all the way there. Looks only.' },
  { id: 'rainbow', cat: 'ball', name: 'Rainbow Ball', price: 300, icon: '🌈', text: 'Changes colour as it flies.' },
  { id: 'gold', cat: 'ball', name: 'Golden Ball', price: 500, icon: '🟡', text: 'Shiny gold. Show-off.' },

  { id: 'classic', cat: 'splat', name: 'Snow Puff', price: 0, icon: '💨', text: 'A soft puff of snow.' },
  { id: 'confetti', cat: 'splat', name: 'Confetti', price: 150, icon: '🎉', text: 'Party time on every hit.' },
  { id: 'candy', cat: 'splat', name: 'Candy Burst', price: 200, icon: '🍬', text: 'Red and white candy everywhere.' },
  { id: 'fireworks', cat: 'splat', name: 'Fireworks', price: 300, icon: '🎆', text: 'A bang of colour, bigger on a splat.' },
  { id: 'lightning', cat: 'splat', name: 'Lightning', price: 400, icon: '⚡', text: 'A bolt from the sky on a splat.' },

  { id: 'none', cat: 'trail', name: 'No Trail', price: 0, icon: '·', text: 'Clean and simple.' },
  { id: 'sparkle', cat: 'trail', name: 'Sparkles', price: 100, icon: '✨', text: 'A line of little sparkles.' },
  { id: 'flakes', cat: 'trail', name: 'Snowflakes', price: 150, icon: '❄', text: 'Snowflakes swirl behind it.' },
  { id: 'stars', cat: 'trail', name: 'Stars', price: 200, icon: '⭐', text: 'A trail of golden stars.' },
  { id: 'rainbow', cat: 'trail', name: 'Rainbow', price: 250, icon: '🌈', text: 'Every colour, all the way.' },

  { id: 'none', cat: 'hat', name: 'No Hat', price: 0, icon: '🙂', text: 'Your character as they come.' },
  { id: 'beanie', cat: 'hat', name: 'Bobble Beanie', price: 100, icon: '🧶', text: 'Warm, with a bobble on top.' },
  { id: 'santa', cat: 'hat', name: 'Santa Hat', price: 150, icon: '🎅', text: 'Ho ho ho.' },
  { id: 'antlers', cat: 'hat', name: 'Reindeer Antlers', price: 200, icon: '🦌', text: 'With a red nose on the side.' },
  { id: 'elf', cat: 'hat', name: 'Elf Hat', price: 150, icon: '🧝', text: 'Green, pointy, with a bell.' },
  { id: 'crown', cat: 'hat', name: 'Ice Crown', price: 500, icon: '👑', text: 'For the champion.' },

  { id: 'default', cat: 'outfit', name: 'Original', price: 0, swatch: '#b8c4d0', text: 'The colours your character came with.' },
  { id: 'arctic', cat: 'outfit', name: 'Arctic White', price: 120, swatch: '#e8f6ff', text: 'Snow camouflage.' },
  { id: 'forest', cat: 'outfit', name: 'Forest Green', price: 120, swatch: '#3e9a5a', text: 'Like a pine tree.' },
  { id: 'royal', cat: 'outfit', name: 'Royal Purple', price: 150, swatch: '#8b5cf6', text: 'Fit for a snow king.' },
  { id: 'midnight', cat: 'outfit', name: 'Midnight', price: 150, swatch: '#3b4a6b', text: 'Dark and sneaky.' },
  { id: 'gold', cat: 'outfit', name: 'Solid Gold', price: 450, swatch: '#ffcf3f', text: 'Shine across the whole field.' },

  { id: 'team', cat: 'scarf', name: 'Team Colour', price: 0, swatch: 'linear-gradient(90deg,#e8424f 50%,#2f7de1 50%)', text: 'Red or blue, to match your team.' },
  { id: 'candy', cat: 'scarf', name: 'Candy Stripe', price: 100, swatch: 'repeating-linear-gradient(45deg,#e2283a 0 6px,#fff 6px 12px)', text: 'Red and white, like a candy cane.' },
  { id: 'mint', cat: 'scarf', name: 'Mint', price: 100, swatch: '#5fe0b0', text: 'Fresh and cool.' },
  { id: 'black', cat: 'scarf', name: 'Night Black', price: 100, swatch: '#22262e', text: 'Goes with everything.' },
  { id: 'rainbow', cat: 'scarf', name: 'Rainbow', price: 200, swatch: 'linear-gradient(90deg,#ff4d4d,#ffd84d,#5be36b,#4dc3ff,#a36bff)', text: 'All the colours.' },
  { id: 'gold', cat: 'scarf', name: 'Gold', price: 250, swatch: '#ffcf3f', text: 'Fancy.' },

  { id: 'default', cat: 'cape', name: 'Original', price: 0, swatch: '#b8c4d0', text: 'The cape your character came with.' },
  { id: 'none', cat: 'cape', name: 'No Cape', price: 50, swatch: '#ffffff', text: 'Travel light.' },
  { id: 'red', cat: 'cape', name: 'Red Cape', price: 100, swatch: '#d8333f', text: 'A classic hero look.' },
  { id: 'blue', cat: 'cape', name: 'Ice Blue Cape', price: 100, swatch: '#4dc3ff', text: 'Cool as ice.' },
  { id: 'green', cat: 'cape', name: 'Holly Green Cape', price: 100, swatch: '#2fa14b', text: 'Festive.' },
  { id: 'purple', cat: 'cape', name: 'Wizard Purple Cape', price: 120, swatch: '#7c4dff', text: 'A bit of magic.' },
  { id: 'gold', cat: 'cape', name: 'Golden Cape', price: 300, swatch: '#ffcf3f', text: 'For winners.' },
];
export const item = (cat, id) => ITEMS.find((i) => i.cat === cat && i.id === id);

// How many candy canes you get.
export const EARN = { splat: 5, firstSplat: 10, topSplat: 10, powerUp: 2, played: 10, win: 20, draw: 8, multi: 5, streak3: 5, streak5: 15, stopper: 10, wave: 5, botLevel: 5 };
export const START_GIFT = 100;

const K = { canes: 'bsnow_canes', owned: 'bsnow_owned', equip: 'bsnow_equip', total: 'bsnow_canes_total', owner: 'bsnow_owner', lvItems: 'bsnow_lvitems' };
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export const wallet = {
  get canes() {
    let c = read(K.canes, null);
    if (c === null) { c = START_GIFT; write(K.canes, c); } // a welcome gift on the first visit
    return Math.max(0, Math.floor(Number(c) || 0));
  },
  add(n) { const c = this.canes + Math.max(0, Math.floor(n)); write(K.canes, c); write(K.total, (read(K.total, 0) || 0) + n); return c; },
  owned(cat, id) { return item(cat, id)?.price === 0 || this.owner || (read(K.owned, []) || []).includes(`${cat}.${id}`); },
  get owner() { return read(K.owner, false) === true; },
  buy(cat, id) {
    const it = item(cat, id);
    if (!it || this.owned(cat, id) || this.canes < it.price) return false;
    write(K.canes, this.canes - it.price);
    write(K.owned, [...(read(K.owned, []) || []), `${cat}.${id}`]);
    return true;
  },
  get loadout() {
    const e = read(K.equip, {}) || {};
    const ld = {};
    for (const k of LOADOUT_KEYS) ld[k] = e[k] && this.owned(k, e[k]) ? e[k] : LOADOUT_DEFAULT[k];
    return ld;
  },
  equip(cat, id) { if (!this.owned(cat, id)) return false; write(K.equip, { ...this.loadout, [cat]: id }); return true; },
};

// Free items for reaching levels. Everyone sees the whole list in Goals, so there is nothing to guess.
export const LEVEL_ITEMS = [
  { level: 2, cat: 'trail', id: 'sparkle' }, { level: 3, cat: 'hat', id: 'beanie' }, { level: 4, cat: 'splat', id: 'confetti' },
  { level: 5, cat: 'gear', id: 'shovel' }, { level: 7, cat: 'super', id: 'ring' }, { level: 8, cat: 'hat', id: 'elf' },
  { level: 10, cat: 'gear', id: 'cannon' }, { level: 12, cat: 'super', id: 'angel' }, { level: 14, cat: 'ball', id: 'ice' },
  { level: 16, cat: 'trail', id: 'stars' }, { level: 18, cat: 'outfit', id: 'royal' }, { level: 20, cat: 'hat', id: 'crown' },
];
// Hand out what this level has earned (also for levels reached before this list existed). If you already bought it,
// you get candy canes for half its price instead. Returns what was new: [{ level, item, canes }].
export function claimLevelItems(level) {
  const upTo = Number(read(K.lvItems, 0)) || 0, own = read(K.owned, []) || [], out = [];
  if (level <= upTo) return out;
  for (const r of LEVEL_ITEMS) {
    if (r.level <= upTo || r.level > level) continue;
    const it = item(r.cat, r.id), key = `${r.cat}.${r.id}`;
    if (own.includes(key)) out.push({ level: r.level, item: it, canes: Math.round(it.price / 2) });
    else { own.push(key); out.push({ level: r.level, item: it, canes: 0 }); }
  }
  write(K.owned, own); write(K.lvItems, level);
  return out;
}
export const nextLevelItem = (level) => { const r = LEVEL_ITEMS.find((x) => x.level > level); return r ? { level: r.level, item: item(r.cat, r.id) } : null; };

// A random look for practice bots, so the field looks lively.
export function randomLoadout(rand = Math.random) {
  const pick = (cat) => { const list = ITEMS.filter((i) => i.cat === cat); return list[Math.floor(rand() * list.length)].id; };
  return { gear: 'hands', ball: pick('ball'), splat: pick('splat'), trail: pick('trail'), hat: pick('hat'), outfit: pick('outfit'), scarf: pick('scarf'), cape: pick('cape'), super: pick('super') };
}

// The game owner's unlock: opening the game once with ?owner=<code> unlocks every item on that browser.
// Only a fingerprint (SHA-256) of the code is kept here, not the code itself. This is a stand-in until player accounts exist.
const OWNER_HASH = 'c865ba7bb8af10af602905a27f96c7108d1189ff34d197833ada8c200ef40a10';
export async function tryOwnerCode(code) {
  if (!code) return false;
  const hex = sha256(code.trim());
  if (hex !== OWNER_HASH) return false;
  write(K.owner, true);
  return true;
}

// SHA-256 in plain JavaScript (works on any page, secure or not)
function sha256(str) {
  const K2 = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const bytes = [...new TextEncoder().encode(str)], l = bytes.length * 8;
  bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (l >>> (i * 8)) & 255);
  let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const r = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < bytes.length; o += 64) {
    const w = [];
    for (let i = 0; i < 16; i++) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) { const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K2[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H = H.map((v, i) => (v + [a, b, c, d, e, f, g, h][i]) | 0);
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
export const _sha256ForTests = sha256;
