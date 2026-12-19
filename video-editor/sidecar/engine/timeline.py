"""Timeline helpers: assemble the draft and snap cuts to the music's beats."""

from __future__ import annotations

from . import beats as beats_mod

MIN_CLIP = 0.6


def assemble(picked: dict, candidates: list[dict], transition: dict | None = None) -> list[dict]:
    """Clips in the picked order. Every picked moment after the first gets `transition`
    (into it). A moment tightened into several `parts` becomes that many clips joined by
    hard jump cuts; they share a `group` so beat sync treats them as one edit."""
    by_id = {c["id"]: c for c in candidates}
    use = transition if transition and transition.get("type", "cut") != "cut" and transition.get("duration", 0) > 0 else None
    clips = []
    for i, item in enumerate(picked["clips"]):
        c = by_id[item["id"]]
        label = c["text"][:60] or f"{c['sourceName']} {c['start']:.1f}s"
        parts = c.get("parts") or [[c["start"], c["end"]]]
        for j, (a, b) in enumerate(parts):
            clip = {
                "id": f"clip-{len(clips) + 1:03d}",
                "sourceId": c["sourceId"],
                "in": a,
                "out": b,
                "label": label if j == 0 else f"{label[:48]} (cont.)",
                "reason": item.get("reason", "") if j == 0 else "Tightened: pause or filler cut",
                "group": i + 1,
            }
            if use and i > 0 and j == 0:
                clip["transition"] = {"type": use["type"], "duration": float(use["duration"])}
            clips.append(clip)
    return clips


def beat_sync(
    clips: list[dict],
    sources: dict[str, dict],
    beat_times: list[float],
    offset: float = 0.0,
    tolerance: float | None = None,
    every: int = 1,
) -> list[dict]:
    """Nudge each clip's out-point so every cut lands on a beat of the music.

    `beat_times` are positions in the music file; the music starts playing at `offset`,
    so a beat at time b is heard at timeline time b - offset. `every` = N cuts only on
    every Nth beat counted from the first one (4 = on the bar). Out-points move by at most
    `tolerance` seconds (default: 0.35 s, or less than half the grid spacing), never below
    MIN_CLIP and never past the source's end.
    """
    if not beat_times:
        return clips
    every = max(1, int(every))
    grid = [b - offset for b in beat_times if b - offset >= -1e-3][::every]
    timeline_beats = [b for b in grid if b > 0]
    if tolerance is None:
        spacing = (grid[1] - grid[0]) if len(grid) > 1 else 0.5
        tolerance = max(0.35, min(0.45 * spacing, 1.0))
    t = 0.0
    out = []
    for k, clip in enumerate(clips):
        clip = dict(clip)
        end_t = t + (clip["out"] - clip["in"])
        # Jump cuts inside one tightened moment stay where the speech needs them.
        nxt = clips[k + 1] if k + 1 < len(clips) else None
        if nxt is not None and clip.get("group") is not None and nxt.get("group") == clip.get("group"):
            t = end_t
            out.append(clip)
            continue
        b = beats_mod.nearest_beat(timeline_beats, end_t)
        if b is not None and abs(b - end_t) <= tolerance:
            new_out = clip["out"] + (b - end_t)
            limit = sources.get(clip["sourceId"], {}).get("duration") or new_out
            # Never run into footage another clip already shows (no repeated moment).
            for other in clips:
                if other is not clips[k] and other["sourceId"] == clip["sourceId"] and clip["in"] < other["in"] < new_out + 1e-6:
                    limit = min(limit, other["in"])
            new_out = min(new_out, limit)
            if new_out - clip["in"] >= MIN_CLIP:
                clip["out"] = round(new_out, 3)
        t += clip["out"] - clip["in"]
        out.append(clip)
    return out
