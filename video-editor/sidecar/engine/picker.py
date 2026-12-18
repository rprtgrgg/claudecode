"""Choose which candidate segments make the cut, and in what order.

Claude reads only text and numbers (transcript snippets, timings, shot numbers, loudness):
no video or audio leaves the user's machine. Without an API key, or if the call fails, a
simple offline heuristic produces the draft instead so the app always works.
"""

from __future__ import annotations

import json
import os

from . import events

DEFAULT_MODEL = "claude-opus-5-5"

SYSTEM_PROMPT = """You are a professional video editor making a first-cut draft from raw footage.
You receive candidate segments that already have silence removed and do not cross a camera cut.
Each has an id, source file, timing, shot number, a transcript snippet (may be empty for b-roll
or footage without speech), how much of it is speech, and average loudness.

Choose the segments for the draft and put them in the order they should play.
- Aim for a total duration close to the requested target; never exceed it by more than 10%.
- Keep a clear story: a hook first, then the substance, then a natural ending.
- Prefer complete thoughts; skip false starts, repeated takes (keep the best one), filler, and
  off-topic chatter.
- Segments without speech can be used as b-roll to give the edit breathing room.
- Follow the style preset and the user's style brief when given.
Give a short reason for each choice. Only use ids from the list."""

OUTPUT_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string", "description": "A short working title for the edit."},
        "clips": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "reason": {"type": "string"},
                },
                "required": ["id", "reason"],
                "additionalProperties": False,
            },
        },
        "notes": {"type": "string", "description": "One or two sentences for the user about the draft."},
    },
    "required": ["title", "clips", "notes"],
    "additionalProperties": False,
}


def _prompt(candidates: list[dict], target: float, brief: str, style: dict | None = None, pacing: tuple[float, float] | None = None) -> str:
    rows = [
        {
            "id": c["id"],
            "source": c["sourceName"],
            "start": c["start"],
            "end": c["end"],
            "duration": c["duration"],
            "shot": c["shot"],
            "speech": c["speechRatio"],
            "loudness": c["loudness"],
            "transcript": c["text"][:600],
        }
        for c in candidates
    ]
    total = sum(c["duration"] for c in candidates)
    lines = [f"Target duration: {target:.0f} seconds (available footage after silence removal: {total:.0f} s)."]
    if style and style.get("name"):
        lines.append(f"Style preset: {style['name']}. {style.get('brief', '')}".strip())
        if style.get("order") == "hook":
            lines.append("Open with the single most gripping segment, even if it comes from later in the footage.")
        elif style.get("order") == "chronological":
            lines.append("Keep segments in the order they were filmed unless the story clearly needs otherwise.")
        if style.get("maxPerShot", 99) <= 1:
            lines.append("Use at most one segment from any one shot; variety matters.")
    if pacing:
        lines.append(f"Pacing: segments are {pacing[0]:g}-{pacing[1]:g} s long; use as many as the target needs.")
    lines.append(f"Style brief from the user: {brief.strip() or 'none'}")
    lines.append("If the user's brief and the preset disagree, follow the user.")
    return "\n".join(lines) + f"\n\nCandidate segments (JSON):\n{json.dumps(rows, ensure_ascii=False)}"


def pick_with_claude(
    candidates: list[dict], target: float, brief: str, model: str | None = None,
    style: dict | None = None, pacing: tuple[float, float] | None = None,
) -> dict:
    import anthropic

    client = anthropic.Anthropic()  # ANTHROPIC_API_KEY is passed in by the desktop shell
    response = client.beta.messages.create(
        model=model or os.environ.get("AIVE_CLAUDE_MODEL") or DEFAULT_MODEL,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",  # if a request is declined, the API retries on a fallback model
        system=SYSTEM_PROMPT,
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": OUTPUT_SCHEMA}},
        messages=[{"role": "user", "content": _prompt(candidates, target, brief, style, pacing)}],
    )
    if response.stop_reason == "refusal":
        raise RuntimeError("Claude declined this request.")
    if response.stop_reason == "max_tokens":
        raise RuntimeError("Claude's answer was cut off (too many candidates).")
    text = "".join(b.text for b in response.content if b.type == "text")
    data = json.loads(text)
    return _validate(data, candidates, target, picker="claude", model=response.model)


