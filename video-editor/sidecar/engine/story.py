"""Read the transcript like an editor, without Claude: whole sentences, best takes, a strong opener.

The offline picker scores footage on numbers (speech, loudness, shots). This module adds what a
human editor gets from the words themselves:

- **Takes.** People repeat a line until they get it right. Candidates whose words closely match
  another's are the same line said twice; a short one that matches the start of a longer one is
  a false start. Only the best take of each line is kept (complete, fewest fillers, later wins a tie,
  because the last take is usually the keeper).
- **Quality.** Complete sentences score higher; filler-heavy, trailing-off or "sorry, let me start
  again" moments score lower.
- **Sentence units.** A sentence that runs across two candidates (a shot cut or a pause in the
  middle) is picked as one unit, so a line is never cut off half way.
- **Hook and ending.** The punchiest complete line can open the edit; a sign-off ("thanks for
  watching") goes last.

All of it is plain text processing on the transcript the app already makes, on the user's computer.
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher

from .tighten import FILLERS

SOFT_FILLERS = {"like", "basically", "actually", "literally", "so", "okay", "ok", "right", "yeah", "well"}
RESTARTS = (
    "let me start again", "let me try that again", "let me start over", "start over", "start again",
    "one more time", "take two", "take 2", "wait wait", "scratch that", "let me redo",
    "is this recording", "is it recording", "are we rolling", "can you hear me",
)
# Only a restart when they open a short line ("Sorry, again.", "Oops."), not "Sorry to hear that...".
SHORT_RESTARTS = {"sorry", "oops", "wait", "hold", "hang", "again", "cut"}
OPENER_FLUFF = {"hi", "hello", "hey", "welcome", "so", "okay", "ok", "alright", "right", "um", "uh", "well"}
HOOK_WORDS = {
    "best", "worst", "secret", "secrets", "never", "always", "mistake", "mistakes", "why", "how",
    "free", "biggest", "only", "must", "amazing", "incredible", "stop", "you", "your", "easy",
    "fast", "simple", "truth", "favourite", "favorite", "love", "first", "most", "new", "today",
}
CLOSERS = (
    "thanks for watching", "thank you for watching", "thanks so much for watching", "see you next",
    "see you soon", "see you in the next", "bye", "subscribe", "that's it", "that's all", "that is all",
    "until next time", "catch you later",
)
STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "to", "of", "in", "on", "at", "for", "is", "it", "this",
    "that", "i", "we", "you", "be", "are", "was", "with", "my", "our", "your", "so", "just",
}

SAME_LINE = 0.72      # word-sequence similarity above which two candidates are the same line
FALSE_START = 0.8     # share of a short take's words that match the start of a longer one
JOIN_GAP = 0.6        # seconds: candidates closer than this can continue one sentence
MAX_UNIT = 9.0        # seconds: never glue more than this (run-on speech with no full stops)


def tokens(text: str) -> list[str]:
    return [w for w in (re.sub(r"[^\w']", "", t.lower()) for t in text.split()) if w]


def _has(text_lower: str, phrases: tuple[str, ...]) -> bool:
    return any(re.search(r"(?<![\w'])" + re.escape(p) + r"(?![\w'])", text_lower) for p in phrases)


def ends_sentence(text: str) -> bool:
    t = text.strip()
    if t.endswith(("...", "…")):  # trailing off is not an ending
        return False
    return bool(re.search(r"[.!?][\"')\]]*$", t))


def starts_sentence(text: str) -> bool:
    m = re.search(r"[A-Za-z0-9]", text)
    return bool(m) and not text.strip()[:1].islower() and not text.lstrip().startswith(("...", "…"))


def is_speech(c: dict) -> bool:
    return c.get("speechRatio", 0) >= 0.3 and len(tokens(c.get("text", ""))) >= 2


def quality(c: dict) -> float:
    """0 (unusable) .. 1 (a clean, complete line). Non-speech candidates are neutral (0.5)."""
    text = c.get("text", "")
    if not is_speech(c):
        return 0.5
    words = tokens(text)
    lower = text.lower()
    q = 0.4
    q += 0.2 if starts_sentence(text) else 0.0
    q += 0.25 if ends_sentence(text) else 0.0
    q += 0.15 if len(words) >= 5 else 0.0
    fillers = sum(w in FILLERS for w in words) + 0.5 * sum(w in SOFT_FILLERS for w in words)
    q -= min(0.4, 1.5 * fillers / len(words))
    if text.strip().endswith(("...", "…", "-", "—")):
        q -= 0.15
    if (_has(lower, RESTARTS) or (words[0] in SHORT_RESTARTS and len(words) <= 6)
            or all(w in OPENER_FLUFF or w in FILLERS for w in words)):
        q = min(q, 0.1)  # "sorry, let me start again", "okay so um hi": never worth keeping
    return round(max(0.0, min(1.0, q)), 3)


def hook_score(c: dict) -> float:
    """How good a line is to open on: complete, punchy, a question or a promise, not a greeting."""
    text = c.get("text", "")
    if not is_speech(c):
        return 0.0
    words = tokens(text)
    lower = text.lower()
    s = quality(c)
    if _has(lower, CLOSERS):
        return 0.0
    if words[0] in OPENER_FLUFF:
        s -= 0.3
    s += 0.25 if "?" in text or "!" in text else 0.0
    s += 0.2 if any(ch.isdigit() for ch in text) else 0.0
    s += min(0.3, 0.1 * sum(w in HOOK_WORDS for w in words))
    s += 0.15 if 5 <= len(words) <= 22 else -0.1
    return round(s, 3)


def is_closer(c: dict) -> bool:
    return is_speech(c) and _has(c.get("text", "").lower(), CLOSERS)


def _content(words: list[str]) -> list[str]:
    return [w for w in words if w not in FILLERS and w not in SOFT_FILLERS]


def repeated_takes(candidates: list[dict]) -> tuple[dict[str, str], set[str]]:
    """Candidates to drop because a better take of the same line exists (id -> reason), and the
    ids of the takes that won."""
    talk = [c for c in candidates if is_speech(c)]
    words = {c["id"]: _content(tokens(c["text"])) for c in talk}
    q = {c["id"]: quality(c) for c in talk}
    order = {c["id"]: i for i, c in enumerate(candidates)}
    drop: dict[str, str] = {}
    won: set[str] = set()
    for i, a in enumerate(talk):
        for b in talk[i + 1:]:
            wa, wb = words[a["id"]], words[b["id"]]
            if len(wa) < 3 or len(wb) < 3:
                continue
            short, long_ = (a, b) if len(wa) <= len(wb) else (b, a)
            ws, wl = words[short["id"]], words[long_["id"]]
            ratio = SequenceMatcher(None, wa, wb, autojunk=False).ratio()
            head = SequenceMatcher(None, ws, wl[: len(ws)], autojunk=False).ratio()
            if ratio >= SAME_LINE:
                # Same line twice: keep the cleaner one; on a near tie the later take.
                qa, qb = q[a["id"]], q[b["id"]]
                loser = a if qa < qb - 0.05 or (abs(qa - qb) <= 0.05 and order[a["id"]] < order[b["id"]]) else b
                drop.setdefault(loser["id"], "Repeated take (a better one is used)")
                won.add((b if loser is a else a)["id"])
            elif head >= FALSE_START and len(ws) <= 0.7 * len(wl) and not ends_sentence(short["text"]):
                drop.setdefault(short["id"], "False start (the full take is used)")
                won.add(long_["id"])
    return drop, won - set(drop)


def merged(unit: list[dict]) -> dict:
    """One candidate-like view of a unit (for scoring and comparing takes)."""
    dur = sum(c["duration"] for c in unit) or 1e-6
    first = unit[0]
    return {**first, "end": unit[-1]["end"], "duration": dur,
            "text": " ".join(c["text"] for c in unit if c["text"]).strip(),
            "speechRatio": sum(c["speechRatio"] * c["duration"] for c in unit) / dur,
            "loudness": sum(c["loudness"] * c["duration"] for c in unit) / dur}


def units(candidates: list[dict]) -> list[list[dict]]:
    """Group candidates so a sentence that spans several of them is picked whole.

    Candidates are taken in source order; one joins the previous unit when it follows directly
    (same source, no real gap) and the previous text had not finished its sentence."""
    out: list[list[dict]] = []
    for c in candidates:
        prev = out[-1][-1] if out else None
        if (prev is not None and prev["sourceId"] == c["sourceId"] and is_speech(prev) and is_speech(c)
                and 0 <= c["start"] - prev["end"] <= JOIN_GAP
                and not ends_sentence(prev["text"])
                and c["end"] - out[-1][0]["start"] <= MAX_UNIT):
            out[-1].append(c)
        else:
            out.append([c])
    return out
