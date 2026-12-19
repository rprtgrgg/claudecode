// Motion graphics for the preview: mirrors sidecar/engine/graphics.py (which draws the real
// thing on export with libass). Keep the rules in step.
import type { GraphicItem, Project, Settings } from "./types";
import { timelineWords } from "./captions";

export type Template = "film" | "clean" | "bold" | "explainer";
export const END_LEN = 2.6;
export const MIN_END = 1.2;

/** End card length: waits for the last spoken word, at least MIN_END (end_length in graphics.py). */
export function endLength(project: Project, total: number): number {
  const words = timelineWords(project);
  let last = words.length ? Math.max(...words.map((w) => w.end)) : 0;
  if (!words.length) {
    // No transcript: the voice detector's ranges say when the talking stops (last_word_end in graphics.py).
    let t0 = 0;
    for (const c of project.clips) {
      for (const [a, b] of c.hold ? [] : project.analysis?.[c.sourceId]?.voice ?? []) {
        if (b > c.in && a < c.out) last = Math.max(last, t0 + Math.min(c.out, b) - c.in);
      }
      t0 += c.out - c.in;
    }
  }
  return total <= 0 ? END_LEN : Math.max(MIN_END, Math.min(END_LEN, total - last - 0.15));
}
const BY_STYLE: Record<string, Template> = {
  cinematic: "film", travel: "film", storytelling: "clean", tutorial: "clean", upbeat: "bold", vlog: "bold", headshot: "bold", explainer: "explainer",
};

export function templateFor(s: Settings): Template | null {
  const g = s.graphics ?? "auto";
  if (g === "film" || g === "clean" || g === "bold" || g === "explainer") return g;
  if (g === "off") return null;
  return BY_STYLE[s.stylePreset ?? ""] ?? "bold";
}

export interface PlacedItem extends GraphicItem { start: number; end: number }

export function resolve(project: Project): PlacedItem[] {
  const starts: Record<string, number> = {};
  const lengths: Record<string, number> = {};
  let t = 0;
  for (const c of project.clips) {
    starts[c.id] = t;
    lengths[c.id] = c.out - c.in;
    t += c.out - c.in;
  }
  const out: PlacedItem[] = [];
  for (const it of project.graphics ?? []) {
    if (!(it.clipId in starts) || it.at > lengths[it.clipId]) continue;
    const start = starts[it.clipId] + it.at;
    out.push({ ...it, start, end: Math.min(t, start + it.dur) });
  }
  return out;
}

export function endText(s: Settings, template: Template, title: string): string {
  if (s.endCard === false) return "";
  const typed = (s.endText ?? "").split(/\s+/).filter(Boolean).join(" ");
  if (typed) return typed.slice(0, 60);
  return template === "film" ? title : "Thanks for watching";
}

export function letterboxOn(s: Settings): boolean {
  return !!s.letterbox && s.width > s.height * 1.2 && templateFor(s) !== "explainer";
}
