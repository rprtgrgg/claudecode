// Style presets. Same rule as sidecar/engine/styles.py: picking a style merges its settings
// into the project's settings and chooses music by mood. Keep the two in step.

import type { Clip, Manifest, Settings, StylePreset, Transition, TransitionType } from "./types";

export const TRANSITIONS: { id: TransitionType; label: string }[] = [
  { id: "cut", label: "Cut" },
  { id: "dissolve", label: "Dissolve" },
  { id: "fadeblack", label: "Dip to black" },
  { id: "fadewhite", label: "Dip to white" },
  { id: "slideleft", label: "Slide" },
  { id: "wipeleft", label: "Wipe" },
  { id: "smoothleft", label: "Smooth slide" },
];

export const BEAT_GRID = [
  { every: 1, label: "Every beat" },
  { every: 2, label: "Every 2 beats" },
  { every: 4, label: "Every bar (4 beats)" },
];

export function musicForMood(manifest: Manifest, mood: string | undefined) {
  return manifest.music.find((m) => mood && m.moods?.includes(mood)) ?? manifest.music[0] ?? null;
}

/** The settings patch for picking a style. */
export function styleSettings(manifest: Manifest, style: StylePreset): Partial<Settings> {
  const track = musicForMood(manifest, style.musicMood);
  return { ...style.settings, stylePreset: style.id, ...(track ? { musicId: track.id } : {}) };
}

export const isCut = (t: Transition | undefined) => !t || t.type === "cut" || t.duration <= 0;

/** Give every cut (all clips but the first) the same transition. */
export function setAllTransitions(clips: Clip[], t: Transition): Clip[] {
  return clips.map((c, i) => {
    if (i === 0 || isCut(t)) {
      if (!c.transition) return c;
      const { transition: _drop, ...rest } = c;
      return rest;
    }
    return { ...c, transition: { ...t } };
  });
}

/** Set (or clear, with a cut) the transition into one clip. */
export function setTransition(clips: Clip[], id: string, t: Transition): Clip[] {
  return clips.map((c) => {
    if (c.id !== id) return c;
    if (isCut(t)) {
      const { transition: _drop, ...rest } = c;
      return rest;
    }
    return { ...c, transition: { ...t } };
  });
}
