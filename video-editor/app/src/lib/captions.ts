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

/** Every spoken word on the timeline, in timeline seconds. */
export function timelineWords(project: Project): Word[] {
  const out: Word[] = [];
  let t0 = 0;
  let previous = new Set<string>(); // words already shown by the clip before (no doubles)
  for (const clip of project.clips) {
    const dur = clip.out - clip.in;
    if (dur <= 0) continue;
    const shown = new Set<string>();
    for (const seg of project.analysis?.[clip.sourceId]?.transcript ?? []) {
      if (seg.end < clip.in || seg.start > clip.out) continue;
      for (const w of seg.words ?? []) {
        const mid = (w.start + w.end) / 2;
        const text = (w.word ?? "").trim();
        const key = `${clip.sourceId}|${w.start}|${w.end}`;
        // Middle inside, or at least 0.1 s inside (Whisper stretches a first word back into the pause).
        const inside = Math.min(clip.out, w.end) - Math.max(clip.in, w.start);
        if (text && !previous.has(key) && ((mid >= clip.in && mid < clip.out) || inside >= 0.1)) {
          shown.add(key);
          out.push({ word: text, start: t0 + Math.max(0, w.start - clip.in), end: t0 + Math.min(dur, w.end - clip.in) });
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