def _validate(data: dict, candidates: list[dict], target: float, picker: str, model: str | None = None) -> dict:
    by_id = {c["id"]: c for c in candidates}
    seen = set()
    chosen = []
    total = 0.0
    for item in data.get("clips", []):
        cid = item.get("id")
        if cid not in by_id or cid in seen:
            continue
        cand = by_id[cid]
        if chosen and total + cand["duration"] > target * 1.1:
            continue
        seen.add(cid)
        chosen.append({"id": cid, "reason": str(item.get("reason", ""))[:300]})
        total += cand["duration"]
    if not chosen:
        raise RuntimeError("The picker returned no usable segments.")
    return {
        "picker": picker,
        "model": model,
        "title": str(data.get("title", ""))[:120],
        "notes": str(data.get("notes", ""))[:600],
        "clips": chosen,
    }


def pick_heuristic(candidates: list[dict], target: float, style: dict | None = None) -> dict:
    """Offline fallback, steered by the style's weights:
    speech  - talk-dense segments with many words per second
    energy  - loud, lively segments
    visual  - segments without talk (b-roll, scenery)
    `maxPerShot` limits picks from one shot (variety); `order` is "chronological" or
    "hook" (strongest segment first, the rest in filmed order)."""
    w = {"speech": 1.0, "energy": 0.5, "visual": 0.2, "maxPerShot": 99, "order": "chronological", **(style or {})}
    loud_max = max((c["loudness"] for c in candidates), default=0.0) or 1.0

    def score(c: dict) -> float:
        wps = len(c["text"].split()) / max(c["duration"], 0.1)
        speech = (c["speechRatio"] + min(wps / 3.0, 1.0)) / 2
        return w["speech"] * speech + w["energy"] * c["loudness"] / loud_max + w["visual"] * (1 - c["speechRatio"])

    ranked = sorted(candidates, key=score, reverse=True)
    picked, total, per_shot = [], 0.0, {}
    # First pass: variety (at most maxPerShot from any one shot). Second pass: if the
    # footage has too few shots for that (one long take to camera), fill up to the target.
    for limit in (w["maxPerShot"], float("inf")):
        for c in ranked:
            if total >= target:
                break
            if c in picked or (picked and total + c["duration"] > target * 1.1):
                continue
            shot = (c["sourceId"], c["shot"])
            if per_shot.get(shot, 0) >= limit:
                continue
            per_shot[shot] = per_shot.get(shot, 0) + 1
            picked.append(c)
            total += c["duration"]
    order = {c["sourceId"]: i for i, c in enumerate(candidates)}  # import order of sources
    hook = picked[0] if (w["order"] == "hook" and picked) else None
    picked.sort(key=lambda c: (order[c["sourceId"]], c["start"]))
    if hook:
        picked.remove(hook)
        picked.insert(0, hook)
    name = (style or {}).get("name")
    return _validate(
        {
            "title": "Draft edit",
            "notes": ("Made offline with the built-in picker"
                      + (f", tuned for the {name} style" if name else "")
                      + ". Add a Claude API key in Settings for smarter picks."),
            "clips": [{"id": c["id"], "reason": "Strongest opening moment" if c is hook else _reason(c, w)} for c in picked],
        },
        candidates,
        target,
        picker="heuristic",
    )


def _reason(c: dict, w: dict) -> str:
    if c["speechRatio"] < 0.2:
        return "Visual moment without talk (b-roll)"
    if w["energy"] > w["speech"]:
        return "Lively, high-energy moment"
    return "Clear, speech-dense moment"


def pick(
    candidates: list[dict], target: float, brief: str, use_claude: bool, model: str | None = None,
    style: dict | None = None, pacing: tuple[float, float] | None = None,
) -> dict:
    if not candidates:
        raise RuntimeError("Nothing to pick from: every file was silent or too short.")
    if use_claude and os.environ.get("ANTHROPIC_API_KEY"):
        try:
            return pick_with_claude(candidates, target, brief, model, style, pacing)
        except Exception as exc:  # network, auth, refusal, bad JSON: fall back, but say so
            events.warn(f"Claude picker unavailable ({type(exc).__name__}: {str(exc)[:200]}); used the offline picker.")
    elif use_claude:
        events.warn("No Claude API key set; used the offline picker.")
    return pick_heuristic(candidates, target, style)
