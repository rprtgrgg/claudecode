// The automatic edit: what to keep, where to punch in, captions, pop-ups, sound effects.
import type { Word, FacePoint, Part, Plan, Settings, SourceInfo, CaptionGroup, Pop, Sfx } from './types';
import type { Region } from './vad';
import { faceIn, median } from './face';

export const FILLERS = new Set(['um', 'umm', 'uhm', 'uh', 'uhh', 'ah', 'ahh', 'ahm', 'eh', 'ehh', 'er', 'erm', 'hmm', 'hm', 'mm', 'mhm', 'mmm']);
const PAUSE = { natural: 0.42, tight: 0.24, off: Infinity } as const;
const PAD_AFTER = 0.13, PAD_BEFORE = 0.09, MERGE_GAP = 0.16, TAIL = 0.4;

export const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}'%₱$-]/gu, '');

const NUMBER_WORDS = new Set(('one two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand million billion first second third ' +
  'isa dalawa tatlo apat lima anim pito walo siyam sampu daan libo milyon una pangalawa ikalawa ikatlo').split(' '));
const EMPHASIS = new Set(('important secret mistake mistakes free best worst never always now new easy fast money results result clients client problem problems solution ' +
  'tip tips hack why how stop start win lose growth sales leads profit automation ai business game-changer guaranteed proven simple ' +
  'talaga sobrang grabe libre bawal dapat kailangan importante sikreto mali tama ngayon madali mabilis pera kita negosyo walang lahat').split(' '));
const SKIP_POP = new Set(['ang', 'ng', 'sa', 'na', 'ay', 'at', 'the', 'a', 'and', 'to', 'of']);

export function isFiller(w: string) { return FILLERS.has(norm(w)); }

interface Span { s0: number; s1: number }

/** Source ranges to keep. Words drive it when we have them; loudness fills in where Whisper is unsure. */
export function keepRanges(words: Word[], voiced: Region[], settings: Settings, duration: number): Span[] {
  const maxPause = PAUSE[settings.pace];
  const kept = words.filter(w => !(settings.removeFillers && isFiller(w.text)));
  const fillers = words.filter(w => settings.removeFillers && isFiller(w.text));
  let spans: Span[] = [];
  if (words.length) {
    for (const w of kept) spans.push({ s0: w.s0 - 0.03, s1: w.s1 + 0.03 });
    for (const r of voiced) {
      // Loud stretches touching a kept word belong to it (Whisper word edges can be 0.1-0.2 s off).
      const touches = kept.some(w => w.s1 > r.s0 - 0.05 && w.s0 < r.s1 + 0.05);
      const isFillerSound = fillers.some(f => f.s1 > r.s0 && f.s0 < r.s1);
      // Whisper usually leaves "um"s out of the text, so a short loud stretch with no words is dropped;
      // a long one is probably speech it missed, and is kept rather than risk losing words.
      if (touches || (!isFillerSound && r.s1 - r.s0 >= 0.7)) spans.push({ s0: r.s0, s1: r.s1 });
    }
  } else {
    spans = voiced.filter(r => r.s1 - r.s0 >= 0.12).map(r => ({ s0: r.s0, s1: r.s1 }));
  }
  spans.sort((a, b) => a.s0 - b.s0);
  let u: Span[] = [];
  for (const s of spans) {
    const last = u[u.length - 1];
    if (last && s.s0 <= last.s1) last.s1 = Math.max(last.s1, s.s1); else u.push({ ...s });
  }
  if (!u.length) return [{ s0: 0, s1: duration }];
  // Take the fillers out (never into a neighbouring kept word). The gap they leave is always cut.
  const forced = new Set<number>(); // index i: the gap before u[i] must be cut
  for (const f of fillers) {
    const prev = kept.filter(w => w.s1 <= f.s0 + 0.05).pop(), next = kept.find(w => w.s0 >= f.s1 - 0.05);
    const a = Math.max(f.s0, (prev?.s1 ?? -1) + 0.03), b = Math.min(f.s1, (next?.s0 ?? Infinity) - 0.03);
    if (b - a < 0.08) continue;
    const res: Span[] = [];
    for (const s of u) {
      if (b <= s.s0 || a >= s.s1) { res.push(s); continue; }
      if (a > s.s0) res.push({ s0: s.s0, s1: a });
      if (b < s.s1) { res.push({ s0: b, s1: s.s1 }); (res as any)[res.length - 1].forced = true; }
      else if (a > s.s0) (res as any).cutNext = true;
    }
    u = res;
  }
  u.forEach((s, i) => { if ((s as any).forced) forced.add(i); });
  // Bridge short pauses; cut long ones down to the pads.
  const out: Span[] = [];
  let cur = { s0: Math.max(0, u[0].s0 - PAD_BEFORE), s1: u[0].s1 };
  for (let i = 1; i < u.length; i++) {
    const gap = u[i].s0 - cur.s1;
    const must = forced.has(i) || fillers.some(f => f.s0 >= cur.s1 - 0.05 && f.s1 <= u[i].s0 + 0.05);
    if (!must && gap <= maxPause) { cur.s1 = u[i].s1; continue; }
    const padA = must ? Math.min(PAD_AFTER, gap * 0.25) : PAD_AFTER, padB = must ? Math.min(PAD_BEFORE, gap * 0.25) : PAD_BEFORE;
    const end = cur.s1 + padA, start = u[i].s0 - padB;
    if (!must && start - end < MERGE_GAP) { cur.s1 = u[i].s1; continue; } // removing almost nothing: don't cut
    cur.s1 = end; out.push(cur); cur = { s0: start, s1: u[i].s1 };
  }
  cur.s1 = Math.min(duration, cur.s1 + TAIL); out.push(cur);
  return out.map(s => ({ s0: Math.max(0, s.s0), s1: Math.min(duration, s.s1) })).filter(s => s.s1 - s.s0 > 0.08);
}

