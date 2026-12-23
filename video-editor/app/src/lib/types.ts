// Mirrors sidecar/engine/project.py. Times are seconds.

export interface Source {
  id: string;
  path: string;
  name: string;
  duration?: number;
  width?: number;
  height?: number;
  fps?: number;
  hasAudio?: boolean;
  hasVideo?: boolean;
}

export interface Clip {
  id: string;
  sourceId: string;
  in: number; // seconds into the source
  out: number;
  label: string;
  reason: string;
  transition?: Transition; // into this clip from the previous one; absent = hard cut
  zoom?: Zoom; // punch-in or slow push-in; absent = none
  group?: number; // clips cut from one picked moment (tightened speech) share a group
  frame?: Frame; // a clip of another shape: cropped around the face, or on a blurred copy
  hold?: boolean; // a held last frame (room for the end card), silent
}

/** How a clip fills the frame; box = the picture inside black bars burned into the footage [x, y, w, h] (source pixels). */
export type Frame = ({ mode: "fill"; x: number; y: number } | { mode: "blur" } | { mode?: undefined }) & {
  box?: [number, number, number, number];
};

export type ZoomType = "punch" | "push";

export interface Zoom {
  type: ZoomType;
  scale: number; // punch: fixed scale; push: scale reached at the end of the clip
  x: number; // point to zoom towards, as a fraction of the source frame
  y: number;
}

export type ZoomLevel = "off" | "subtle" | "punchy";
export type TightenMode = "off" | "natural" | "tight";

export type TransitionType = "cut" | "dissolve" | "fadeblack" | "fadewhite" | "slideleft" | "wipeleft" | "smoothleft";

export interface Transition {
  type: TransitionType;
  duration: number; // seconds, centred on the cut
}

export interface Settings {
  width: number;
  height: number;
  fps: number;
  targetDuration: number;
  style: string;
  colorPreset: string | null;
  musicId: string | null;
  musicVolume: number;
  ducking: boolean;
  beatSync: boolean;
  silenceThreshold: number;
  silenceMargin: number;
  useClaude: boolean;
  whisperModel: string;
  language: string | null;
  captionLanguage: CaptionLanguage;
  sceneThreshold: number;
  // Style and pacing (a style preset fills these in; the user can change any of them).
  stylePreset: string | null;
  minClip: number;
  maxClip: number;
  beatEvery: number; // cut every N beats when beatSync is on (4 = once a bar)
  transition: Transition; // default for every cut
  fadeEnds: boolean; // fade in from / out to black
  // Polish
  tightenSpeech: TightenMode; // cut pauses and filler words inside speech (auto-edit)
  zoom: ZoomLevel; // punch-ins on jump cuts and slow push-ins (auto-edit)
  captions: boolean; // word-by-word captions from the transcript
  levelAudio: boolean; // even out speech loudness on export
  titleCard: boolean; // a title over the first seconds
  titleText: string; // empty = project name, else a tidy file name
  titleSub?: string; // a second, smaller title line
  titleColor?: string; // film titles, "#RRGGBB"
  graphics?: GraphicsLook; // motion graphics: auto = by style
  framing?: "auto" | "fit" | "fill"; // other-shaped clips: crop around the face / blurred fill, or bars
  sfx?: "auto" | "subtle" | "punchy" | "off"; // whooshes on cuts and zooms, pops on pop-ups, risers
  endCard?: boolean;
  endText?: string; // empty = "Thanks for watching" (film: the title)
  letterbox?: boolean; // 2.39:1 bars
  grain?: boolean; // film grain
}

export type GraphicsLook = "auto" | "off" | "film" | "clean" | "bold" | "explainer";

export interface GraphicItem {
  type: "lower" | "pop"; // name/step label, or a pop-up word
  clipId: string; // anchored to a clip, so it moves with it
  at: number; // seconds into that clip
  dur: number;
  text: string;
  sub?: string;
}

export interface Music {
  id: string;
  name: string;
  path: string;
  offset: number; // seconds into the track where the timeline starts
  bpm: number;
  beats: number[]; // positions in the track
  duration: number;
  loop?: boolean;
}

export type CaptionLanguage = "auto" | "en" | "tl" | "taglish";

export interface Word {
  word: string;
  start: number;
  end: number;
  key?: string; // timeline words: where a correction is stored in project.wordFixes
  heard?: string; // timeline words: what the speech model heard, before corrections
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
  words?: Word[];
}

export interface Draft {
  picker: "claude" | "heuristic";
  model: string | null;
  title: string;
  notes: string;
  createdAt: string;
  summary?: { lines: string[]; counts: Record<string, unknown> };
}

export interface Project {
  version: 1;
  id: string;
  name: string;
  sources: Source[];
  settings: Settings;
  clips: Clip[];
  music: Music | null;
  draft: Draft | null;
  graphics?: GraphicItem[];
  wordFixes?: Record<string, string>; // caption corrections by fixKey; "" removes a word
  spokenTitle?: string; // auto-edit: a strong early line, the title when nothing better is given
  analysis: Record<string, { scenes: number[]; keep: [number, number][]; transcript: TranscriptSegment[]; speech?: "ok" | "none" | "no-audio" | "failed"; speechError?: string | null; voice?: [number, number][] | null }>;
}

export interface LutPreset {
  id: string;
  name: string;
  description: string;
  path: string;
}

export interface MusicTrack {
  id: string;
  name: string;
  path: string;
  bpm: number;
  duration: number;
  loop?: boolean;
  moods?: string[];
  license: string;
}

/** A style preset from assets/styles.json. */
export interface StylePreset {
  id: string;
  name: string;
  tagline: string;
  description: string;
  musicMood: string;
  settings: Partial<Settings>;
  picking: { brief: string; speech: number; energy: number; visual: number; maxPerShot: number; order: "chronological" | "hook"; coldOpen?: boolean };
}

export interface Manifest {
  luts: LutPreset[];
  music: MusicTrack[];
  styles: StylePreset[];
}

export type EngineEvent =
  | { type: "progress"; stage: string; pct: number | null; message: string }
  | { type: "log"; level: "info" | "warn"; message: string }
  | { type: "result"; data: unknown }
  | { type: "error"; message: string; detail?: string };

export interface AppSettings {
  anthropicApiKey: string;
  claudeModel: string;
  autoEditorPath: string;
}

export const DEFAULT_SETTINGS: Settings = {
  width: 1920,
  height: 1080,
  fps: 30,
  targetDuration: 60,
  style: "",
  colorPreset: "natural",
  musicId: "placeholder-upbeat",
  musicVolume: 0.35,
  ducking: true,
  beatSync: true,
  silenceThreshold: 0.04,
  silenceMargin: 0.2,
  useClaude: true,
  whisperModel: "large-v3-turbo",
  language: null,
  captionLanguage: "auto",
  sceneThreshold: 27,
  stylePreset: null,
  minClip: 1,
  maxClip: 12,
  beatEvery: 1,
  transition: { type: "cut", duration: 0 },
  fadeEnds: false,
  tightenSpeech: "tight",
  zoom: "punchy",
  captions: true,
  levelAudio: true,
  titleCard: true,
  titleText: "",
  titleSub: "",
  titleColor: "",
  graphics: "auto",
  framing: "auto",
  sfx: "auto",
  endCard: true,
  endText: "",
  letterbox: false,
  grain: false,
};

export function emptyProject(id: string): Project {
  return {
    version: 1,
    id,
    name: "Untitled edit",
    sources: [],
    settings: { ...DEFAULT_SETTINGS },
    clips: [],
    music: null,
    draft: null,
    analysis: {},
  };
}
