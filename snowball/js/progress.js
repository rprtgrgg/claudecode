// Barkada Snowball Fight - reasons to come back: a daily gift, daily challenges, levels and achievements.
// Everything is earned by playing and shown up front: no random prizes, no countdown pressure, nothing to buy here.
// Saved in this browser like the candy canes (one object, so it can move to player accounts later).

export const DAILY_GIFTS = [20, 30, 40, 50, 60, 80, 150]; // day 1 to day 7 in a row, then it starts the week again

// Daily challenges: three a day (one easy, one medium, one harder), the same for everyone on the same date.
// stat: what counts. game: true means it must happen within one game.
const CHALLENGES = [
  { id: 'splat5', tier: 0, stat: 'splats', goal: 5, reward: 40, text: 'Splat 5 players' },
  { id: 'play3', tier: 0, stat: 'games', goal: 3, reward: 40, text: 'Finish 3 games' },
  { id: 'pu4', tier: 0, stat: 'powerUps', goal: 4, reward: 40, text: 'Grab 4 power-ups' },
  { id: 'head3', tier: 0, stat: 'heads', goal: 3, reward: 40, text: 'Hit 3 snowballs to the head' },
  { id: 'super2', tier: 0, stat: 'supers', goal: 2, reward: 40, text: 'Use your SUPER 2 times' },
  { id: 'double1', tier: 1, stat: 'doubles', goal: 1, reward: 60, text: 'Get a Double Splat (2 splats in 5 seconds)' },
  { id: 'stop2', tier: 1, stat: 'stops', goal: 2, reward: 70, text: 'End 2 splat streaks' },
  { id: 'win1', tier: 1, stat: 'wins', goal: 1, reward: 60, text: 'Win a game' },
  { id: 'splat12', tier: 1, stat: 'splats', goal: 12, reward: 70, text: 'Splat 12 players' },
  { id: 'game4', tier: 1, stat: 'splats', goal: 4, game: true, reward: 70, text: 'Splat 4 players in one game' },
  { id: 'pu10', tier: 1, stat: 'powerUps', goal: 10, reward: 60, text: 'Grab 10 power-ups' },
  { id: 'cap1', tier: 1, stat: 'caps', goal: 1, reward: 70, text: 'Bring home a flag in Capture the Flag' },
  { id: 'win3', tier: 2, stat: 'wins', goal: 3, reward: 120, text: 'Win 3 games' },
  { id: 'head10', tier: 2, stat: 'heads', goal: 10, reward: 100, text: 'Hit 10 snowballs to the head' },
  { id: 'game7', tier: 2, stat: 'splats', goal: 7, game: true, reward: 120, text: 'Splat 7 players in one game' },
  { id: 'splat25', tier: 2, stat: 'splats', goal: 25, reward: 120, text: 'Splat 25 players' },
];

// Achievements: one-time goals with a candy cane reward each.
export const ACHIEVEMENTS = [
  { id: 'first_splat', icon: '❄', name: 'First Splat', text: 'Splat someone', stat: 'splats', goal: 1, reward: 20 },
  { id: 'splats_50', icon: '🎯', name: 'Snowball Sniper', text: 'Splat 50 players', stat: 'splats', goal: 50, reward: 100 },
  { id: 'splats_250', icon: '🏔', name: 'Snow Legend', text: 'Splat 250 players', stat: 'splats', goal: 250, reward: 300 },
  { id: 'heads_10', icon: '😵', name: 'Face Full of Snow', text: '10 hits to the head', stat: 'heads', goal: 10, reward: 60 },
  { id: 'heads_50', icon: '👑', name: 'Headshot Hero', text: '50 hits to the head', stat: 'heads', goal: 50, reward: 200 },
  { id: 'first_win', icon: '🏆', name: 'First Win', text: 'Win a game', stat: 'wins', goal: 1, reward: 30 },
  { id: 'wins_10', icon: '🤝', name: 'Team Player', text: 'Win 10 games', stat: 'wins', goal: 10, reward: 120 },
  { id: 'wins_50', icon: '🥇', name: 'Champion', text: 'Win 50 games', stat: 'wins', goal: 50, reward: 400 },
  { id: 'games_10', icon: '☃', name: 'Regular', text: 'Finish 10 games', stat: 'games', goal: 10, reward: 60 },
  { id: 'pu_25', icon: '⚡', name: 'Power Hungry', text: 'Grab 25 power-ups', stat: 'powerUps', goal: 25, reward: 80 },
  { id: 'storm', icon: '🌨', name: 'Snowstorm', text: 'Splat 5 players in one game', stat: 'bestGame', goal: 5, reward: 80 },
  { id: 'giant', icon: '🗡', name: 'Giant Slayer', text: 'Splat the top scorer', stat: 'topSplats', goal: 1, reward: 40 },
  { id: 'tour', icon: '🗺', name: 'World Tour', text: 'Play a game on every map', stat: 'mapsPlayed', goal: 6, reward: 150 },
  { id: 'streak3', icon: '🔥', name: 'On a Roll', text: 'Open the daily gift 3 days in a row', stat: 'bestStreak', goal: 3, reward: 50 },
  { id: 'streak7', icon: '🌟', name: 'Snow Week', text: 'Open the daily gift 7 days in a row', stat: 'bestStreak', goal: 7, reward: 150 },
  { id: 'flags_5', icon: '🚩', name: 'Flag Runner', text: 'Bring home 5 flags', stat: 'caps', goal: 5, reward: 80 },
  { id: 'ffa_win', icon: '🎯', name: 'Last One Laughing', text: 'Win a Free for All', stat: 'ffaWins', goal: 1, reward: 60 },
  { id: 'wave_5', icon: '☃', name: 'Snow Guard', text: 'Reach wave 5 in Snowman Defense', stat: 'bestWave', goal: 5, reward: 80 },
  { id: 'wave_10', icon: '🛡', name: 'Snowman Hero', text: 'Beat all 10 waves', stat: 'defenseWins', goal: 1, reward: 250 },
  { id: 'double', icon: '✌', name: 'Double Splat', text: 'Splat 2 players within 5 seconds', stat: 'doubles', goal: 1, reward: 30 },
  { id: 'streak5', icon: '🚀', name: 'Unstoppable', text: '5 splats in a row without getting splatted', stat: 'streak5s', goal: 1, reward: 100 },
  { id: 'stopper', icon: '✋', name: 'Streak Stopper', text: 'End 5 splat streaks', stat: 'stops', goal: 5, reward: 80 },
  { id: 'super10', icon: '☄', name: 'Super Snow', text: 'Use your SUPER 10 times', stat: 'supers', goal: 10, reward: 80 },
  { id: 'bots5', icon: '🤖', name: 'Bot Boss', text: 'Beat the level 5 bots', stat: 'beatBots5', goal: 1, reward: 200 },
  { id: 'shopper', icon: '🛍', name: 'Shopper', text: 'Buy something in the Store', stat: 'bought', goal: 1, reward: 20 },
  { id: 'level10', icon: '⭐', name: 'Level 10', text: 'Reach level 10', stat: 'level', goal: 10, reward: 100 },
];

