# Barkada Blast (v0.1)

A browser AR shooter: the phone camera is the background, the motion sensor aims, drones attack from all around.
Solo, or a squad of friends in the same place joined by a 4-letter room code.

- `index.html`, `style.css`, `js/main.js`: phone side (camera, sensors, three.js drawing, buttons, sound)
- `js/session.js`, `js/core.js`: game rules, no browser APIs
- `js/net.js`: rooms over a free public MQTT relay (broker.emqx.io, fallback broker.hivemq.com); solo uses a loopback
- Tests: `node --test tests/game.test.mjs`
- Smoke tests (`tests/smoke/`): copy the game to `<dir>/game`, put these files in `<dir>`, `npm i jsdom@25 three@0.170.0`, run `node harness.mjs` and `node harness2.mjs`

Must be served over https (camera needs a secure page). Any static host works.

## Credits
- Rifle model: "Assault Rifle" from the Ultimate Guns Pack by Quaternius (https://quaternius.com), CC0 1.0 public domain.
  Kept unchanged in `models/rifle.glb`; the game splits off the magazine and repaints it at load time.
- Person finder and body-part finder: Google MediaPipe models (`models/efficientdet_lite0.tflite`, `models/pose_landmarker_lite.task`), Apache 2.0.

## Damage (version 16)
Each player starts with 1000 health. Head 250, body 100, legs 70, arms 60, feet 40.
The body part comes from the pose finder; if it hasn't loaded or can't see the body, it's guessed from where the crosshair sits in the person box.
