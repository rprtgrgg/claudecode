// Word-by-word captions for the preview. Mirrors sidecar/engine/captions.py (export burns
// them in with the same rules): keep the two in step.

import type { Project, Word } from "./types";

const SENTENCE_END = /[.?!]$/;
const MAX_GAP = 0.6;
const LINGER = 0.4;

export interface Cue {
  start: number;
  end: number;
  words: Word[];
}

export function layoutLimits(width: number, height: number): { maxWords: number; maxChars: number } {
  return width <= height * 1.1 ? { maxWords: 3, maxChars: 16 } : { maxWords: 5, maxChars: 30 };
}

/** How a corrected caption word is stored in project.wordFixes (same as captions.py fix_key). */
export function fixKey(sourceId: string, start: number): string {
  return `${sourceId}|${start.toFixed(3)}`;
}

/** Every spoken word on the timeline, in timeline seconds (with the user's corrections). */
export function timelineWords(project: Pick<Project, "clips" | "analysis" | "wordFixes">): Word[] {
  const fixes = project.wordFixes ?? {};
  const out: Word[] = [];
  let t0 = 0;
  let previous = new Set<string>(); // words already shown by the clip before (no doubles)
  for (const clip of project.clips) {
    const dur = clip.out - clip.in;
    if (dur <= 0) continue;
    if (clip.hold) { t0 += dur; continue; } // a held frame says nothing
    const shown = new Set<string>();
    for (const seg of project.analysis?.[clip.sourceId]?.transcript ?? []) {
      if (seg.end < clip.in || seg.start > clip.out) continue;
      for (const w of seg.words ?? []) {
        const mid = (w.start + w.end) / 2;
        const fk = fixKey(clip.sourceId, w.start);
        const fixed = fixes[fk];
        const text = fixed !== undefined ? fixed.split(/\s+/).filter(Boolean).join(" ") // "" removes the word
          : (w.word ?? "").trim().replace(/^-+(?=\w)/, ""); // "-resolution" (split word)
        const key = `${clip.sourceId}|${w.start}|${w.end}`;
        // Middle inside, or at least 0.1 s inside (Whisper stretches a first word back into the pause).
        const inside = Math.min(clip.out, w.end) - Math.max(clip.in, w.start);
        if (text && !previous.has(key) && ((mid >= clip.in && mid < clip.out) || inside >= 0.1)) {
          shown.add(key);
          out.push({ word: text, start: t0 + Math.max(0, w.start - clip.in), end: t0 + Math.min(dur, w.end - clip.in), key: fk, heard: (w.word ?? "").trim() });
        }
      }
    }
    t0 += dur;
    previous = shown;
  }
  return out;
}

export function cues(words: Word[], width: number, height: number): Cue[] {
  const { maxWords, maxChars } = layoutLimits(width, height);
  const lines: Word[][] = [];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    let fresh = !cur;
    if (cur) {
      const last = cur[cur.length - 1];
      const chars = cur.reduce((n, x) => n + x.word.length + 1, 0) + w.word.length;
      fresh = cur.length >= maxWords || chars > maxChars || w.start - last.end > MAX_GAP || SENTENCE_END.test(last.word);
    }
    if (fresh) lines.push([w]);
    else cur!.push(w);
  }
  return lines.map((line, i) => {
    let end = line[line.length - 1].end + LINGER;
    if (i + 1 < lines.length) end = Math.min(end, lines[i + 1][0].start);
    return { start: line[0].start, end: Math.max(end, line[line.length - 1].end), words: line };
  });
}

/** The caption on screen at time t, and which of its words is being spoken. */
export function captionAt(list: Cue[], t: number): { cue: Cue; active: number } | null {
  const cue = list.find((c) => t >= c.start && t < c.end);
  if (!cue) return null;
  let active = 0;
  cue.words.forEach((w, i) => { if (t >= w.start) active = i; });
  return { cue, active };
}

// Title card: mirrors sidecar/engine/captions.py title_text.
export const TITLE_START = 0.15;
export const TITLE_END = 2.9;
const CAMERA_NAME = /^(img|vid|video|dsc|dscn|mov|mvi|pxl|gopr|gp|dji|wa|screen ?recording|clip|untitled)[\s_-]*\d*/i;
const DEFAULT_NAMES = new Set(["", "untitled edit", "untitled", "new project"]);

export function titleText(project: Pick<Project, "settings" | "name" | "sources" | "spokenTitle">): string {
  const s = project.settings;
  if (s.titleCard === false) return "";
  const typed = (s.titleText ?? "").split(/\s+/).filter(Boolean).join(" ");
  if (typed) return typed.slice(0, 60);
  const name = (project.name ?? "").split(/\s+/).filter(Boolean).join(" ");
  if (!DEFAULT_NAMES.has(name.toLowerCase())) return name.slice(0, 60);
  for (const src of project.sources ?? []) {
    const base = (src.name || src.path || "").split(/[\\/]/).pop() ?? "";
    const stem = base.includes(".") ? base.slice(0, base.lastIndexOf(".")) : base;
    const words = stem.split(/[\s_.\-]+/).filter(Boolean);
    const letters = words.filter((w) => /^\p{L}{3,}$/u.test(w));
    if (CAMERA_NAME.test(stem) || !letters.length || letters.join("").length < 0.6 * words.join("").length) continue;
    return words.map((w) => (w === w.toUpperCase() ? w : w[0].toUpperCase() + w.slice(1).toLowerCase())).join(" ").slice(0, 60);
  }
  // A strong line from the first seconds of speech (set by auto-edit).
  const spoken = (project.spokenTitle ?? "").split(/\s+/).filter(Boolean).join(" ");
  if (spoken) return spoken.slice(0, 60);
  // Phone / WhatsApp names carry the filming date: a month and year makes a soft title.
  for (const src of project.sources ?? []) {
    const m = /(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)/.exec((src.name || src.path || "").split(/[\\/]/).pop() ?? "");
    if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) return `${MONTHS[+m[2] - 1]} ${m[1]}`;
  }
  return "";
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
