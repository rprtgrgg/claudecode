# Barkada Snowball Fight

A browser snowball fight for phones (Android Chrome first) and computers. Two teams, Red and Blue, up to 5 a side:
friends join with a 4-letter code and pick a team in the waiting room, or practice 3 v 3 with 5 bots. Throw snowballs (hold THROW for a longer throw), duck behind snow walls, hold MAKE to
make more snowballs (you carry up to 5). A body hit takes 20 health, a head hit 35. At 0 you're splatted and come
back at a corner 3 seconds later. After 3 minutes, the team with more splats wins. No hits on your own team.

Controls: left side of the screen moves, right side looks around. Hold THROW to charge; while holding, slide the
same thumb on THROW (or drag the right side with the other thumb) to aim. The throw lands where the crosshair points
if it can reach. JUMP jumps (balls at your feet miss), SLIDE dashes low and fast in the stick's direction.
The view button switches between behind-your-player (default) and through-your-eyes.
On a computer: click the game once and the mouse aims (Esc frees it). WASD or arrows move, hold left click or F to
throw, Space jumps, Shift or Q slides, C ducks, hold E, R or right click to make snowballs, V changes the view.
The buttons show their keys, and the key list is at the bottom of the screen.

Version 2 (Dec 22): over-the-shoulder 3D view, animated players (`js/character.js`: walk, run, crouch, scoop,
jump, slide, wind-up and throw, flinch, fall), footprints and snow spray, aim while holding THROW, JUMP and SLIDE.

Version 3 (Dec 22): menu page with a character picker (5 characters), 5 v 5 team waiting room and team scores,
bigger hit effects (snow burst, puff ring, damage numbers, stars on head hits, snow stuck on players), a nicer arena
(sky, snow texture, cabins, a lit tree, string lights, lamps). `js/character.js` is now the stand-in while the
models load, and the fallback if they fail.

Version 4 (Dec 22): computer controls (mouse aim with a grabbed pointer, keys for every button, key labels),
your team in green (outline, ring, name tag, arrow over their heads) and the other team in red, a red arrow on the
side a hit came from, red screen edges that darken as hits keep coming, and a short dizzy wobble.

Version 5 (Dec 22): power-ups. The host puts one on a free spot (superseded by version 6);
walk over one to take it. Snow Sack (carry 10 snowballs), Ice Blast (double damage), Speed Boots (run 45% faster),
Snow Shield (blocks 60 damage), each for 15 s, and Hot Cocoa (full health). A splat loses them. The phone that moves a
player decides its pickup and tells everyone; double damage travels with the snowball; the victim's phone applies the
shield. Bots walk to power-ups close by.

Version 6 (Dec 22): power-ups come 2 at a time at random open places (every 9 s from 6 s in, at most 6 on the field).
The first player splatted in a match drops a random power-up where they fell, and so does anyone who had the most
splats when they get splatted. The host decides the drops and tells everyone.

Version 8 (Dec 22): an owner link (?owner=code; only a SHA-256 of the code is in the source) unlocks every Store item
on that browser; your own ring is green; two original characters made in code for this game (Pip the Snow Kid, Yuki
the Yeti: shapes on the shared skeleton, so every move works); gear moves: the blaster aims and kicks back with a puff
at the muzzle, the slingshot band stretches and snaps, scarf ends and hats sway.

Version 7 (Dec 22): candy canes, a store, character maker and 6 maps.
- Candy canes (game currency, earn-only for now): splat 5, first splat of the game 10, splatting the top scorer 10,
  power-up 2, finishing 10, winning 20 (tie 8). New players get 100. Kept in this browser's localStorage (`js/store.js`,
  `wallet`), behind one small object so it can later move to player accounts on a server. `#buyCanes` in index.html is
  the empty spot for a future "get more candy canes" button.
