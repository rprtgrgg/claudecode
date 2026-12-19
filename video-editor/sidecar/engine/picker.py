"""Choose which candidate segments make the cut, and in what order.

Claude reads only text and numbers (transcript snippets, timings, shot numbers, loudness):
no video or audio leaves the user's machine. Without an API key, or if the call fails, a
built-in offline picker (which also reads the transcript, see story.py) makes the draft, so
the app gives a good edit with no key and no internet.
"""

from __future__ import annotations

import json
import os

from . import events, story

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
            **({"motion": c["look"]["motion"], "sharpness": c["look"]["sharp"]} if c.get("look") else {}),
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


def _repeats(unit: list[dict], picked: list[list[dict]]) -> bool:
    """A piece without talking that shows the same thing as one already picked."""
    from . import visual
    mine = [c for c in unit if c.get("look") and not story.is_speech(c)]
    return any(c["sourceId"] == p["sourceId"] and visual.looks_alike(c["look"], p["look"])
               for c in mine for u in picked for p in u if p.get("look") and not story.is_speech(p))


def _touches(unit: list[dict], picked: list[list[dict]]) -> bool:
    """A piece that starts where a picked one ends, or ends where one starts (same footage)."""
    return any(c["sourceId"] == p["sourceId"] and (abs(c["start"] - p["end"]) < 0.05 or abs(p["start"] - c["end"]) < 0.05)
               for c in unit for u in picked for p in u)


