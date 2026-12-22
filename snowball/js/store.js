// Barkada Snowball Fight - candy canes and the store.
// Candy canes are only for this game: you earn them by playing, and spend them on gear and looks.
// Everything is kept in this browser (no accounts), so it stays on this phone or computer.

import { LOADOUT_DEFAULT, LOADOUT_KEYS } from './rules.js?v=7';

export const CATEGORIES = [
  { id: 'gear', name: 'Gear', text: 'What you throw with' },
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
export const EARN = { splat: 5, firstSplat: 10, topSplat: 10, powerUp: 2, played: 10, win: 20, draw: 8 };
export const START_GIFT = 100;

const K = { canes: 'bsnow_canes', owned: 'bsnow_owned', equip: 'bsnow_equip', total: 'bsnow_canes_total' };
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export const wallet = {
  get canes() {
    let c = read(K.canes, null);
    if (c === null) { c = START_GIFT; write(K.canes, c); } // a welcome gift on the first visit
    return Math.max(0, Math.floor(Number(c) || 0));
  },
  add(n) { const c = this.canes + Math.max(0, Math.floor(n)); write(K.canes, c); write(K.total, (read(K.total, 0) || 0) + n); return c; },
  owned(cat, id) { return item(cat, id)?.price === 0 || (read(K.owned, []) || []).includes(`${cat}.${id}`); },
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

// A random look for practice bots, so the field looks lively.
export function randomLoadout(rand = Math.random) {
  const pick = (cat) => { const list = ITEMS.filter((i) => i.cat === cat); return list[Math.floor(rand() * list.length)].id; };
  return { gear: 'hands', ball: pick('ball'), splat: pick('splat'), trail: pick('trail'), hat: pick('hat'), outfit: pick('outfit'), scarf: pick('scarf'), cape: pick('cape') };
}