- Store: gear (hands, slingshot, snowball blaster), snowball looks, splat effects, trails, hats, outfit colours, scarves,
  capes. Gear has trade-offs (`GEAR` in rules.js): slingshot 14-27 m/s but 560 ms reload; blaster fixed 25 m/s,
  230 ms reload, 75% damage. Looks travel with each player (`ld` in hello/room/start/p) and each snowball.
- Maps (`MAPS` in world.js): Snow Fort Park, Frozen Lake, Pine Forest, Snow Village, Night Castle, Candy Cane Lane,
  plus Random and "Play them all". The host picks; the start message carries the map to everyone.

Version 9 (Dec 23):
- Throwing: snowballs fly straight to the crosshair (`aimStraight` in world.js); holding longer throws faster and
  farther (`GEAR[*].speed` and `.range`); past its range a ball starts to drop (`v.fl` = seconds of straight flight,
  carried in the throw message). The aim dots show the same path.
- Splat reward: splatting someone fills the thrower's health and snowballs (applied by the thrower's own phone).
- Modes (`MODES` in rules.js), picked next to the map: Team Splat; Free for All (everyone is a foe, `foes()`, first to
  5/10/15/20); Capture the Flag (flag at each fort, the host referees take/return/score with `flagReq`/`flag`, a dropped
  flag goes home after 20 s, first to 3); Snowman Defense (10 waves of bots attack a big snowman, `setExtras` adds it to
  the map; the host spawns waves, decides snowman damage, and in a game with friends shares its bots with `bp`).
- Slingshot: held like a real one, frame in the front hand with the arm straight out, the other hand draws the pouch
  back to the cheek, then lets go; the pouch shoots through the fork and the bands flap. Camera eases out over the
  shoulder while you draw. First-person view shows the frame and the draw too.
- Pine Forest thinned to small groves (about 30% of lines across the field are clear now, like Snow Fort Park).
- Goals (`js/progress.js`, saved in this browser): daily gift (20 to 150 over 7 days in a row), 3 daily challenges,
  levels from XP, 21 badges, all paying candy canes; the end screen shows XP, level-ups, what was finished and the next
  goal, with Play again always on screen. Nothing random to buy, no countdown pressure.

Version 10 (Dec 23):
- Damage: 3 body hits splat (34 each, `SNOW.body`), 2 in Capture the Flag (50, `HITS.ctf`). A head hit is one and a
  half (51, or 75 in the flag mode), so 2 head hits always splat. Double damage: 2 hits (1 in the flag mode). The
  shield blocks one body hit. The blaster still does 75% (4 hits, 3 in the flag mode) because it fires fast. Holding
  THROW longer changes speed and range, not damage.
- Music made in code (`js/music.js`, Web Audio): a calm song in the menus, a fast one with drums, bass and sleigh
  bells in games, a bit faster and busier in the last 30 s (or the last waves / a nearly melted snowman). The 🎵 button
  (or M) cycles on, loud, off; 🔊 is the sound effects. It pauses when the tab is hidden.

Version 11 (Dec 23):
- The Barkada crew: 5 new characters made fully in code (`js/crew.js`), low-poly chibi style with big layered eyes,
  outlines and soft shapes: Migs (spiky hair, orange puffer), Lia (swinging ponytail, earmuffs), Jojo (glasses, own
  beanie with a bouncing pompom), Bea (twin braids, long purple coat) and Kuya Ben (backwards cap, plaid jacket).
  Their parts hang on the same skeleton as the others, so every move, gear pose and hit reaction works. Hair, braids
  and pompoms swing with simple physics (`stepChains`), coat hems and capes sway (`stepSwings`). Migs is the default.
- Store hats hide their hair only when the hat covers the head (antlers and the crown sit on the hair). A Store cape
  is made in code for these characters (`codeCape`), shown only when a coloured cape is picked.
- Try before you buy: in the Store, "Try on" (or tapping a card) puts the item on your character, who turns slowly.
  Gear, snowballs, splats and trails ("Try it") play a little throw with the item. Buying is a separate button, and
  leaving the Store puts your own look back. Tests: `tests/browser/tryon.mjs`.

