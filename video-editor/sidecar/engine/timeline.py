"""Timeline helpers: assemble the draft and snap cuts to the music's beats."""

from __future__ import annotations

from . import beats as beats_mod

MIN_CLIP = 0.6


def assemble(picked: dict, candidates: list[dict]) -> list[dict]:
    by_id = {c["id"]: c for c in candidates}
    clips = []
    for i, item in enumerate(picked["clips"]):
        c = by_id[item["id"]]
        label = c["text"][:60] or f"{c['sourceName']} {c['start']:.1f}s"
        clips.append({
            "id": f"clip-{i + 1:03d}",
            "sourceId": c["sourceId"],
            "in": c["start"],
            "out": c["end"],
            "label": label,
            "reason": item.get("reason", ""),
        })
    return clips


def beat_sync(
    clips: list[dict],
    sources: dict[str, dict],
    beat_times: list[float],
    offset: float = 0.0,
    tolerance: float = 0.35,
) -> list[dict]:
    """Nudge each clip's out-point so every cut lands on a beat of the music.

    `beat_times` are positions in the music file; the music starts playing at `offset`,
    so a beat at time b is heard at timeline time b - offset. Out-points move by at most
    `tolerance` seconds, never below MIN_CLIP and never past the source's end.
    """
    if not beat_times:
        return clips
    timeline_beats = [b - offset for b in beat_times if b - offset > 0]
    t = 0.0
    out = []
    for clip in clips:
        clip = dict(clip)
        end_t = t + (clip["out"] - clip["in"])
        b = beats_mod.nearest_beat(timeline_beats, end_t)
        if b is not None and abs(b - end_t) <= tolerance:
            new_out = clip["out"] + (b - end_t)
            limit = sources.get(clip["sourceId"], {}).get("duration") or new_out
            new_out = min(new_out, limit)
            if new_out - clip["in"] >= MIN_CLIP:
                clip["out"] = round(new_out, 3)
        t += clip["out"] - clip["in"]
        out.append(clip)
    return out
