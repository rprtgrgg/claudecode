// The Explainer look in the preview: mirrors sidecar/engine/explainer.py (the export draws the
// real thing with libass and FFmpeg). Keep the rules in step.
import { timelineWords } from "./captions";
import { resolve, type PlacedItem } from "./graphics";
import type { Project, Settings, Source, Word } from "./types";

export const HOOK_END = 2.4;
const MAX_WORDS = 3;
const PHRASE_GAP = 0.35;
const MAX_PHRASE = 1.6;

const STOP = new Set(("the a an and or but to of in on at for is it this that i we you be are was with my our your so just then " +
  "they them their there here have has had do does did can will would could should what when where which who how why about into " +
  "from like really very also some these those because going gonna want need get got make made let's lets it's i'm you're we're " +
  "that's don't doesn't step first next finally number one okay yeah right well now all any more most if not no").split(" "));
const NUMBER_WORDS = new Set("two three four five six seven eight nine ten hundred thousand million billion half double triple".split(" "));
const STRONG = new Set(("best worst secret never always free biggest mistake mistakes amazing incredible easy fast simple huge " +
  "important perfect love wow favourite favorite crazy insane only must").split(" "));
const GREETING = /^(hi|hello|hey)\b|\b(i'm|i am|i’m|my name is)\b/i;
const CLOSERS = ["thanks for watching", "thank you for watching", "see you next", "see you soon", "bye", "subscribe", "that's it", "that's all", "until next time"];
const CONNECTIVES = new Set(["and", "so", "then", "but", "to", "also", "because", "or"]);
const FILLERS = new Set(["um", "uh", "erm", "er", "ah", "hmm"]);
const STEP_START = /^(step\s+\w+\b|tip\s+\w+\b|number\s+\w+\b|(first(ly)?|second(ly)?|third(ly)?|next|finally|lastly)\s*[,:])/i;

const clean = (w: string) => w.replace(/[^\w%$'’-]/g, "");

export function wordScore(word: string): number {
  const w = clean(word).toLowerCase().replace(/^['’]+|['’]+$/g, "");
  if (!w) return 0;
  if (/\d/.test(w)) return 3;
  if (NUMBER_WORDS.has(w)) return 2.5;
  if (STRONG.has(w)) return 2;
  if (STOP.has(w) || w.length < 4) return 0;
  return 1 + Math.min(w.length, 12) / 24;
}

export interface Phrase { start: number; end: number; words: string[]; key: number | null }

export function phrases(words: Word[]): Phrase[] {
  const groups: Word[][] = [];
  for (const w of words) {
    const cur = groups[groups.length - 1];
    const brk = !cur || cur.length >= MAX_WORDS || /[.,!?;:]$/.test(cur[cur.length - 1].word.trim())
      || w.start - cur[cur.length - 1].end > PHRASE_GAP || w.end - cur[0].start > MAX_PHRASE;
    if (brk) groups.push([w]);
    else cur.push(w);
  }
  return groups.map((g, i) => {
    let end = g[g.length - 1].end + 0.35;
    if (i + 1 < groups.length) end = Math.min(end, groups[i + 1][0].start);
    const scores = g.map((w) => wordScore(w.word));
    let best = 0;
    scores.forEach((s, k) => { if (s > scores[best]) best = k; });
    return { start: g[0].start, end: Math.max(end, g[g.length - 1].end), words: g.map((w) => w.word.trim()), key: scores[best] >= 1 ? best : null };
  });
}

export function steps(project: Project): PlacedItem[] {
  // Step labels only, not name labels (same pattern as STEP_START in graphics.py).
  return resolve(project).filter((it) => it.type === "lower" && STEP_START.test(it.text ?? ""));
}

function short(text: string, limit = 46): string {
  text = text.replace(/…/g, "").split(/\s+/).filter(Boolean).join(" ").replace(/^[ ,.;:]+|[ ,.;:]+$/g, "");
  if (text.length <= limit) return text;
  const words = text.slice(0, limit + 1).split(" ").slice(0, -1);
  while (words.length > 1 && (STOP.has(words[words.length - 1].toLowerCase()) || ["every", "with", "some"].includes(words[words.length - 1].toLowerCase()))) words.pop();
  return words.join(" ") || text.slice(0, limit);
}

function sentences(words: Word[]): Word[][] {
  const out: Word[][] = [];
  for (const w of words) {
    const cur = out[out.length - 1];
    if (!cur || /[.!?]$/.test(cur[cur.length - 1].word)) out.push([w]);
    else cur.push(w);
  }
  return out;
}

export function checklist(project: Project, endStart?: number): string[] {
  const items: string[] = [];
  for (const s of steps(project)) {
    const text = short(s.sub || s.text || "");
    if (text && !items.some((i) => i.toLowerCase() === text.toLowerCase())) items.push(text[0].toUpperCase() + text.slice(1));
  }
  if (items.length >= 2) return items.slice(0, 5);
  const picked: { t: number; score: number; text: string }[] = [];
  for (const sent of sentences(timelineWords(project))) {
    if (endStart !== undefined && sent[0].start >= endStart) continue;
    const text = sent.map((w) => w.word.trim()).join(" ");
    if (sent.length < 3 || GREETING.test(text) || CLOSERS.some((c) => text.toLowerCase().includes(c)) || text.trimEnd().endsWith("?")) continue;
    let body = sent.filter((w) => !FILLERS.has(clean(w.word).toLowerCase()));
    const midSentence = !/^[A-Z]/.test(sent[0].word.trim()); // a fragment of run-on speech
    while (body.length > 3 && CONNECTIVES.has(clean(body[0].word).toLowerCase())) body = body.slice(1);
    const score = body.reduce((a, w) => a + wordScore(w.word), 0) / (3 + body.length) * 4 * (midSentence ? 0.5 : 1);
    let phrase = body.slice(0, 12).map((w) => w.word.trim()).join(" ").replace(/[.!?]+$/, "").replace(/[,;:]+$/, "");
    if (body.length > 12) phrase += "…";
    picked.push({ t: sent[0].start, score, text: short(phrase[0].toUpperCase() + phrase.slice(1)) });
  }
  const best = [...picked].sort((a, b) => b.score - a.score).slice(0, 4).sort((a, b) => a.t - b.t);
  return best.length >= 2 ? best.map((b) => b.text) : [];
}

export function endLength(items: number): number {
  return items ? Math.min(5, Math.max(2.6, 1.6 + 0.45 * items + 0.7)) : 2.6;
}

export interface EndPlan { on: boolean; len: number; items: string[]; heading: string }

export function planEnd(project: Project, s: Settings, total: number, title: string): EndPlan {
  if (s.endCard === false || total < 6) return { on: false, len: 0, items: [], heading: "" };
  let items = checklist(project, total - 2.6);
  let len = endLength(items.length);
  if (total - len < 3) { items = []; len = 2.6; }
  const typed = (s.endText ?? "").split(/\s+/).filter(Boolean).join(" ").slice(0, 40);
  const heading = typed || (items.length ? short(title, 30) : "") || (items.length ? "Quick recap" : "Thanks for watching");
  return { on: true, len, items, heading };
}

/** When the card slides in: after the hook, then on each new shot (not too close together). */
export function slideTimes(project: Project, endStart: number, hook: boolean): number[] {
  const times = hook ? [HOOK_END] : [];
  let t = 0;
  for (const c of project.clips) {
    if (t > 0.01) {
      const last = times.length ? times[times.length - 1] : -10;
      if (t - last >= 1.2 && t < endStart - 1 && (!hook || t > HOOK_END + 0.8)) times.push(t);
    }
    t += c.out - c.in;
  }
  return times;
}

/** Where things go, as fractions of the frame (same numbers as layout() in explainer.py). */
export function exLayout(width: number, height: number, quiet = false) {
  const vertical = width <= height * 1.1;
  return vertical
    ? { vertical, box: [0.07, quiet ? 0.1 : 0.335, 0.93, quiet ? 0.9 : 0.875], capY: 0.2, countY: 0.285 }
    : { vertical, box: [quiet ? 0.1 : 0.16, quiet ? 0.07 : 0.3, quiet ? 0.9 : 0.84, 0.94], capY: 0.13, countY: 0.225 };
}

/** No captions to show (no talking, or captions off): the card can use the whole frame (quiet() in explainer.py). */
export function isQuiet(project: Project): boolean {
  return project.settings.captions === false || timelineWords(project).length === 0;
}

/** The card's size and centre in output pixels (mirrors card_geometry). */
export function cardBox(project: Project, sources: Record<string, Source>, width: number, height: number) {
  const lay = exLayout(width, height, isQuiet(project));
  const use: Record<string, number> = {};
  for (const c of project.clips) use[c.sourceId] = (use[c.sourceId] ?? 0) + c.out - c.in;
  const mainId = Object.keys(use).sort((a, b) => use[b] - use[a])[0];
  const src = mainId ? sources[mainId] : undefined;
  const sw = src?.width || width, sh = src?.height || height;
  const fit = Math.min(width / sw, height / sh);
  let fw = sw * fit, fh = sh * fit;
  const [lo, hi] = lay.vertical ? [0.8, 1.25] : [1.0, 1.78];
  if (fw / fh > hi) fw = fh * hi;
  else if (fw / fh < lo) fh = fw / lo;
  const [x0, y0, x1, y1] = [lay.box[0] * width, lay.box[1] * height, lay.box[2] * width, lay.box[3] * height];
  const f = Math.min((x1 - x0) / fw, (y1 - y0) / fh);
  return { w: fw * f, h: fh * f, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

/** Card motion at time t: x offset (fraction of frame width) and tilt in radians. */
export function cardMotion(t: number, slides: number[], endStart: number, hook: boolean): { x: number; y: number; angle: number } {
  const d = 0.45;
  let enter = 0, kick = 0;
  for (const s of slides) {
    if (t >= s && t <= s + d) {
      enter += Math.pow(1 - (t - s) / d, 3);
      kick += Math.pow(1 - (t - s) / d, 2);
    }
  }
  const hidden = hook && t < HOOK_END ? 3 : 0;
  const leave = t >= endStart ? Math.pow(Math.min(1, (t - endStart) / d), 2) : 0;
  return {
    x: enter * 0.95 + hidden - leave * 1.2,
    y: Math.sin((2 * Math.PI * t) / 7),
    angle: -0.034 + 0.012 * Math.sin((2 * Math.PI * t) / 9) + 0.1 * kick - 0.12 * leave,
  };
}
