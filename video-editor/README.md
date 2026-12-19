# AI Video Editor (working title) — v0.1

A desktop app for Windows and macOS. Drop in videos and it builds a first cut: it finds scenes,
transcribes speech, removes dead air, has Claude pick the best parts, applies a colour preset,
adds music cut to the beat with ducking under speech, and opens the result on an editable
timeline before export.

```
 React UI (timeline, preview, inspector)            app/src
        │  Tauri commands / events
 Tauri 2 native shell (Rust)                         app/src-tauri
        │  spawns child processes, JSON lines on stdout
 Python analysis engine ("sidecar")                  sidecar/engine
        │  runs as separate executables
 FFmpeg + ffprobe, LGPL build                        app/src-tauri/binaries (downloaded)
```

| Step | Tool | Where |
|---|---|---|
| Scene detection | PySceneDetect `ContentDetector` (BSD-3) | `sidecar/engine/scenes.py` |
| Speech to text | faster-whisper (MIT), Whisper weights (MIT) | `transcribe.py` |
| Dead-air cutting | auto-editor's loudness method, re-implemented (Unlicense) | `silence.py` |
| Picking the best parts | Claude API (`claude-opus-5-5`), offline heuristic fallback | `picker.py` |
| Colour presets | FFmpeg `lut3d` with our own `.cube` files | `render.py`, `assets/luts` |
| Music, beat sync, ducking | librosa (ISC) beats; FFmpeg `sidechaincompress` | `beats.py`, `timeline.py`, `render.py` |
| Timeline | @xzdarcy/react-timeline-editor (MIT) | `app/src/components/TimelinePanel.tsx` |

## What works in v0.1

- Import by drag and drop or file picker (media is never copied or uploaded).
- **Style presets** (Cinematic, Storytelling, Upbeat, Travel, Vlog, Tutorial) drive the auto-edit:
  see below.
- **Auto-edit** builds a draft from a target length, an optional style brief and the settings.
  Analysis is cached per file, so a second run with new settings is fast.
- Timeline: select, trim either edge, drag to reorder (one magnetic video track), split at the
  playhead (S), delete, undo/redo, beat markers from the music. Autosaves.
- Preview plays the cut with an approximation of the colour preset and the music.
- Transitions (dissolve, dip to black/white, slide, wipe) for every cut or per clip.
- Export renders the timeline with FFmpeg: 1080p/vertical/square presets, LUT, transitions,
  music with ducking and fades, H.264 + AAC MP4.
