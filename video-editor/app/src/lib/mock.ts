// Browser-only stand-in for the native shell (npm run dev without Tauri).
// It fakes the engine with a believable draft so the UI can be built and tested.
// Optional demo media: put files in public/demo/ (git-ignored) named in DEMO_FILES.

import type { Bridge, EngineRun } from "./bridge";
import stylesFile from "../../../assets/styles.json";
import { setAllTransitions } from "./styles";
import type { AppSettings, Clip, EngineEvent, Manifest, Project, StylePreset } from "./types";

const DEMO_FILES = ["interview.mp4", "broll.mp4"];

const manifest: Manifest = {
  luts: [
    { id: "natural", name: "Natural", description: "Gentle contrast and a touch of colour", path: "" },
    { id: "warm", name: "Warm", description: "Golden-hour warmth", path: "" },
    { id: "cool", name: "Cool", description: "Crisp blue tint", path: "" },
    { id: "teal-orange", name: "Teal & Orange", description: "Cinematic teal shadows, warm skin tones", path: "" },
    { id: "punchy", name: "Punchy", description: "Bold colour and contrast for social video", path: "" },
    { id: "film-fade", name: "Film Fade", description: "Lifted blacks, soft highlights, muted colour", path: "" },
    { id: "mono", name: "Mono", description: "Contrasty black and white", path: "" },
  ],
  music: [
    { id: "placeholder-upbeat", name: "Placeholder: Upbeat (120 BPM)", path: "/demo/placeholder-upbeat.m4a", bpm: 120, duration: 32, loop: true, moods: ["upbeat", "energetic"], license: "placeholder" },
    { id: "placeholder-chill", name: "Placeholder: Chill (90 BPM)", path: "/demo/placeholder-chill.m4a", bpm: 90, duration: 32, loop: true, moods: ["chill", "calm", "story"], license: "placeholder" },
    { id: "placeholder-cinematic", name: "Placeholder: Cinematic (72 BPM)", path: "/demo/placeholder-cinematic.m4a", bpm: 72, duration: 26.7, loop: true, moods: ["cinematic", "dramatic"], license: "placeholder" },
    { id: "placeholder-bright", name: "Placeholder: Bright (104 BPM)", path: "/demo/placeholder-bright.m4a", bpm: 104, duration: 36.9, loop: true, moods: ["travel", "bright", "happy"], license: "placeholder" },
  ],
  styles: stylesFile.styles as StylePreset[], // the real presets, so the demo can't drift
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let settings: AppSettings = { anthropicApiKey: "", claudeModel: "claude-opus-5-5", autoEditorPath: "" };
let saved: Project | null = null;

function fakeDraft(project: Project): Project {
  const lines = [
    "Here's the one thing I wish I knew when I started.",
    "Most people spend hours cutting out the pauses by hand.",
    "So we built a tool that does the boring part for you.",
    "You drop in your clips, and it finds the best moments.",
    "Then you tweak the timeline and export. That's it.",
    "Wide shot of the studio, morning light.",
    "Thanks for watching, see you in the next one.",
  ];
  const sources = project.sources.map((s, i) => ({
    ...s, duration: s.duration ?? (i === 0 ? 95 : 40), width: 1920, height: 1080, fps: 30, hasAudio: true, hasVideo: true,
  }));
  const clips: Clip[] = lines.map((text, i) => {
    const src = sources[i === 5 && sources.length > 1 ? 1 : 0];
    const start = 4 + i * 11.3;
    return {
      id: `clip-${String(i + 1).padStart(3, "0")}`,
      sourceId: src.id,
      in: i === 5 ? 3 : start,
      out: (i === 5 ? 3 : start) + 3.5 + (i % 3) * 1.25,
      label: text.slice(0, 60),
      reason: i === 0 ? "Strong hook that states the payoff" : i === 5 ? "B-roll gives the edit a breather" : "Complete thought that moves the story on",
    };
  });
  const musicTrack = manifest.music.find((m) => m.id === project.settings.musicId);
  const bpm = musicTrack?.bpm ?? 120;
  const beats = Array.from({ length: 128 }, (_, k) => (k * 60) / bpm);
  return {
    ...project,
    sources,
    clips: setAllTransitions(clips, project.settings.transition),
    graphics: [
      { type: "lower", clipId: "clip-001", at: 0.4, dur: 3, text: "Sam Tester", sub: "Test Garden Club" },
      { type: "pop", clipId: "clip-003", at: 1.0, dur: 0.95, text: "3 STEPS" },
      { type: "lower", clipId: "clip-004", at: 0.3, dur: 3, text: "Step 2", sub: "Tweak the timeline" },
    ],
    music: musicTrack ? { id: musicTrack.id, name: musicTrack.name, path: musicTrack.path, offset: 0, bpm, beats, duration: musicTrack.duration, loop: true } : null,
    draft: { picker: "heuristic", model: null, title: "Draft edit (demo)", notes: "Browser demo: this draft is made up. Run the desktop app to analyse real footage.", createdAt: new Date().toISOString(),
      summary: { counts: {}, lines: [
        "Cut 95 s of footage down to 30 s in 12 clips.",
        'Removed 7 "um"s and "uh"s, 2 repeated words, 9 pauses, 2 repeated takes, 1 false start or restart.',
        'Opens on: "Why do most test plants die?"',
        "Added 9 zooms, 6 aimed at a face.",
        "Captions: 84 words in 21 lines.",
        'Title card: "Test Garden Tour".',
        "Music: Placeholder: Upbeat (120 BPM), cuts on the beat.",
        "Sound levelled on export.",
        "Clips chosen by the built-in editor (no Claude key needed).",
      ] } },
    // Demo speech: each talking clip's line, word by word, so captions show in the preview.
    analysis: Object.fromEntries(sources.map((s) => [s.id, { scenes: [], keep: [], transcript: clips
      .filter((c, i) => c.sourceId === s.id && i !== 5)
      .map((c) => {
        const ws = c.label.split(" ");
        const step = Math.min(0.42, (c.out - c.in - 0.4) / ws.length);
        return { start: c.in, end: c.out, text: c.label, words: ws.map((w, k) => ({ word: w, start: c.in + 0.2 + k * step, end: c.in + 0.2 + k * step + step * 0.85 })) };
      }) }])),
  };
}

export function mockBridge(): Bridge {
  return {
    isNative: false,
    createProject: async () => "/demo/project.json",
    saveProject: async (_path, project) => { saved = project; },
    runEngine<T>(args: string[], onEvent: (e: EngineEvent) => void): EngineRun<T> {
      let cancelled = false;
      const result = (async () => {
        const cmd = args[0];
        if (cmd === "assets") return manifest as T;
        if (cmd === "doctor") return { engine: "mock", ffmpeg: { version: "browser mock", shippable: true }, videoEncoder: "n/a", claudeKey: !!settings.anthropicApiKey } as T;
        if (cmd === "beats") {
          const track = manifest.music.find((m) => m.path === args[args.indexOf("--music") + 1]);
          const bpm = track?.bpm ?? 120;
          return { bpm, beats: Array.from({ length: 128 }, (_, k) => (k * 60) / bpm), duration: track?.duration ?? 32 } as T;
        }
        const stages = cmd === "render" ? [["export", "Exporting"]] : [["audio", "Removing dead air"], ["scenes", "Finding shots"], ["speech", "Transcribing"], ["pick", "Choosing the best parts"], ["music", "Finding the beat"]];
        for (let i = 0; i < stages.length; i++) {
          for (let k = 0; k <= 4; k++) {
            if (cancelled) throw new Error("Cancelled");
            onEvent({ type: "progress", stage: stages[i][0], pct: (i + k / 4) / stages.length, message: stages[i][1] });
            await sleep(120);
          }
        }
        if (cmd === "render") return { output: args[args.indexOf("--out") + 1], duration: 0, encoder: "mock", size: 0 } as T;
        if (!saved) throw new Error("No project saved");
        onEvent({ type: "log", level: "warn", message: "Browser demo: no real analysis was done." });
        saved = fakeDraft(saved);
        return saved as T;
      })();
      return { result, cancel: () => { cancelled = true; } };
    },
    pickVideos: async () => DEMO_FILES.map((f) => `/demo/${f}`),
    pickExportPath: async (name) => `/demo/${name}`,
    allowMedia: async () => {},
    mediaUrl: (path) => path,
    onFileDrop: () => () => {},
    getSettings: async () => settings,
    saveSettings: async (s) => { settings = s; },
  };
}
