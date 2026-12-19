// Pure editing operations on the magnetic main track: clips always play back to back,
// in array order, so a clip's timeline position is the sum of the durations before it.

import type { Clip, Source } from "./types";

export const MIN_CLIP = 0.2;

export interface Placed {
  clip: Clip;
  start: number;
  end: number;
}

export const clipDuration = (c: Clip) => Math.max(0, c.out - c.in);

export function layout(clips: Clip[]): Placed[] {
  let t = 0;
  return clips.map((clip) => {
    const start = t;
    t += clipDuration(clip);
    return { clip, start, end: t };
  });
}

export function totalDuration(clips: Clip[]): number {
  return clips.reduce((sum, c) => sum + clipDuration(c), 0);
}

/** The clip playing at timeline time t (the last one if t is at the very end). */
export function clipAt(clips: Clip[], t: number): Placed | null {
  const placed = layout(clips);
  if (!placed.length) return null;
  return placed.find((p) => t >= p.start && t < p.end) ?? (t >= placed[placed.length - 1].end ? placed[placed.length - 1] : placed[0]);
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/** Can this resize happen? (Used to stop the drag at the edges of the source media.) */
export function canResize(
  clips: Clip[],
  sources: Record<string, Source>,
  id: string,
  dir: "left" | "right",
  newStart: number,
  newEnd: number,
): boolean {
  const placed = layout(clips).find((p) => p.clip.id === id);
  if (!placed) return false;
  if (newEnd - newStart < MIN_CLIP) return false;
  const { clip } = placed;
  if (dir === "left") return clip.in + (newStart - placed.start) >= -1e-6;
  const srcDur = sources[clip.sourceId]?.duration ?? Infinity;
  return clip.in + (newEnd - newStart) <= srcDur + 1e-6;
}

/** Trim a clip by dragging its left or right edge on the timeline. */
export function resizeClip(
  clips: Clip[],
  sources: Record<string, Source>,
  id: string,
  dir: "left" | "right",
  newStart: number,
  newEnd: number,
): Clip[] {
  const placed = layout(clips).find((p) => p.clip.id === id);
  if (!placed) return clips;
  const srcDur = sources[placed.clip.sourceId]?.duration ?? Infinity;
  return clips.map((c) => {
    if (c.id !== id) return c;
    if (dir === "left") {
      const nextIn = Math.min(Math.max(0, c.in + (newStart - placed.start)), c.out - MIN_CLIP);
      return { ...c, in: round(nextIn) };
    }
    const nextOut = Math.max(Math.min(srcDur, c.in + (newEnd - newStart)), c.in + MIN_CLIP);
    return { ...c, out: round(nextOut) };
  });
}

/** Drop a dragged clip where its centre landed (judged against the clips as they were
 *  drawn while dragging), then the track closes up. */
export function moveClip(clips: Clip[], id: string, newStart: number, newEnd: number): Clip[] {
  const moving = clips.find((c) => c.id === id);
  if (!moving) return clips;
  const centre = (newStart + newEnd) / 2;
  const others = layout(clips).filter((p) => p.clip.id !== id);
  let index = others.findIndex((p) => centre < (p.start + p.end) / 2);
  if (index === -1) index = others.length;
  const next = others.map((p) => p.clip);
  next.splice(index, 0, moving);
  return next.every((c, i) => c === clips[i]) ? clips : next;
}

/** Split the clip under the playhead into two. */
export function splitAt(clips: Clip[], t: number, newId: () => string): Clip[] {
  const placed = layout(clips).find((p) => t > p.start + MIN_CLIP && t < p.end - MIN_CLIP);
  if (!placed) return clips;
  const cut = round(placed.clip.in + (t - placed.start));
  const out: Clip[] = [];
  for (const c of clips) {
    if (c.id === placed.clip.id) {
      out.push({ ...c, out: cut });
      const { transition: _keepOnFirstHalf, ...rest } = c; // the split itself is a straight cut
      out.push({ ...rest, id: newId(), in: cut });
    } else {
      out.push(c);
    }
  }
  return out;
}

export function removeClip(clips: Clip[], id: string): Clip[] {
  return clips.filter((c) => c.id !== id);
}

/** Where a music beat is heard on the timeline. */
export function beatsOnTimeline(beats: number[], offset: number, total: number): number[] {
  return beats.map((b) => b - offset).filter((b) => b > 0 && b < total);
}
