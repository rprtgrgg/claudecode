import { describe, expect, it } from "vitest";
import { canResize, clipAt, layout, moveClip, removeClip, resizeClip, splitAt, totalDuration } from "./timeline";
import type { Clip, Source } from "./types";

const clips: Clip[] = [
  { id: "a", sourceId: "s", in: 10, out: 12, label: "", reason: "" }, // 0-2
  { id: "b", sourceId: "s", in: 20, out: 23, label: "", reason: "" }, // 2-5
  { id: "c", sourceId: "t", in: 0, out: 1, label: "", reason: "" }, // 5-6
];
const sources: Record<string, Source> = {
  s: { id: "s", path: "/s.mp4", name: "s", duration: 30 },
  t: { id: "t", path: "/t.mp4", name: "t", duration: 1.5 },
};

describe("timeline", () => {
  it("lays clips back to back", () => {
    expect(layout(clips).map((p) => [p.start, p.end])).toEqual([[0, 2], [2, 5], [5, 6]]);
    expect(totalDuration(clips)).toBe(6);
    expect(clipAt(clips, 2.5)?.clip.id).toBe("b");
    expect(clipAt(clips, 6)?.clip.id).toBe("c");
  });

  it("trims the in-point from the left edge", () => {
    const next = resizeClip(clips, sources, "b", "left", 2.5, 5);
    expect(next[1]).toMatchObject({ in: 20.5, out: 23 });
    expect(layout(next)[2].start).toBe(4.5); // track closes up
  });

  it("extends the out-point from the right edge but not past the source", () => {
    expect(resizeClip(clips, sources, "c", "right", 5, 7)[2]).toMatchObject({ in: 0, out: 1.5 });
    expect(canResize(clips, sources, "c", "right", 5, 7)).toBe(false);
    expect(canResize(clips, sources, "c", "right", 5, 6.4)).toBe(true);
  });

  it("cannot trim before the start of the source", () => {
    expect(canResize(clips, sources, "c", "left", 4.5, 6)).toBe(false);
  });

  it("reorders on drop by centre position", () => {
    expect(moveClip(clips, "c", 0, 1).map((c) => c.id)).toEqual(["c", "a", "b"]);
    expect(moveClip(clips, "a", 4, 6).map((c) => c.id)).toEqual(["b", "a", "c"]); // centre 5 < c's middle 5.5
    expect(moveClip(clips, "a", 5, 7).map((c) => c.id)).toEqual(["b", "c", "a"]);
    expect(moveClip(clips, "a", 1.5, 3.5)).toBe(clips); // not past b's middle: unchanged
  });

  it("splits at the playhead and deletes", () => {
    const next = splitAt(clips, 3, () => "b2");
    expect(next.map((c) => [c.id, c.in, c.out])).toEqual([["a", 10, 12], ["b", 20, 21], ["b2", 21, 23], ["c", 0, 1]]);
    expect(totalDuration(next)).toBe(6);
    expect(removeClip(next, "b2").map((c) => c.id)).toEqual(["a", "b", "c"]);
    expect(splitAt(clips, 2.05, () => "x")).toBe(clips); // too close to an edge: no-op
  });
});