Version 12 (Dec 25): fixes, and more reasons to play one more game. Everything is earned by playing and shown up front.
- Fixed: the snowman in Snowman Defense was invisible. `rules.js` and `bots.js` loaded their own copy of `world.js` because
  their imports had no `?v=`. Now every import has it, and a test fails if one is missing or has another number.
- Fixed: when the host left, the others got stuck at 0:00. Now `bye` (left on purpose) or 9 s of silence makes the first
  of the others (by id) the host (`claim`, with a `term` that goes up each time; a returning old host steps down). The
  attackers in Snowman Defense move to the new host's phone. A flag carrier who leaves gives the flag back, and a game with
  one player left ends.
- Play again together: the host brings everyone back to the same room (`again`), so nobody types the code again.
- SUPER (`SUPERS`, `useSuper`): fills by hitting, getting hit and slowly by itself (0.6 a second, so everyone gets one).
  Mega Snowball (free, bursts 4.2 m wide), Blizzard Ring (14 ways), Snow Angel (health and shield for you and teammates
  within 7 m). Button on the phone, X or G on a computer.
- New gear: Snow Shovel (4 snowballs, strong close, weak far), Candy Cannon (bursts where it lands: `splash` in `GEAR`, `burst()`;
  walls protect, own team never hurt).
- New power-ups: Triple Throw, Giant Snowballs, Deep Freeze (half speed for 2.5 s), Super Star (fills the SUPER).
- Rules: splats count double in the last 30 s of Team Splat (`frenzy`, points in `pts`, splats still in `kos`); double and
  triple splats within 5 s; a flame from 3 splats in a row, and a reward for ending one. Snowman Defense: a giant yeti in
  waves 5 and 10, and the snowman gets some snow back after each wave.
- Practice bots have 5 levels (`BOT_LEVELS`), shown before each game: up after a win, down after a loss. From level 3 they
  use their SUPER.
- Level rewards (`LEVEL_ITEMS` in store.js): 12 free items up to level 20, listed in Goals. Already bought it? Half the price back.
- Names from other players are shown as plain text only, and cut to 16 letters.
- Tests: `tests/v12.test.mjs`, `tests/browser/v12.mjs`, `tests/browser/v12two.mjs`.

## Credits and licences
- three.js (MIT), mqtt.js (MIT), Baloo 2 font (SIL Open Font License): all fine for a commercial game.
- Sounds, music, the Barkada crew characters and all map pieces, hats, gear and effects are made in code for this game.
- The free public relay servers (EMQX, HiveMQ) are meant for testing; a published game needs its own server.
- Characters and animations: KayKit Adventurers by Kay Lousberg (kaylousberg.com), CC0 (free to use, no credit
  needed, given anyway). Trimmed for phones: weapons removed, one shared `models/moves.glb` for the animations.

## Files
- `js/characters.js` loads the 5 characters, adds team scarves and a snowball in the hand, plays their animations
- `js/world.js` arena layout, walking into walls, snowball flight and hits (plain math, tested in Node)
- `js/rules.js` the match: joining, starting, throws, hits, splats, coming back, the end (tested in Node)
- `js/bots.js` bots (they also play the flag and defense modes)
- `js/progress.js` daily gift, challenges, levels and badges
- `js/net.js` the free public relay for games with friends (same as Barkada Blast's, its own topic)
- `js/main.js` 3D scene (three.js), controls, screen, sounds (made in code)

## Tests
- `node --test tests/*.test.mjs` rules and arena
- `tests/browser/*.mjs` real-browser tests (headless Chrome with software 3D): practice, controls, two players on teams, pictures.
  They need puppeteer-core and a local three.js copy; set CHROME, THREE_DIR and SHOTS (see `lib.mjs`).

## How fairness works
Each phone decides hits on its own player (and on its bots in practice) and tells everyone. If the thrower's phone
says a ball landed before the victim's phone has checked it, the victim's phone finishes checking first.

All models are made in code from simple shapes; no outside art. Test names only in tests.
