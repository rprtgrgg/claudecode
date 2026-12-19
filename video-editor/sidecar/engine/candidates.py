"""Turn per-source analysis into candidate segments the picker can choose from.

A candidate is a stretch of footage that survived dead-air removal, does not cross a shot
cut, and is short enough to be a single edit (long stretches are split at sentence ends).
The style's pacing sets the bounds: an upbeat edit wants 1-3 s pieces, a tutorial 2-20 s.
"""

from __future__ import annotations

import numpy as np

from . import tighten
from . import visual as visual_mod

MIN_LEN = 1.0
MAX_LEN = 12.0
BROLL_MAX = 4.5  # longest piece of footage without talking


def _split_at(ranges: list[tuple[float, float]], cuts: list[float]) -> list[tuple[float, float]]:
    out = []
    for start, end in ranges:
        points = [c for c in cuts if start < c < end]
        edges = [start, *points, end]
        out.extend((edges[i], edges[i + 1]) for i in range(len(edges) - 1))
    return out


def _split_long(
    piece: tuple[float, float], sentence_ends: list[float], min_len: float = MIN_LEN, max_len: float = MAX_LEN
) -> list[tuple[float, float]]:
    start, end = piece
    out = []
    while end - start > max_len:
        # Prefer the last sentence end that leaves a piece between min_len and max_len,
        # and never leave a remainder shorter than min_len.
        options = [t for t in sentence_ends if start + min_len <= t <= start + max_len and end - t >= min_len]
        if options:
            cut = options[-1]
        else:
            n = int(np.ceil((end - start) / max_len))  # even pieces, all within bounds
            cut = start + (end - start) / n
        out.append((start, cut))
        start = cut
    out.append((start, end))
    return out


def _overlap(a0: float, a1: float, b0: float, b1: float) -> float:
    return max(0.0, min(a1, b1) - max(a0, b0))


def build(
    source: dict,
    keep: list[tuple[float, float]],
    cuts: list[float],
    transcript: list[dict],
    levels: np.ndarray | None,
    levels_fps: float,
    min_len: float = MIN_LEN,
    max_len: float = MAX_LEN,
    tighten_mode: str = "off",
    visual: dict | None = None,
) -> list[dict]:
    min_len = max(0.3, float(min_len))
    max_len = max(min_len * 2, float(max_len))  # so even splits never fall below min_len
    sentence_ends = [s["end"] for s in transcript]
    pieces: list[tuple[float, float]] = []
    for p in _split_at(keep, cuts):
        talk = sum(_overlap(p[0], p[1], s["start"], s["end"]) for s in transcript)
        if talk < 0.2 * (p[1] - p[0]):
            # No talking: short b-roll pieces (2-4.5 s) so the picker can choose the lively moments
            # instead of playing long stretches of the same thing.
            b_min, b_max = max(min_len, 2.0), min(max_len, BROLL_MAX)
            pieces.extend(_split_long(p, [], b_min, max(b_max, b_min * 2)))
        else:
            pieces.extend(_split_long(p, sentence_ends, min_len, max_len))

    shot_starts = [0.0, *cuts]
    result = []
    for i, (start, end) in enumerate(p for p in pieces if p[1] - p[0] >= min_len):
        dur = end - start
        segs = [s for s in transcript if _overlap(start, end, s["start"], s["end"]) > 0.5 * max(0.01, s["end"] - s["start"])]
        speech = sum(_overlap(start, end, s["start"], s["end"]) for s in transcript)
        loud = 0.0
        if levels is not None and levels.size:
            a, b = int(start * levels_fps), max(int(start * levels_fps) + 1, int(end * levels_fps))
            loud = float(np.mean(levels[a:b])) if a < levels.size else 0.0
        # The words actually inside this piece (a sentence split in two gives each half its own
        # words); older cached transcripts without word timings fall back to whole segments.
        in_words = tighten.words_in(transcript, start, end)
        text = " ".join(w["word"].strip() for w in in_words) if in_words else " ".join(s["text"] for s in segs)
        text = " ".join(text.split())
        # Tighter speech: the pieces of source actually played (pauses/fillers cut out).
        parts = [(start, end)]
        if dur > 0 and speech / dur > 0.3:
            parts = tighten.parts(start, end, in_words, tighten_mode)
        played = sum(b - a for a, b in parts)
        trimmed = tighten.removed(in_words, parts) if len(parts) > 1 else {"fillers": 0, "repeats": 0, "pauses": 0}
        result.append({
            "id": f"{source['id']}-{i:03d}",
            "sourceId": source["id"],
            "sourceName": source.get("name", ""),
            "start": round(start, 3),
            "end": round(end, 3),
            "duration": round(played, 3),
            "parts": [[a, b] for a, b in parts],
            "trimmed": trimmed,
            "shot": int(np.searchsorted(shot_starts, start, side="right")),
            "text": text,
            "speechRatio": round(min(1.0, speech / dur), 3) if dur > 0 else 0.0,
            "loudness": round(loud, 3),
            **({"look": visual_mod.span(visual, start, end)} if visual else {}),
        })
    return result
