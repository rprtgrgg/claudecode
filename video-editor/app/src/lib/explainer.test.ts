import { describe, expect, it } from "vitest";
import { timelineWords } from "./captions";
import { cardMotion, checklist, phrases, HOOK_END } from "./explainer";
import { emptyProject, type Word } from "./types";

// Same lines as sidecar/tests/test_graphics.py / test_explainer.py, so preview and export agree.
const LINES: [number, string][] = [
  [0.5, "Hi, I'm Sam Tester from the Test Garden Club."],
  [4.0, "Here are 3 easy tips for happy test plants."],
  [8.0, "Step 1, water it twice a week."],
  [10.5, "Step 2, give it lots of bright light."],
  [14.0, "This is the best secret for test plants."],
  [18.0, "Thanks for watching!"],
];

function project(withSteps = true) {
  const p = emptyProject("t");
  p.clips = [{ id: "c1", sourceId: "s", in: 0, out: 21, label: "", reason: "" }];
  const transcript = LINES.filter(([, text]) => withSteps || !text.startsWith("Step")).map(([start, text]) => {
    const words: Word[] = [];
    let t = start;
    for (const w of text.split(" ")) {
      words.push({ word: " " + w, start: Math.round(t * 100) / 100, end: Math.round((t + 0.3) * 100) / 100 });
      t += 0.35;
    }
    return { start, end: t, text, words };
  });
  p.analysis = { s: { scenes: [], keep: [], transcript } };
  return p;
}

describe("explainer look", () => {
  it("splits speech into short phrases with a key word", () => {
    const ph = phrases(timelineWords(project()));
    expect(ph.every((p) => p.words.length >= 1 && p.words.length <= 3)).toBe(true);
    const keys = new Set(ph.filter((p) => p.key !== null).map((p) => p.words[p.key!].replace(/[.,!]/g, "")));
    expect(keys.has("3")).toBe(true);
    expect(keys.has("best")).toBe(true);
    expect(keys.has("the")).toBe(false);
  });
  it("recaps the strongest sentences when there are no steps", () => {
    expect(checklist(project(false))).toEqual(["Here are 3 easy tips for happy test plants", "This is the best secret for test plants"]);
  });
  it("keeps the card off screen during the hook, then slides it in", () => {
    expect(cardMotion(1, [HOOK_END], 99, true).x).toBeGreaterThan(2);
    expect(cardMotion(HOOK_END + 0.05, [HOOK_END], 99, true).x).toBeGreaterThan(0.5);
    expect(cardMotion(5, [HOOK_END], 99, true).x).toBe(0);
  });
});
