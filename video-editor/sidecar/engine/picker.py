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
- Follow the user's style brief when one is given.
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


def _prompt(candidates: list[dict], target: float, style: str) -> str:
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
    brief = style.strip() or "No specific style: make a tight, engaging edit."
    return (
        f"Target duration: {target:.0f} seconds (available footage after silence removal: {total:.0f} s).\n"
        f"Style brief from the user: {brief}\n\n"
        f"Candidate segments (JSON):\n{json.dumps(rows, ensure_ascii=False)}"
    )


def pick_with_claude(candidates: list[dict], target: float, style: str, model: str | None = None) -> dict:
    import anthropic

    client = anthropic.Anthropic()  # ANTHROPIC_API_KEY is passed in by the desktop shell
    response = client.beta.messages.create(
        model=model or os.environ.get("AIVE_CLAUDE_MODEL") or DEFAULT_MODEL,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",  # if a request is declined, the API retries on a fallback model
        system=SYSTEM_PROMPT,
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": OUTPUT_SCHEMA}},
        messages=[{"role": "user", "content": _prompt(candidates, target, style)}],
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


def pick_heuristic(candidates: list[dict], target: float) -> dict:
    """Offline fallback: favour speech-dense, lively segments, then play them in source order."""
    def score(c: dict) -> float:
        words = len(c["text"].split())
        return c["speechRatio"] * 2 + c["loudness"] + min(words / max(c["duration"], 0.1), 4) * 0.25

    ranked = sorted(candidates, key=score, reverse=True)
    picked, total = [], 0.0
    for c in ranked:
        if total >= target:
            break
        if picked and total + c["duration"] > target * 1.1:
            continue
        picked.append(c)
        total += c["duration"]
    order = {c["sourceId"]: i for i, c in enumerate(candidates)}  # import order of sources
    picked.sort(key=lambda c: (order[c["sourceId"]], c["start"]))
    return _validate(
        {
            "title": "Draft edit",
            "notes": "Made offline with the built-in picker. Add a Claude API key in Settings for smarter picks.",
            "clips": [{"id": c["id"], "reason": "High speech density and energy"} for c in picked],
        },
        candidates,
        target,
        picker="heuristic",
    )


def pick(candidates: list[dict], target: float, style: str, use_claude: bool, model: str | None = None) -> dict:
    if not candidates:
        raise RuntimeError("Nothing to pick from: every file was silent or too short.")
    if use_claude and os.environ.get("ANTHROPIC_API_KEY"):
        try:
            return pick_with_claude(candidates, target, style, model)
        except Exception as exc:  # network, auth, refusal, bad JSON: fall back, but say so
            events.warn(f"Claude picker unavailable ({type(exc).__name__}: {str(exc)[:200]}); used the offline picker.")
    elif use_claude:
        events.warn("No Claude API key set; used the offline picker.")
    return pick_heuristic(candidates, target)