- **Polish** (Inspector, all offline, no Claude needed):
  - **Captions:** word-by-word captions from the transcript, the spoken word highlighted, burned in
    on export (FFmpeg/libass) and shown in the preview. Uses a bold font already on the computer
    (Arial/Segoe UI on Windows), so no font is bundled.
  - **Zooms:** punch-ins on jump cuts (alternating, so a talking head doesn't jump) and slow push-ins
    on new shots, aimed at the biggest face (OpenCV YuNet) or the centre. Off/subtle/punchy, and per
    clip in the clip panel.
  - **Tighten speech:** Whisper word timings find "um"s, repeated words and long pauses inside a
    take; they are cut out between words (natural or tight), so the clip plays as several parts.
  - **Title card:** the typed title, else the project name, else a tidy file name (camera names
    like IMG_1234 are skipped), boxed at the top for the first ~3 s.
  - **Sound levelling:** speech is normalised to -16 LUFS (FFmpeg loudnorm) before the music mix.
  - Defaults lean punchy (tight pause cuts, punchy zooms, captions, title, cold open on the
    strongest line); Tutorial, Cinematic and Travel keep filmed order.
- **Motion graphics** (`graphics.py`, offline): drawn by libass from the same ASS script as the
  captions (animation tags, vector shapes) plus FFmpeg grain/letterbox, so nothing extra ships.
  Four looks, picked by the style or in the Inspector:
  - *Film* (Cinematic, Travel), modelled on short-film and travel-film references: a centred serif
    title whose letter spacing slowly opens, an optional second line, an end title, 2.39:1
    letterbox, film grain, Night Film / Travel Film grades, hard cuts on the bar or every 2 beats.
  - *Clean* (Storytelling, Tutorial): title with an accent line, name and step labels on a dark
    box, numbers called out, a calm end card.
  - *Bold* (Upbeat, Vlog, default): title that pops in on a gold box, sliding name/step labels,
    numbers and strong words that pop up on a star burst, bouncy upper-case captions, a "Thanks for
    watching" end card.
  - *Sound effects* (`sfx.py`): whooshes into punch-ins and new shots, pops on pop-up words and
    labels, a hit under the title and a riser into the end card, all made by the app's own code
    (no sound files) and mixed under the voice. Auto / subtle / punchy / off.
  - *Speech models ship with the app*: `scripts/fetch_whisper.py` puts Whisper "large-v3-turbo"
    (8-bit, the default; 91-94% of words right on Tagalog/English test speech) and "base" (the
    fallback for PCs that can't load it) into `assets/models/` at build time, so captions work
    offline from the first run. See `docs/speech-accuracy.md`.
  - *Caption language*: Auto / Taglish / Tagalog / English. Taglish is decoded as Tagalog, which
    keeps the English words in English; Auto switches to that when it hears likely Taglish.
  - *Fix captions*: click any caption word (in the list under the player, or on the preview) to
    correct it; corrections (`project.wordFixes`) are used by the preview and the export.
  - *Explainer* (Explainer style; `explainer.py`), modelled on dark animated explainer reels: the
    clip plays on a rounded card floating over a near-black canvas with a dot grid and stacked
    cards behind it, tilted and slowly drifting with a soft shadow, sliding in again on every new
    shot (so no hard cuts). Captions come as 1-3 word phrases in thin light grey in the upper third,
    the key word of each (a number, a strong word, else the longest real word) in bold white inside
    a blue selection box with corner handles. A "2/5" counter with dots appears when the speech
    counts steps ("Step 1", "First", "Next"…). It opens on the title with an isometric 3D block
    before the card slides in, and ends on a checklist card whose items (the steps, else the
    strongest sentences) tick green one by one. The card uses LGPL filters only (crop, alphamerge,
    rotate, overlay with time expressions); FFmpeg's `perspective` filter is GPL, so the tilt is 2D
    with a shadow rather than true 3D. The canvas, card mask and shadow are PNGs made with OpenCV.
  The auto-edit places name labels ("I'm Sam Tester…"), step labels ("Step 2, …") and pop-ups
  from the transcript, anchored to clips so they follow reordering. The preview approximates them.
- **Auto-edit summary:** after each run the app lists what it did ("Removed 7 'um's, 2 repeated
  takes… Added 9 zooms… Captions: 84 words") and any problem, such as speech recognition failing
  (no model download), so a plain-looking edit always says why. A failed transcription is retried
  on the next run instead of being cached.

## Style presets

Defined in `assets/styles.json` (edit it to tune or add styles; no code changes needed). Picking a
style fills in ordinary settings the user can then change. Its `picking` block also steers which
clips the auto-edit chooses.

| Style | Pacing (clip length) | Cuts | Picks | Look | Music | Transition |
|---|---|---|---|---|---|---|
| Talking head (default) | 1–10 s, 9:16 | free | hook first, clearest takes, no pauses or "um"s | Natural, face kept in frame | chill, very low | hard cuts, whooshes and pops |
| Cinematic | 2.5–7 s | on the bar | visuals, one per shot | Teal & Orange | cinematic | 0.8 s dissolve, fade ends |
| Storytelling | 2–15 s | free | complete thoughts, in order | Natural | calm, low | 0.35 s dissolve |
| Upbeat | 0.8–3 s | every beat | energy, best moment first | Punchy | upbeat, loud | hard cuts |
| Travel | 1.5–4 s | every 2 beats | scenery, one per shot | Warm | bright | 0.35 s slide |
| Vlog | 1–10 s | free | personality, tight jump cuts | Natural | chill, low | hard cuts |
| Tutorial | 2–20 s | free | every step, never reordered | Natural | very quiet | hard cuts |
| Explainer | 1.5–12 s | free | every point, in order | Natural, dark canvas | chill, quiet | card slides in per shot |

How each part is driven:
- **Pacing:** candidate segments are split to the style's min/max length, preferring sentence ends.
- **Clip picking:** Claude gets the style's brief plus its pacing. The user's own brief wins if the
  two disagree. The offline picker uses the style's weights (speech, energy, visuals), a per-shot
  limit for variety, and the ordering (filmed order, or best moment first).
- **Offline picker reads the transcript** (`story.py`, no key, no internet): it keeps only the best
  take of a repeated line, drops false starts, "sorry, let me start again" and throat-clearing,
  keeps a sentence that spans two pieces together, ends on a sign-off ("thanks for watching") and
  opens on the strongest line (Upbeat; Vlog as a teaser via `coldOpen`, with a question's answer
  kept next to it). Tutorial and the other filmed-order styles are never reordered otherwise.
- **Beat grid:** cuts snap to every beat, every 2 beats, or every bar.
- **Colour, music and transitions:** set from the style. Music is chosen by mood tag.

Transitions are centred on the cut and borrow a few frames of source beyond each edit point, so
they never change the timeline's length or move a beat-synced cut. Where there are no spare frames
they shrink, down to a hard cut. The in-app preview approximates them; export renders them exactly.

Only transcript text and timings go to Claude, never video or audio. With no API key, or offline,
a heuristic picker is used and the app says so.

## Developer setup

Needs Python 3.11+, Node 20+, Rust (stable) and the [Tauri 2 prerequisites](https://tauri.app/start/prerequisites/).

```bash
# 1. Engine
cd sidecar
python -m venv .venv
.venv/bin/python scripts/install_deps.py --dev        # Windows: .venv\Scripts\python
cd ..

# 2. LGPL FFmpeg next to the app (Windows/Linux download; macOS builds from source)
sidecar/.venv/bin/python scripts/fetch_ffmpeg.py
#   macOS: scripts/build_ffmpeg_macos.sh
#   quick local try with your system FFmpeg instead: scripts/fetch_ffmpeg.py --dev-system

# 3. Presets and placeholder music (already committed; rerun to regenerate)
sidecar/.venv/bin/python scripts/make_assets.py

# 4. App
cd app
npm install
npm run app:dev           # opens the desktop window
npm run dev               # UI only in a browser, with a mock engine (no Rust/Python needed)
```

Add your Anthropic API key in the app under **Settings** (or set `ANTHROPIC_API_KEY`).
Whisper models download from Hugging Face on first use into the app's data folder.

### Tests

```bash
cd sidecar && .venv/bin/python -m pytest          # engine: 27 tests incl. real FFmpeg renders
cd app && npm test                                 # timeline editing logic
sidecar/.venv/bin/python scripts/license_check.py  # licence gate (see below)
# Live Claude check (needs ANTHROPIC_API_KEY; test data only, costs a few cents):
cd sidecar && .venv/bin/python scripts/live_claude_check.py --autoedit
```

Engine on the command line, handy for debugging:

```bash
cd sidecar
.venv/bin/python -m engine doctor
.venv/bin/python -m engine autoedit --project path/to/project.json
.venv/bin/python -m engine render --project path/to/project.json --out out.mp4
```

### Windows test installer (GitHub Actions)

`.github/workflows/video-editor-windows.yml` builds an unsigned NSIS installer on a Windows
runner on every push to this branch that touches `video-editor/` (or by hand from the Actions
tab). It builds the engine with Nuitka, fetches LGPL FFmpeg, runs
`sidecar/scripts/smoke_engine.py` (offline auto-edit + render of synthetic test footage with the
built `engine.exe`), then packages the app. Download it from the run's **Artifacts** section
("AI-Video-Editor-Windows"). Unsigned, so SmartScreen warns on first run.

### Release build (manual steps)

1. On each target OS: `sidecar/.venv/bin/python -m pip install nuitka` then
   `sidecar/.venv/bin/python sidecar/scripts/build_engine.py` (writes `app/src-tauri/resources/engine/`).
2. FFmpeg for that OS via step 2 above.
3. `sidecar/.venv/bin/python scripts/license_check.py --write` (refreshes `LICENSES/THIRD_PARTY_NOTICES.md`; fails on anything forbidden).
4. `cd app && npm run app:build`.
5. Sign and notarise (macOS: sign the engine folder and FFmpeg binaries too; Windows: Authenticode).

## Licensing decisions

Rule: only MIT, BSD, ISC, Apache-2.0 or Unlicense code goes into the app; FFmpeg (LGPL) ships as
separate, unmodified executables with its licence and a note on where to get the source;
no GPL/AGPL code and no non-commercial models. `scripts/license_check.py` enforces this over the
Python engine, npm packages, Rust crates and the FFmpeg build configuration.

What that meant in practice:

- **Clypra was not forked.** It is MIT, but it ships a GPL FFmpeg build (x264/x265) and is very
  young; it was used only as a reference for the Tauri layout. All code here is new.
- **auto-editor is not bundled.** Its code is Unlicense, but its released binaries statically link
  a GPL FFmpeg (x264/x265). Its loudness-threshold method is re-implemented in `silence.py`. If a
  user installs auto-editor themselves, Settings can point to it and the engine will use it.
- **PyAV, soxr and soundfile are excluded.** PyAV wheels bundle GPL x264/x265, soxr is LGPL, and
  soundfile bundles LGPL libsndfile. faster-whisper and librosa are installed without them; all
  audio is decoded by the FFmpeg executable, and `sidecar/shims/` holds stand-ins that fail
  clearly if one of those code paths is ever reached. `opencv-python-headless` is used instead of
  `opencv-python` (which bundles Qt).
- **H.264 encoding** uses hardware encoders (VideoToolbox, NVENC, QSV, AMF, Media Foundation) or
  Cisco's OpenH264, never x264. Note: H.264/AAC patent licensing is a separate business question
  from copyright licences — check it before selling.
- Items listed for review (MPL-2.0 `certifi`/`tqdm`/`cssparser`, Unicode-3.0 ICU data, PSF Python)
  are allowed for use as unmodified components; their notices are in the generated file.
- **Face finder for zooms:** OpenCV 5 dropped the Haar cascades, so the engine carries the YuNet
  model (`sidecar/engine/data/`, MIT, licence file alongside) from opencv_zoo.
- **Caption fonts are not bundled** (free UI fonts are mostly OFL); the OS's own bold font is used.
- LUTs and music are made by `scripts/make_assets.py` and are ours. The four music tracks are
  synthesised placeholders to be replaced with licensed music before launch.

## Known gaps / next steps

- Release pipeline untested: Nuitka engine build, signed installers, notarisation.
- Verified on Linux only. The native window was compiled but not opened here; the UI was tested
  in a browser with the mock engine, and the engine with real FFmpeg renders.
- Claude picking was tested with a mocked client, not a live call; Whisper with a real model was not
  run (no Hugging Face access in the build environment).
- API key is stored in plain JSON in the app config folder; move it to the OS keychain, or better,
  route Claude calls through your own backend so you can meter usage and keep the key off users' machines.
- Preview applies colour with CSS approximations; export uses the real LUT.
- Linux needs GStreamer plugins for in-app video preview (WebKitGTK).
- Product name and bundle identifier (`com.example.aivideoeditor`) are placeholders.
