// Shared data shapes. Times are seconds. "s" = source time, "t" = output time.

export interface Word { text: string; s0: number; s1: number; prob?: number }

export interface FacePoint { s: number; cx: number; cy: number; size: number } // normalised 0-1 in the upright source frame

export interface Part {
  s0: number; s1: number;      // source range
  t0: number; t1: number;      // output range
  zoom: number;                // punch-in scale on top of the base framing
  cx: number; cy: number;      // face centre for this part (normalised source)
  push: number;                // slow push-in amount over the part (e.g. 0.03)
  enabled: boolean;
}

export interface CapWord { text: string; t0: number; t1: number; strong: boolean }
export interface CaptionGroup { t0: number; t1: number; words: CapWord[] }

export type PopKind = 'number' | 'emphasis' | 'question';
export interface Pop { t0: number; t1: number; text: string; kind: PopKind; side: number }

export type SfxKind = 'whoosh' | 'pop' | 'hit' | 'riser' | 'tick';
export interface Sfx { t: number; kind: SfxKind; gain: number }

export interface Settings {
  look: 'bold' | 'clean' | 'minimal';
  language: 'taglish' | 'english' | 'tagalog' | 'auto';
  pace: 'natural' | 'tight' | 'off';
  captions: boolean;
  pops: boolean;
  zooms: 'off' | 'subtle' | 'punchy';
  sfx: 'off' | 'subtle' | 'punchy';
  progressBar: boolean;
  removeFillers: boolean;
  title: string;
  name: string;      // lower-third name tag
  role: string;      // line under the name
  endText: string;
  accent: string;    // hex colour for highlights
  format: 'vertical' | 'square' | 'landscape';
}

export interface SourceInfo { width: number; height: number; duration: number; fps: number; hasAudio: boolean; name: string }

export interface Plan {
  src: SourceInfo;
  out: { w: number; h: number; fps: number };
  baseCx: number; baseCy: number; faceSize: number;
  parts: Part[];
  captions: CaptionGroup[];
  pops: Pop[];
  sfx: Sfx[];
  title: { text: string; t0: number; t1: number } | null;
  nameTag: { name: string; role: string; t0: number; t1: number } | null;
  endCard: { text: string; t0: number; t1: number; holdS: number } | null;
  speechEnd: number;   // output time of the last spoken word
  duration: number;    // output duration including the end card
  settings: Settings;
}

export const DEFAULT_SETTINGS: Settings = {
  look: 'bold', language: 'taglish', pace: 'natural', captions: true, pops: true,
  zooms: 'punchy', sfx: 'subtle', progressBar: true, removeFillers: true,
  title: '', name: '', role: '', endText: 'Follow for more', accent: '#FFD400', format: 'vertical',
};