// Levels: experience (XP) from every game. Each level needs a little more than the last.
export const xpForLevel = (level) => 100 + (level - 1) * 50; // XP needed to go from this level to the next
export const levelReward = (level) => 20 + level * 5 + (level % 5 === 0 ? 100 : 0); // candy canes for reaching a level
export const XP = { played: 20, splat: 10, head: 5, powerUp: 3, win: 30, draw: 10 };

// local date as 2026-12-23, so the day changes at the player's own midnight
export function dayKey(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function daysBetween(a, b) { const t = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((t(b) - t(a)) / 86400000); }
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export function challengesFor(day) {
  const out = [], used = new Set();
  for (const tier of [0, 1, 2]) {
    const list = CHALLENGES.filter((c) => c.tier === tier && !used.has(c.stat));
    const c = list[hash(day + ':' + tier) % list.length];
    used.add(c.stat); out.push(c);
  }
  return out;
}

const KEY = 'bsnow_progress';
function fresh() { return { xp: 0, level: 1, stats: {}, maps: [], ach: [], gift: { last: '', streak: 0 }, day: '', ch: {} }; }

export function makeProgress(storage = globalThis.localStorage, now = () => new Date()) {
  const load = () => { try { return { ...fresh(), ...(JSON.parse(storage?.getItem(KEY)) || {}) }; } catch { return fresh(); } };
  const save = (s) => { try { storage?.setItem(KEY, JSON.stringify(s)); } catch {} };
  let game = null; // what happened in the game being played

  // start a new day's challenges when the date changes
  function today(s) {
    const d = dayKey(now());
    if (s.day !== d) { s.day = d; s.ch = {}; }
    return d;
  }
  function stat(s, k) {
    if (k === 'level') return s.level;
    if (k === 'mapsPlayed') return s.maps.length;
    if (k === 'bestStreak') return s.stats.bestStreak || 0;
    return s.stats[k] || 0;
  }
  // tick off anything just reached; returns the new rewards
  function settle(s, got) {
    for (const a of ACHIEVEMENTS) if (!s.ach.includes(a.id) && stat(s, a.stat) >= a.goal) { s.ach.push(a.id); got.push({ kind: 'achievement', ...a }); }
    const d = today(s);
    for (const c of challengesFor(d)) {
      const st = s.ch[c.id] || (s.ch[c.id] = { n: 0, done: false });
      if (!st.done && st.n >= c.goal) { st.done = true; got.push({ kind: 'challenge', ...c }); }
    }
    return got;
  }

  const api = {
    get state() { const s = load(); today(s); return s; },
    get level() { return load().level; },
    // daily gift
    gift() {
      const s = load(), d = dayKey(now());
      const can = s.gift.last !== d;
      const cont = s.gift.last && daysBetween(s.gift.last, d) === 1;
      const streak = can ? (cont ? s.gift.streak + 1 : 1) : s.gift.streak;
      const dayNo = ((streak - 1) % 7) + 1;
      return { can, day: dayNo, streak, reward: DAILY_GIFTS[dayNo - 1], next: DAILY_GIFTS[dayNo % 7] };
    },
    claimGift() {
      const g = api.gift();
      if (!g.can) return { canes: 0, got: [] };
      const s = load();
      s.gift = { last: dayKey(now()), streak: g.streak };
      s.stats.bestStreak = Math.max(s.stats.bestStreak || 0, g.streak);
      const got = settle(s, []);
      save(s);
      return { canes: g.reward + got.reduce((t, x) => t + x.reward, 0), day: g.day, reward: g.reward, got };
    },
    challenges() {
      const s = load(), d = today(s);
      return challengesFor(d).map((c) => ({ ...c, n: Math.min(c.goal, s.ch[c.id]?.n || 0), done: !!s.ch[c.id]?.done }));
    },
    achievements() { const s = load(); return ACHIEVEMENTS.map((a) => ({ ...a, n: Math.min(a.goal, stat(s, a.stat)), done: s.ach.includes(a.id) })); },
    // the closest goal not reached yet, to show after a game
    nextGoal() {
      const s = load();
      const left = ACHIEVEMENTS.filter((a) => !s.ach.includes(a.id)).map((a) => ({ ...a, n: stat(s, a.stat), frac: stat(s, a.stat) / a.goal })).filter((a) => a.stat !== 'bought');
      return left.sort((a, b) => b.frac - a.frac)[0] || null;
    },
    xpBar() { const s = load(); return { level: s.level, xp: s.xp, need: xpForLevel(s.level) }; },

    startGame(map) { game = { map, splats: 0, heads: 0, powerUps: 0, bestBefore: load().stats.bestGame || 0 }; },
    // practice bots: how good the other team is (1 to 5)
    get botLv() { return Math.max(1, Math.min(5, load().botLv || 2)); },
    // count something as it happens; returns challenges or achievements finished right now
    count(k, n = 1) {
      const s = load();
      today(s);
      s.stats[k] = (s.stats[k] || 0) + n;
      if (game && k in game) game[k] += n;
      for (const c of challengesFor(s.day)) {
        if (c.stat !== k) continue;
        const st = s.ch[c.id] || (s.ch[c.id] = { n: 0, done: false });
        if (st.done) continue;
        st.n = c.game ? Math.max(st.n, game ? game[k] : n) : st.n + n;
      }
      if (game && k === 'splats') s.stats.bestGame = Math.max(s.stats.bestGame || 0, game.splats);
      const got = settle(s, []);
      save(s);
      return got;
    },
    // the game is over: XP, levels and anything finished. Returns the summary for the end screen.
    endGame({ won = false, draw = false, map, mode = 'team', wave = 0, bots = false } = {}) {
      const g = game || { splats: 0, heads: 0, powerUps: 0, map };
      game = null;
      const s = load();
      today(s);
      s.stats.games = (s.stats.games || 0) + 1;
      if (won) s.stats.wins = (s.stats.wins || 0) + 1;
      if (won && mode === 'ffa') s.stats.ffaWins = (s.stats.ffaWins || 0) + 1;
      if (mode === 'defense') { s.stats.bestWave = Math.max(s.stats.bestWave || 0, wave); if (won) s.stats.defenseWins = (s.stats.defenseWins || 0) + 1; }
      // win and the practice bots get better, lose and they ease off
      let botLv = null;
      if (bots && mode !== 'defense') {
        const from = Math.max(1, Math.min(5, s.botLv || 2));
        if (won && from === 5) s.stats.beatBots5 = (s.stats.beatBots5 || 0) + 1;
        s.botLv = won ? Math.min(5, from + 1) : draw ? from : Math.max(1, from - 1);
        botLv = { from, to: s.botLv };
      }
      const record = g.bestBefore > 0 && g.splats > g.bestBefore ? g.splats : 0;
      const m = map || g.map;
      if (m && !s.maps.includes(m)) s.maps.push(m);
      for (const c of challengesFor(s.day)) {
        const st = s.ch[c.id] || (s.ch[c.id] = { n: 0, done: false });
        if (st.done) continue;
        if (c.stat === 'games') st.n += 1;
        if (c.stat === 'wins' && won) st.n += 1;
      }
      const xp = XP.played + g.splats * XP.splat + g.heads * XP.head + g.powerUps * XP.powerUp + (won ? XP.win : draw ? XP.draw : 0);
      const before = { level: s.level, xp: s.xp };
      s.xp += xp;
      const levels = [];
      while (s.xp >= xpForLevel(s.level)) { s.xp -= xpForLevel(s.level); s.level += 1; levels.push({ level: s.level, reward: levelReward(s.level) }); }
      const got = settle(s, []);
      save(s);
      const canes = levels.reduce((t, l) => t + l.reward, 0);
      return { xp, before, after: { level: s.level, xp: s.xp, need: xpForLevel(s.level) }, levels, got, canes, game: g, botLv, record };
    },
  };
  return api;
}
