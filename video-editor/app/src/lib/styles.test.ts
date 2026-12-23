import { describe, expect, it } from "vitest";
import stylesFile from "../../../assets/styles.json";
import manifestFile from "../../../assets/manifest.json";
import { transitionVeil } from "../components/Preview";
import { setAllTransitions, setTransition, styleSettings } from "./styles";
import { layout, splitAt } from "./timeline";
import { DEFAULT_SETTINGS, type Clip, type Manifest, type StylePreset } from "./types";

const manifest = { ...manifestFile, styles: stylesFile.styles } as unknown as Manifest;
const clip = (id: string, inp: number, out: number, extra: Partial<Clip> = {}): Clip => ({ id, sourceId: "s", in: inp, out, label: id, reason: "", ...extra });

describe("style presets", () => {
  it("only set known settings and pick music by mood", () => {
    for (const style of manifest.styles as StylePreset[]) {
      const patch = styleSettings(manifest, style);
      for (const key of Object.keys(patch)) expect(DEFAULT_SETTINGS).toHaveProperty(key);
      const track = manifest.music.find((m) => m.id === patch.musicId);
      expect(track?.moods).toContain(style.musicMood);
      expect(patch.stylePreset).toBe(style.id);
    }
    const cinematic = manifest.styles.find((s) => s.id === "cinematic")!;
    expect(styleSettings(manifest, cinematic)).toMatchObject({ colorPreset: "night-film", beatEvery: 4, musicId: "placeholder-cinematic", graphics: "film", letterbox: true });
  });

  it("apply a transition to every cut but the first, and a cut clears them", () => {
    const clips = [clip("a", 0, 2), clip("b", 2, 4), clip("c", 4, 6)];
    const withDissolve = setAllTransitions(clips, { type: "dissolve", duration: 0.5 });
    expect(withDissolve[0].transition).toBeUndefined();
    expect(withDissolve.slice(1).map((c) => c.transition?.type)).toEqual(["dissolve", "dissolve"]);
    expect(setAllTransitions(withDissolve, { type: "cut", duration: 0 }).every((c) => !("transition" in c))).toBe(true);
    const one = setTransition(withDissolve, "c", { type: "fadewhite", duration: 0.3 });
    expect(one.map((c) => c.transition?.type)).toEqual([undefined, "dissolve", "fadewhite"]);
  });

  it("splitting keeps the transition on the first half only", () => {
    const clips = [clip("a", 0, 2), clip("b", 10, 14, { transition: { type: "dissolve", duration: 0.5 } })];
    const out = splitAt(clips, 3, () => "b2");
    expect(out.map((c) => c.id)).toEqual(["a", "b", "b2"]);
    expect(out[1].transition?.type).toBe("dissolve");
    expect(out[2].transition).toBeUndefined();
  });

  it("previews a dip at the cut and end fades", () => {
    const placed = layout([clip("a", 0, 2), clip("b", 0, 2, { transition: { type: "fadeblack", duration: 1 } })]);
    expect(transitionVeil(placed, 2, false).opacity).toBeCloseTo(1);
    expect(transitionVeil(placed, 1, false).opacity).toBe(0);
    expect(transitionVeil(placed, 0, true).opacity).toBeCloseTo(1);
    expect(transitionVeil(placed, 1, true).opacity).toBe(0);
  });
});
