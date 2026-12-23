# Talking Head Auto Editor (browser version)

Drop in a talking-head clip and it makes a finished short: cuts long pauses and "um"s, keeps your face
framed with punch-in zooms, adds word-by-word captions (Taglish, English or Tagalog), pop-up words for
numbers and strong words, a title, a name tag, an end card, sound effects, a levelled voice, and saves an MP4.
Everything runs in the browser (Chrome or Edge on a computer). The video is never uploaded.

## How it works

| Step | How | File |
|---|---|---|
| Open the video, read frames and sound | mediabunny (MPL-2.0), WebCodecs | `src/media.ts` |
| Find speech | loudness voice finder | `src/vad.ts` |
| Captions | Whisper in the browser via transformers.js (Apache-2.0), models from Hugging Face on first use, then kept by the browser. Taglish is decoded as Tagalog (keeps English words in English). Optional Groq/OpenAI key | `src/transcribe.ts` |
| Face | MediaPipe pose landmarker lite (Apache-2.0) | `src/face.ts` |
| The edit (cuts, zooms, captions, pop-ups, sound effects) | own code | `src/edit.ts` |
| Drawing frames and graphics | canvas | `src/render.ts` |
| Sound (voice clean-up, levelling to about -14.5 LUFS, sound effects) | Web Audio | `src/audio.ts`, `src/loudness.ts` |
| Saving the MP4 (H.264 + AAC) | mediabunny + @mediabunny/aac-encoder (MPL-2.0) | `src/export.ts` |

Caption model order: whisper-large-v3-turbo (word timings, then segment timings), then whisper-small, then base.
Graphics card (WebGPU) first, then processor (WASM).

Font: Montserrat (SIL Open Font License), bundled.

## Build and test

```
npm install
V=1 node build.mjs dist        # static site in dist/
npx esbuild tests/logic.test.ts --bundle --platform=node --format=esm --outfile=/tmp/t.mjs --external:@huggingface/transformers && node --test /tmp/t.mjs
```
`window.__ve` exposes hooks for automated browser tests (`analyze({ testWords })`, `exportBlob()`, `frameAt(t)`).
`models/pose_landmarker_lite.task` comes from MediaPipe (Apache-2.0).