def pick_heuristic(candidates: list[dict], target: float, style: dict | None = None) -> dict:
    """Offline picker: no API key, no internet. Steered by the style's weights:
    speech  - talk-dense segments, cleaner lines (whole sentences, few fillers) score higher
    energy  - loud, lively segments
    visual  - segments without talk (b-roll, scenery)
    It also reads the transcript (story.py): keeps only the best take of a repeated line, drops
    false starts and throat-clearing, picks sentences that span two segments as one unit, ends
    on a sign-off when there is one, and opens on the strongest line for "hook" styles (and as a
    teaser for styles with `coldOpen`). `maxPerShot` limits picks from one shot (variety);
    `order` is "chronological" or "hook"."""
    w = {"speech": 1.0, "energy": 0.5, "visual": 0.2, "maxPerShot": 99, "order": "chronological",
         "coldOpen": False, **(style or {})}
    loud_max = max((c["loudness"] for c in candidates), default=0.0) or 1.0

    # Sentences that run across pieces are one unit; takes are compared unit by unit.
    all_units = story.units(candidates)
    view = {id(u): story.merged(u) for u in all_units}
    dropped, best_takes = story.repeated_takes([view[id(u)] for u in all_units])
    units = [u for u in all_units
             if view[id(u)]["id"] not in dropped
             and not (story.is_speech(view[id(u)]) and story.quality(view[id(u)]) < 0.15)]
    if not units:
        units = all_units

    # Footage without talking is judged by its picture: lively (movement), sharp, not a repeat.
    motions = sorted(c["look"]["motion"] for c in candidates if c.get("look"))
    motion_ref = (motions[int(len(motions) * 0.9)] if motions else 0.0) or 1.0

    def look_score(c: dict) -> float:
        look = c.get("look")
        if not look:
            return 0.5
        return 0.65 * min(1.0, look["motion"] / motion_ref) + 0.35 * look["sharp"]

    quiet_edit = all(not story.is_speech(c) for c in candidates)

    def score(c: dict) -> float:
        wps = len(c["text"].split()) / max(c["duration"], 0.1)
        speech = (c["speechRatio"] + min(wps / 3.0, 1.0)) / 2
        visual = w["visual"] * (1 - c["speechRatio"]) * (0.4 + look_score(c))
        if quiet_edit:  # nothing is said anywhere: the picture decides
            visual = (1 - c["speechRatio"]) * (0.2 + look_score(c))
        s = w["speech"] * speech + w["energy"] * c["loudness"] / loud_max + visual
        if story.is_speech(c):
            s += w["speech"] * (story.quality(c) - 0.5)
            if story.is_closer(c):
                s += 0.3 * w["speech"]
        return s

    def unit_score(u: list[dict]) -> float:
        return score(view[id(u)])

    ranked = sorted(units, key=unit_score, reverse=True)
    picked: list[list[dict]] = []
    total, per_shot = 0.0, {}
    # First pass: variety (at most maxPerShot from any one shot). Second pass: if the
    # footage has too few shots for that (one long take to camera), fill up to the target.
    # In between, pieces of the same shot that touch one already in are held back, so a long
    # quiet shot is not simply played through in slices while other moments wait.
    for limit, spread in ((w["maxPerShot"], True), (float("inf"), True), (float("inf"), False)):
        for u in ranked:
            if total >= target:
                break
            dur = sum(c["duration"] for c in u)
            if any(u is p for p in picked) or (picked and total + dur > target * 1.1):
                continue
            shots = {(c["sourceId"], c["shot"]) for c in u}
            if any(per_shot.get(s, 0) >= limit for s in shots):
                continue
            if limit != float("inf") and _repeats(u, picked):
                continue  # looks just like a piece already in: only if there is nothing else
            if spread and not story.is_speech(view[id(u)]) and _touches(u, picked):
                continue
            for s in shots:
                per_shot[s] = per_shot.get(s, 0) + 1
            picked.append(u)
            total += dur

    order = {c["sourceId"]: i for i, c in enumerate(candidates)}  # import order of sources
    opener = None
    if picked and w["order"] == "hook":
        # Energy styles open on the liveliest moment, talk styles on the punchiest line.
        talk = w["speech"] / max(w["speech"] + w["energy"], 1e-6)
        opener = max(picked, key=lambda u: unit_score(u) + talk * story.hook_score(view[id(u)]))
    elif picked and w["coldOpen"]:
        best = max(picked, key=lambda u: story.hook_score(view[id(u)]))
        if story.hook_score(view[id(best)]) >= 0.9:
            opener = best
    picked.sort(key=lambda u: (order[u[0]["sourceId"]], u[0]["start"]))
    closer = next((u for u in reversed(picked) if story.is_closer(view[id(u)]) and u is not opener), None)
    if closer and len(picked) > 1:
        picked.remove(closer)
        picked.append(closer)
    if opener is not None and picked[0] is not opener:
        # A question opens with its answer: take the unit straight after it along.
        k = next(i for i, u in enumerate(picked) if u is opener)
        lead = [opener]
        nxt = picked[k + 1] if k + 1 < len(picked) else None
        if (nxt is not None and nxt is not closer and view[id(opener)]["text"].rstrip().endswith("?")
                and nxt[0]["sourceId"] == opener[-1]["sourceId"] and 0 <= nxt[0]["start"] - opener[-1]["end"] <= 1.0):
            lead.append(nxt)
        for u in lead:
            picked.remove(u)
        picked[0:0] = lead
    else:
        opener = opener if (opener is not None and picked[0] is opener) else None

    def reason(c: dict, u: list[dict]) -> str:
        if u is opener and c is u[0]:
            return "Strong opening line" if story.is_speech(view[id(u)]) else "Strongest opening moment"
        if u is closer and c is u[-1]:
            return "Natural ending"
        if u[0]["id"] in best_takes:
            return "Best take of a repeated line"
        if len(u) > 1:
            return "Whole sentence kept together"
        if story.is_speech(c) and story.ends_sentence(c["text"]) and w["speech"] >= w["energy"]:
            return "Complete, clear line"
        return _reason(c, w)

    name = (style or {}).get("name")
    extras = []
    left_out = len(all_units) - len(units)
    if left_out:
        extras.append(f"left out {left_out} repeated take{'s' if left_out != 1 else ''}, false start"
                      f"{'s' if left_out != 1 else ''} or restart{'s' if left_out != 1 else ''}")
    if opener is not None and story.is_speech(view[id(opener)]):
        extras.append("opened on the strongest line")
    retakes = sum(1 for u in all_units if view[id(u)]["id"] in dropped)
    result = _validate(
        {
            "title": "Draft edit",
            "notes": ("Made on this computer by the built-in editor"
                      + (f", tuned for the {name} style" if name else "")
                      + (": " + " and ".join(extras) if extras else "")
                      + ". No Claude key needed; adding one is optional."),
            "clips": [{"id": c["id"], "reason": reason(c, u)} for u in picked for c in u],
        },
        candidates,
        target,
        picker="heuristic",
    )
    result["leftOut"] = {"retakes": retakes, "weak": left_out - retakes}
    if opener is not None and story.is_speech(view[id(opener)]):
        result["openedOn"] = view[id(opener)]["text"][:120]
    return result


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
