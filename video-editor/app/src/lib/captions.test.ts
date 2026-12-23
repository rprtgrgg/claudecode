import { describe, expect, it } from "vitest";
import { captionAt, cues, fixKey, timelineWords } from "./captions";
import { emptyProject, type Word } from "./types";

const W = (word: string, start: number, end: number): Word => ({ word, start, end });

// Same case as sidecar/tests/test_polish.py, so preview and export agree.
function project() {
  const p = emptyProject("t");
  p.clips = [
    { id: "a", sourceId: "s", in: 10, out: 12, label: "", reason: "" },
    { id: "b", sourceId: "s", in: 2, out: 3, label: "", reason: "" },
  ];
  p.analysis = { s: { scenes: [], keep: [], transcript: [{ start: 0, end: 30, text: "", words: [
    W("Early", 2.1, 2.5), W("bit.", 2.5, 2.9), W("Hello", 10.1, 10.4), W("test", 10.5, 10.8),
    W("presenter", 10.85, 11.3), W("here.", 11.35, 11.8), W("Unused", 20, 21)] }] } };
  return p;
}

describe("captions", () => {
  it("follows the timeline order and times", () => {
    const words = timelineWords(project());
    expect(words.map((w) => w.word)).toEqual(["Hello", "test", "presenter", "here.", "Early", "bit."]);
    expect(words[0].start).toBeCloseTo(0.1);
    expect(words[4].start).toBeCloseTo(2.1);
  });
  it("groups words like the export does", () => {
    const words = timelineWords(project());
    expect(cues(words, 1920, 1080).map((c) => c.words.map((w) => w.word).join(" "))).toEqual(["Hello test presenter here.", "Early bit."]);
    expect(cues(words, 1080, 1920).map((c) => c.words.map((w) => w.word).join(" "))).toEqual(["Hello test", "presenter here.", "Early bit."]);
  });
  it("highlights the word being spoken", () => {
    const list = cues(timelineWords(project()), 1920, 1080);
    expect(captionAt(list, 0.9)).toMatchObject({ active: 2 });
    expect(captionAt(list, 5)).toBeNull();
  });
});

describe("caption corrections", () => {
  const project = () => {
    const p = emptyProject("t");
    p.clips = [{ id: "c1", sourceId: "s1", in: 0, out: 3, label: "", transition: { type: "cut", duration: 0 } } as never];
    p.analysis = { s1: { scenes: [], keep: [], transcript: [{ start: 0.5, end: 2.4, text: "", words: [
      { start: 0.5, end: 0.8, word: " Hindi" }, { start: 0.9, end: 1.2, word: " ako" },
      { start: 1.3, end: 1.7, word: " madeles" }, { start: 1.8, end: 2.4, word: " conflict" }] }] } };
    return p;
  };
  it("uses the corrected word, removes a cleared one, and keys match the engine", () => {
    const p = project();
    expect(fixKey("s1", 1.3)).toBe("s1|1.300"); // same as captions.py fix_key
    p.wordFixes = { [fixKey("s1", 1.3)]: "madalas", [fixKey("s1", 0.9)]: "" };
    const words = timelineWords(p);
    expect(words.map((w) => w.word)).toEqual(["Hindi", "madalas", "conflict"]);
    expect(words[1].heard).toBe("madeles");
  });
});
