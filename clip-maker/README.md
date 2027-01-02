# Clip maker
Turns a long video into short, tall clips, in the browser. It listens, picks the moments, follows the person talking, adds captions, and saves MP4 files. No server, nothing to install.

Use only videos you own or have permission to clip.

## How it works
- Listening and picking use each person's own free Groq key, kept in their browser. Only the sound and its words are sent, never the picture. Without a key, a slower listener runs on the device and simple rules pick the moments.
- Paid clips show "Paid partnership with ..." for the first 5 seconds.

## Make your own copy
Copy this folder, change `config.js`, and upload it to any web host. It must be opened from a web address; double-clicking `index.html` will not work. Never put a Groq key in these files.

## Files
`find.js` picks moments, `media.js` reads, listens and finds faces, `draw.js` draws a frame, `make.js` saves the MP4, `zip.js` packs several clips, `app.js` runs the page.

Tests: `node clip-maker/tests/find.test.mjs`

## Parts and licenses
Mediabunny (MPL-2.0), ONNX Runtime Web (MIT), Transformers.js (Apache-2.0, loaded only by the free listener), YuNet face finder (MIT), Archivo (OFL). See `licenses/`.
