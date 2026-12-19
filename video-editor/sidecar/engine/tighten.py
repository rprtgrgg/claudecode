"""Tighter speech: cut long pauses, filler words and doubled words inside a stretch of talk.

Dead-air removal (silence.py) only drops silence between phrases. A human editor also
trims the hesitations inside sentences ("so, um, ... the thing is"). With Whisper's word
timings we can do the same: each candidate keeps a list of `parts`, the pieces of source
to play back to back, and the timeline turns them into quick jump cuts. Cuts only ever
fall in the gaps between words, so no word is clipped.
"""

from __future__ import annotations

import re

FILLERS = {"um", "umm", "uh", "uhh", "uhm", "erm", "er", "ah", "hmm", "mm", "mhm"}

# Longest pause kept inside speech, per setting ("off" keeps everything).
MAX_PAUSE = {"natural": 0.45, "tight": 0.25}
PAD_AFTER = 0.10   # keep this much after the last word before a cut
PAD_BEFORE = 0.06  # and this much before the next word
MIN_PART = 0.25    # never leave a piece of source shorter than this
MIN_REMOVE = 0.12  # not worth a cut below this


def _norm(word: str) -> str:
    return re.sub(r"[^\w']", "", word.lower())


def words_in(transcript: list[dict], start: float, end: float) -> list[dict]:
    """Words (source time) inside [start, end]: the middle is inside, or at least 0.1 s of the word is.

    Whisper often stretches the first word after a pause back into the silence ("Why" timed
    29.9-30.7 when it is spoken at 30.4), so a midpoint test alone would drop a word that is
    clearly audible in the clip, and the head trim would then clip it."""
    out = []
    for seg in transcript:
        if seg["end"] < start or seg["start"] > end:
            continue
        for w in seg.get("words") or []:
            if w["end"] <= w["start"]:
                continue
            mid = (w["start"] + w["end"]) / 2
            inside = min(end, w["end"]) - max(start, w["start"])
            if start <= mid <= end or inside >= 0.1:
                out.append(w)
    return out


def parts(start: float, end: float, words: list[dict], mode: str = "natural") -> list[tuple[float, float]]:
    """The pieces of [start, end] to keep after removing pauses, fillers and repeats."""
    max_pause = MAX_PAUSE.get(mode)
    if max_pause is None or len(words) < 2:
        return [(start, end)]

    # Drop fillers and the first of a doubled word ("the the"); remember where they were.
    spoken: list[dict] = []
    dropped_between: set[int] = set()  # index into `spoken` of the word *after* a drop
    for i, w in enumerate(words):
        n = _norm(w["word"])
        nxt = _norm(words[i + 1]["word"]) if i + 1 < len(words) else None
        if n in FILLERS or (n and n == nxt and len(n) > 1 and not n.isdigit()):
            dropped_between.add(len(spoken))
            continue
        spoken.append(w)
    if not spoken:
        return [(start, end)]

    removals: list[tuple[float, float]] = []
    # Leading / trailing hesitation inside the candidate.
    if spoken[0]["start"] - start > max_pause or 0 in dropped_between:
        removals.append((start, spoken[0]["start"] - PAD_BEFORE))
    for k in range(1, len(spoken)):
        a, b = spoken[k - 1], spoken[k]
        gap = b["start"] - a["end"]
        if gap > max_pause or k in dropped_between:
            removals.append((a["end"] + PAD_AFTER, b["start"] - PAD_BEFORE))
    if end - spoken[-1]["end"] > max_pause + PAD_AFTER:
        removals.append((spoken[-1]["end"] + PAD_AFTER, end))

    kept: list[tuple[float, float]] = []
    cursor, stop = start, end
    for r0, r1 in removals:
        r0, r1 = max(r0, cursor), min(r1, stop)
        if r1 - r0 < MIN_REMOVE:
            continue
        head, tail = r0 <= start + 1e-6, r1 >= end - 1e-6
        if tail:
            if r0 - cursor >= MIN_PART:
                stop = r0
            break
        if end - r1 < MIN_PART:
            continue
        if not head:
            if r0 - cursor < MIN_PART:
                continue
            kept.append((cursor, r0))
        cursor = r1
    kept.append((cursor, stop))
    return [(round(a, 3), round(b, 3)) for a, b in kept if b - a > 0]


def removed(words: list[dict], kept: list[tuple[float, float]]) -> dict[str, int]:
    """What a set of kept parts cut out of these words: filler words, repeated words and
    pauses (cuts with no word in them). For the auto-edit summary."""
    def is_kept(w: dict) -> bool:
        mid = (w["start"] + w["end"]) / 2
        return any(a <= mid <= b for a, b in kept)

    gone = [w for w in words if not is_kept(w)]
    fillers = sum(_norm(w["word"]) in FILLERS for w in gone)
    repeats = len(gone) - fillers
    word_cuts = 0
    for (a0, a1), (b0, b1) in zip(kept, kept[1:]):
        if any(a1 <= (w["start"] + w["end"]) / 2 <= b0 for w in gone):
            word_cuts += 1
    pauses = max(0, len(kept) - 1 - word_cuts)
    return {"fillers": fillers, "repeats": repeats, "pauses": pauses}
