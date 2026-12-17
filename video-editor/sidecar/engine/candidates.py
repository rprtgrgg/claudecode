"""Turn per-source analysis into candidate segments the picker can choose from.

A candidate is a stretch of footage that survived dead-air removal, does not cross a shot
cut, and is short enough to be a single edit (long stretches are split at sentence ends).
"""

from __future__ import annotations

import numpy as np

MIN_LEN = 1.0
MAX_LEN = 12.0


def _split_at(ranges: list[tuple[float, float]], cuts: list[float]) -> list[tuple[float, float]]:
    out = []
    for start, end in ranges:
        points = [c for c in cuts if start < c < end]
        edges = [start, *points, end]
        out.extend((edges[i], edges[i + 1]) for i in range(len(edges) - 1))
    return out


def _split_long(piece: tuple[float, float], sentence_ends: list[float]) -> list[tuple[float, float]]:
    start, end = piece
    out = []
    while end - start > MAX_LEN:
        # Prefer the last sentence end that leaves a piece between MIN_LEN and MAX_LEN.
        options = [t for t in sentence_ends if start + MIN_LEN * 2 <= t <= start + MAX_LEN]
        cut = options[-1] if options else start + MAX_LEN * 0.75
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
) -> list[dict]:
    sentence_ends = [s["end"] for s in transcript]
    pieces: list[tuple[float, float]] = []
    for p in _split_at(keep, cuts):
        pieces.extend(_split_long(p, sentence_ends))

    shot_starts = [0.0, *cuts]
    result = []
    for i, (start, end) in enumerate(p for p in pieces if p[1] - p[0] >= MIN_LEN):
        dur = end - start
        segs = [s for s in transcript if _overlap(start, end, s["start"], s["end"]) > 0.5 * max(0.01, s["end"] - s["start"])]
        speech = sum(_overlap(start, end, s["start"], s["end"]) for s in transcript)
        loud = 0.0
        if levels is not None and levels.size:
            a, b = int(start * levels_fps), max(int(start * levels_fps) + 1, int(end * levels_fps))
            loud = float(np.mean(levels[a:b])) if a < levels.size else 0.0
        result.append({
            "id": f"{source['id']}-{i:03d}",
            "sourceId": source["id"],
            "sourceName": source.get("name", ""),
            "start": round(start, 3),
            "end": round(end, 3),
            "duration": round(dur, 3),
            "shot": int(np.searchsorted(shot_starts, start, side="right")),
            "text": " ".join(s["text"] for s in segs).strip(),
            "speechRatio": round(min(1.0, speech / dur), 3) if dur > 0 else 0.0,
            "loudness": round(loud, 3),
        })
    return result
