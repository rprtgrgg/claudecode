# Barkada Snowball Fight

A browser snowball fight for phones (Android Chrome first) and computers. Up to 4 friends join with a 4-letter code,
or practice against 3 bots. Throw snowballs (hold THROW for a longer throw), duck behind snow walls, hold MAKE to
make more snowballs (you carry up to 5). A body hit takes 20 health, a head hit 35. At 0 you're splatted and come
back at a corner 3 seconds later. After 3 minutes, most splats wins.

Controls: left side of the screen moves, right side looks around. Hold THROW to charge; while holding, slide the
same thumb on THROW (or drag the right side with the other thumb) to aim. The throw lands where the crosshair points
if it can reach. JUMP jumps (balls at your feet miss), SLIDE dashes low and fast in the stick's direction.
The view button switches between behind-your-player (default) and through-your-eyes.
On a computer: WASD to move, drag to look (double-click to lock the mouse), click or F to throw, Space to jump,
Shift or Q to slide, R to make snowballs, C to duck, V to change view.

Version 2 (Dec 22): over-the-shoulder 3D view, animated players (`js/character.js`: walk, run, crouch, scoop,
jump, slide, wind-up and throw, flinch, fall), footprints and snow spray, aim while holding THROW, JUMP and SLIDE.

## Files
- `js/world.js` arena layout, walking into walls, snowball flight and hits (plain math, tested in Node)
- `js/rules.js` the match: joining, starting, throws, hits, splats, coming back, the end (tested in Node)
- `js/bots.js` practice bots
- `js/net.js` the free public relay for games with friends (same as Barkada Blast's, its own topic)
- `js/main.js` 3D scene (three.js), controls, screen, sounds (made in code)

## Tests
- `node --test tests/*.test.mjs` rules and arena
- `tests/browser/*.mjs` real-browser tests (headless Chrome with software 3D): practice, two players, a close-up picture.
  They need puppeteer-core and a local three.js copy; see `lib.mjs`.

## How fairness works
Each phone decides hits on its own player (and on its bots in practice) and tells everyone. If the thrower's phone
says a ball landed before the victim's phone has checked it, the victim's phone finishes checking first.

All models are made in code from simple shapes; no outside art. Test names only in tests.
