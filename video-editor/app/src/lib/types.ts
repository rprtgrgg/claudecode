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
  sceneThreshold: number;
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

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface Draft {
  picker: "claude" | "heuristic";
  model: string | null;
  title: string;
  notes: string;
  createdAt: string;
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
  analysis: Record<string, { scenes: number[]; keep: [number, number][]; transcript: TranscriptSegment[] }>;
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
  license: string;
}

export interface Manifest {
  luts: LutPreset[];
  music: MusicTrack[];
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
  whisperModel: "base",
  language: null,
  sceneThreshold: 27,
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