export function outTime(parts: Part[], s: number): number | null {
  for (const p of parts) if (p.enabled && s >= p.s0 - 1e-6 && s <= p.s1 + 1e-6) return p.t0 + (s - p.s0);
  return null;
}

export function outputSize(fmt: Settings['format']) {
  return fmt === 'vertical' ? { w: 1080, h: 1920 } : fmt === 'square' ? { w: 1080, h: 1080 } : { w: 1920, h: 1080 };
}

export interface BuildInput { src: SourceInfo; words: Word[]; voiced: Region[]; face: FacePoint[]; settings: Settings; disabled?: Set<number>; ranges?: Span[] }

export function buildPlan(inp: BuildInput): Plan {
  const { src, words, voiced, face, settings } = inp;
  const { w: W, h: H } = outputSize(settings.format);
  const ranges = inp.ranges ?? keepRanges(words, voiced, settings, src.duration);
  const fb = face.length
    ? { cx: median(face.map(f => f.cx)), cy: median(face.map(f => f.cy)), size: median(face.map(f => f.size)) }
    : { cx: 0.5, cy: 0.35, size: 0.3 };
  // Zoom pattern: alternate so each jump cut changes the framing (hides the jump).
  const pattern = settings.zooms === 'off' ? [1] : settings.zooms === 'subtle' ? [1, 1.09] : [1, 1.22, 1.06, 1.3];
  const parts: Part[] = [];
  let t = 0, k = 0;
  ranges.forEach((r, i) => {
    const enabled = !inp.disabled?.has(i);
    const f = faceIn(face, r.s0, r.s1, fb);
    const len = r.s1 - r.s0;
    let zoom = pattern[k % pattern.length];
    if (i > 0 && len >= 0.45) k++;          // only change framing on pieces long enough to read
    zoom = pattern[k % pattern.length];
    const push = settings.zooms === 'off' ? 0 : len > 2 ? Math.min(0.05, 0.012 * len) : 0;
    parts.push({ s0: r.s0, s1: r.s1, t0: t, t1: enabled ? t + len : t, zoom, cx: f.cx, cy: f.cy, push, enabled });
    if (enabled) t += len;
  });
  const speechDur = t;

  // Captions from kept words.
  const capWords = words
    .filter(w => !(settings.removeFillers && isFiller(w.text)))
    .map(w => {
      const mid = (w.s0 + w.s1) / 2;
      const o = outTime(parts, mid);
      if (o === null) return null;
      const a = outTime(parts, w.s0) ?? o - (mid - w.s0), b = outTime(parts, w.s1) ?? o + (w.s1 - mid);
      return { text: w.text, t0: Math.max(0, Math.min(a, o)), t1: Math.max(b, o + 0.05), strong: false };
    })
    .filter((w): w is NonNullable<typeof w> => !!w);
  const captions: CaptionGroup[] = [];
  let g: CaptionGroup | null = null;
  const maxWords = settings.look === 'minimal' ? 4 : 3, maxChars = settings.look === 'minimal' ? 22 : 15;
  for (const w of capWords) {
    const chars = g ? g.words.map(x => x.text).join(' ').length + 1 + w.text.length : w.text.length;
    const prev = g?.words[g.words.length - 1];
    const brk = !g || g.words.length >= maxWords || chars > maxChars || (prev && (w.t0 - prev.t1 > 0.35 || /[.!?,;:]$/.test(prev.text)));
    if (brk) { if (g) captions.push(g); g = { t0: w.t0, t1: w.t1, words: [w] }; } else { g!.words.push(w); g!.t1 = w.t1; }
  }
  if (g) captions.push(g);
  for (let i = 0; i < captions.length; i++) {
    const c = captions[i], n = captions[i + 1];
    c.t1 = Math.max(c.t1, c.t0 + 0.4);
    if (n && n.t0 - c.t1 < 0.5) c.t1 = n.t0; else c.t1 += 0.25;
  }

  // Pop-up words: numbers, money and strong words, spaced out.
  const pops: Pop[] = [];
  if (settings.pops) {
    let lastPop = -10, side = 0;
    const titleEnd = settings.title ? 2.6 : 0.8;
    for (const w of capWords) {
      const n = norm(w.text);
      if (!n || SKIP_POP.has(n)) continue;
      const kind = /\d/.test(n) || /[₱$%]/.test(w.text) || NUMBER_WORDS.has(n) ? 'number' : EMPHASIS.has(n) ? 'emphasis' : null;
      if (!kind) continue;
      w.strong = true;
      if (w.t0 < titleEnd || w.t0 - lastPop < 3.2 || w.t0 > speechDur - 0.6) continue;
      const text = w.text.replace(/[.,!?;:"]+$/g, '').replace(/^["']/, '');
      pops.push({ t0: w.t0 - 0.04, t1: w.t0 + 1.1, text: text.toUpperCase(), kind, side: side++ % 2 });
      lastPop = w.t0;
    }
  }
  // Highlight long words too (captions colour only).
  for (const w of capWords) if (!w.strong && norm(w.text).length >= 8) w.strong = true;

  const title = settings.title.trim() ? { text: settings.title.trim(), t0: 0.1, t1: Math.min(2.8, speechDur) } : null;
  const nameTag = settings.name.trim()
    ? { name: settings.name.trim(), role: settings.role.trim(), t0: title ? 3.0 : 0.6, t1: (title ? 3.0 : 0.6) + 3.2 } : null;
  const lastWord = capWords.length ? capWords[capWords.length - 1].t1 : speechDur - TAIL;
  const speechEnd = Math.min(speechDur, lastWord);
  const lastPart = [...parts].reverse().find(p => p.enabled);
  const endCard = settings.endText.trim() && lastPart
    ? { text: settings.endText.trim(), t0: Math.max(speechDur - 0.05, speechEnd + 0.3), t1: Math.max(speechDur - 0.05, speechEnd + 0.3) + 2.4, holdS: lastPart.s1 - 0.02 }
    : null;
  const duration = endCard ? endCard.t1 : speechDur;

  // Sound effects.
  const sfx: Sfx[] = [];
  if (settings.sfx !== 'off') {
    const g0 = settings.sfx === 'punchy' ? 1 : 0.55;
    let prevZoom = parts.find(p => p.enabled)?.zoom ?? 1, n = 0;
    for (const p of parts) {
      if (!p.enabled || p.t0 === 0) continue;
      if (p.zoom !== prevZoom) {
        n++;
        if (settings.sfx === 'punchy' || n % 2 === 1) sfx.push({ t: p.t0 - 0.12, kind: 'whoosh', gain: 0.55 * g0 });
      }
      prevZoom = p.zoom;
    }
    for (const pp of pops) sfx.push({ t: pp.t0, kind: 'pop', gain: 0.8 * g0 });
    if (title) sfx.push({ t: title.t0 + 0.05, kind: 'hit', gain: 0.75 * g0 });
    if (nameTag) sfx.push({ t: nameTag.t0, kind: 'tick', gain: 0.6 * g0 });
    if (endCard) sfx.push({ t: endCard.t0 - 0.6, kind: 'riser', gain: 0.5 * g0 }, { t: endCard.t0 + 0.02, kind: 'hit', gain: 0.6 * g0 });
  }

  return {
    src, out: { w: W, h: H, fps: 30 }, baseCx: fb.cx, baseCy: fb.cy, faceSize: fb.size,
    parts, captions, pops, sfx, title, nameTag, endCard, speechEnd, duration, settings,
  };
}

/** Output time -> source time (and the part), holding the last frame under the end card. */
export function sourceAt(plan: Plan, t: number): { s: number; part: Part } | null {
  const en = plan.parts.filter(p => p.enabled);
  if (!en.length) return null;
  for (const p of en) if (t < p.t1) return { s: p.s0 + Math.max(0, t - p.t0), part: p };
  const last = en[en.length - 1];
  return { s: plan.endCard ? plan.endCard.holdS : last.s1 - 0.01, part: last };
}
