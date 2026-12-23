"""Motion graphics, made on the user's computer: no Claude, no internet, no extra software.

Everything is drawn by libass (the subtitle renderer inside FFmpeg) from an ASS script, using its
animation tags (\\move, \\t, \\fad, \\fsp, vector drawings), plus two FFmpeg filters for the film
look (letterbox bars and grain). That is the same path the captions already use, so it works in
the Windows build with nothing extra to install.

Three looks ("templates"), chosen by the edit style:
  film   - like a short film or travel film: a centred serif title that slowly opens up, an end
           title, letterbox bars, film grain, no pop-ups. (Cinematic, Travel)
  clean  - tidy and readable: a title with an accent line, name/step labels on a dark box,
           numbers called out, a calm end card. (Storytelling, Tutorial)
  bold   - social video: a title that pops in on a yellow box, sliding name/step labels, words
           that pop up on a star burst, bouncy captions, a "Thanks for watching" end card.
           (Upbeat, Vlog, and the default)
  explainer - a dark, fully animated reel: short phrase captions with the key word in a blue
           selection box, the clip on a tilted floating card, a "2/5" list counter and a
           checklist end card. (Explainer; see explainer.py)

The auto-edit places name labels, step labels and pop-ups from the transcript (plan()); they are
anchored to a clip, so they move with it if the user reorders the timeline. The title and end card
are worked out at render time from the settings.
"""

from __future__ import annotations

import math
import re

from . import explainer

TEMPLATES = ("film", "clean", "bold", "explainer")
BY_STYLE = {"cinematic": "film", "travel": "film", "storytelling": "clean", "tutorial": "clean",
            "upbeat": "bold", "vlog": "bold", "headshot": "bold", "explainer": "explainer"}

TITLE_START = 0.15
END_LEN = 2.6
MIN_END = 1.2  # the end card waits for the last words, but shows for at least this long
END_Y = 0.74  # end card text: low in the frame, under the speaker's face
LOWER_LEN = 3.2
POP_LEN = 0.95
KEYWORD_GAP = 6.0  # bold look: a key word pops up when nothing else has for this long
MIN_POP_GAP = {"bold": 4.0, "clean": 8.0}
LOWER_GAP = 0.4  # seconds between one label going and the next arriving
MIN_LOWER = 1.6  # shortest time a label stays up

GOLD = "&H0000D7FF&"          # #FFD700 in ASS (BGR)
WHITE = "&H00FFFFFF&"
BLACK = "&H00000000&"

NUMBER_WORDS = {"two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "hundred",
                "thousand", "million", "billion", "half", "double", "triple"}
UNITS = {"%", "percent", "minutes", "minute", "seconds", "hours", "days", "weeks", "months", "years",
         "times", "dollars", "euros", "pounds", "steps", "ways", "tips", "things", "out", "x"}
STRONG = {"best", "worst", "secret", "never", "always", "free", "biggest", "mistake", "mistakes",
          "amazing", "incredible", "easy", "fast", "simple", "huge", "important", "perfect", "love",
          "wow", "favourite", "favorite", "crazy", "insane", "only", "must"}
# "Step 2 ...", "Tip 3", "Number 4", or "First, ..." / "Next, ..." / "Finally, ..." with the comma
# (without it, "then", "first" or "next" are just ordinary speech).
STEP_START = re.compile(r"^(step\s+\w+\b|tip\s+\w+\b|number\s+\w+\b|(first(ly)?|second(ly)?|third(ly)?|next|finally|lastly)\s*[,:])", re.I)
INTRO = re.compile(r"\b(?:i'm|i am|my name is|this is|i’m)\s+(.+)", re.I)
FILLERS = {"um", "uh", "erm", "er", "ah", "hmm"}


def template_for(settings: dict) -> str | None:
    """The motion-graphics look to use, or None when switched off."""
    g = settings.get("graphics", "auto")
    if g in TEMPLATES:
        return g
    if g == "off":
        return None
    return BY_STYLE.get(settings.get("stylePreset") or "", "bold")


# --------------------------------------------------------------------------- planning

def _clean(word: str) -> str:
    return re.sub(r"[^\w%$'’.-]", "", word).strip(".")


def _sentences(words: list[dict]) -> list[list[dict]]:
    out: list[list[dict]] = []
    for w in words:
        if not out or re.search(r"[.!?]$", out[-1][-1]["word"]):
            out.append([])
        out[-1].append(w)
    return out


def _phrase(ws: list[dict], limit: int = 6) -> str:
    text = " ".join(w["word"] for w in ws[:limit]).strip()
    text = re.sub(r"[,;:]+$", "", text.rstrip(".!?"))
    if len(ws) > limit:
        text += "…"
    return text[:1].upper() + text[1:]


def _pop_text(words: list[dict], i: int) -> str | None:
    w = _clean(words[i]["word"]).lower()
    if not w:
        return None
    nxt = _clean(words[i + 1]["word"]).lower() if i + 1 < len(words) else ""
    if re.fullmatch(r"\$?\d[\d,.]*%?", w) or w in NUMBER_WORDS:
        text = _clean(words[i]["word"])
        if nxt in UNITS:
            text += ("" if nxt == "%" else " ") + _clean(words[i + 1]["word"])
            if nxt == "out" and i + 3 < len(words) and _clean(words[i + 2]["word"]).lower() == "of":
                text += " of " + _clean(words[i + 3]["word"])
        return text.upper()
    if w in STRONG:
        return w.upper() + ("!" if words[i]["word"].rstrip().endswith("!") else "")
    return None


def plan(project: dict, template: str | None = None) -> list[dict]:
    """Place name labels, step labels and pop-ups from the transcript.

    Returns items like {"type": "lower", "clipId", "at", "dur", "text", "sub"} or
    {"type": "pop", "clipId", "at", "dur", "text"}; `at` is seconds into the clip."""
    from . import captions

    template = template or template_for(project.get("settings") or {})
    if template not in ("clean", "bold", "explainer"):
        return []
    words = captions.timeline_words(project, with_clip=True)
    items: list[dict] = []
    total = sum(c["out"] - c["in"] for c in project.get("clips", []))

    def add(kind: str, w: dict, dur: float, **extra) -> None:
        dur = min(dur, max(0.6, total - w["start"] - 0.2))
        items.append({"type": kind, "clipId": w["clipId"], "at": round(w["at"], 3), "dur": round(dur, 2),
                      "t": w["start"], **extra})

    # Name label: "I'm <name> ..." once, early on (the explainer look shows steps only).
    for sent in (_sentences(words) if template != "explainer" else []):
        if sent[0]["start"] > 30:
            break
        text = " ".join(w["word"] for w in sent)
        m = INTRO.search(text)
        if not m:
            continue
        rest = [w for w in m.group(1).split() if w]
        idx = len(text[: m.start(1)].split())
        caps = []
        for w in rest:
            c = _clean(w)
            if c[:1].isupper() and c.lower() not in {"i", "a"}:
                caps.append(c)
            else:
                break
        if not caps or len(caps) > 3:
            continue  # "this is another frame..." is not someone saying their name
        name, sub = " ".join(caps), _phrase([{"word": w} for w in rest[len(caps):] if w.lower() not in FILLERS], 6)
        if 2 <= len(name) <= 48:
            add("lower", sent[min(idx, len(sent) - 1)], LOWER_LEN, text=name, sub=sub.strip(" ,."))
            break

    # Step labels: sentences that start "Step 2 ...", "First, ...", "Tip: ..." become
    # "Step 2" with the rest of the sentence underneath.
    sentences = _sentences(words)
    for si, sent in enumerate(sentences):
        text = " ".join(w["word"] for w in sent)
        m = STEP_START.match(text.strip())
        if not m:
            continue
        start = sent[0]["start"]
        prev = max((it for it in items if it["type"] == "lower" and it["t"] <= start), key=lambda it: it["t"], default=None)
        if prev is not None and start < prev["t"] + prev["dur"] + LOWER_GAP:
            if start - prev["t"] - LOWER_GAP < MIN_LOWER:
                continue  # too close to the label before: keep that one
            prev["dur"] = round(start - prev["t"] - LOWER_GAP, 2)  # it makes way for this step
        body = [w for w in sent if _clean(w["word"]).lower() not in FILLERS]
        head_n = len(m.group(0).split())
        head = " ".join(_clean(w["word"]) for w in body[:head_n])
        rest = body[head_n:]
        if not rest and si + 1 < len(sentences):  # "Step 1. Water the plant." - the next sentence
            nxt = sentences[si + 1]
            if not STEP_START.match(" ".join(w["word"] for w in nxt).strip()) and nxt[0]["start"] - sent[-1]["end"] < 1.5:
                rest = [w for w in nxt if _clean(w["word"]).lower() not in FILLERS]
        add("lower", sent[0], LOWER_LEN, text=head[:1].upper() + head[1:], sub=_phrase(rest, 7) if rest else "")

    # Pop-ups: numbers and strong words (the explainer look boxes key words in the captions instead).
    gap = MIN_POP_GAP.get(template, 1e9)
    last = -1e9
    for i, w in enumerate(words if template != "explainer" else []):
        before = _clean(words[i - 1]["word"]).lower() if i else ""
        if before in {"step", "number", "tip", "part", "chapter"}:
            continue  # "Step 2" is a label, not a pop-up
        text = _pop_text(words, i)
        if not text or template == "clean" and not re.search(r"\d", text) and text.lower() not in NUMBER_WORDS:
            continue
        if w["start"] - last < gap or w["start"] < 3.0 or w["start"] > total - END_LEN - 0.5:
            continue
        if any(it["type"] == "lower" and it["t"] - 0.3 <= w["start"] <= it["t"] + it["dur"] for it in items):
            continue
        add("pop", w, POP_LEN, text=text)
        last = w["start"]
    if template == "bold":
        # Short-form look: when nothing has popped up for a while, the strongest key word of
        # that stretch pops up (a long, uncommon word: "EPISTEMOLOGY", "BREAKTHROUGH").
        from .explainer import _word_score
        taken = sorted(it["t"] for it in items)
        for i, w in enumerate(words):
            t = w["start"]
            if t < 3.0 or t > total - END_LEN - 0.5 or _word_score(w["word"]) < 1.25:
                continue
            if any(abs(t - x) < KEYWORD_GAP for x in taken):
                continue
            if any(it["type"] == "lower" and it["t"] - 0.3 <= t <= it["t"] + it["dur"] for it in items):
                continue
            # The best word within the next 2 seconds, so the pick is not just the first one.
            window = [(j, v) for j, v in enumerate(words[i:i + 8], i) if v["start"] - t <= 2.0]
            j, best = max(window, key=lambda jv: _word_score(jv[1]["word"]))
            add("pop", best, POP_LEN, text=_clean(best["word"]).strip("-'’").upper())
            taken.append(best["start"])
            taken.sort()
    items.sort(key=lambda it: it["t"])
    for it in items:
        it.pop("t", None)
    return items


def resolve(project: dict) -> list[dict]:
    """Planned items with timeline times ("start", "end"), skipping any whose clip is gone."""
    starts, t = {}, 0.0
    lengths = {}
    for c in project.get("clips", []):
        starts[c["id"]] = t
        lengths[c["id"]] = c["out"] - c["in"]
        t += c["out"] - c["in"]
    out = []
    for it in project.get("graphics") or []:
        cid = it.get("clipId")
        if cid not in starts or it.get("at", 0) > lengths[cid]:
            continue
        start = starts[cid] + float(it.get("at", 0))
        out.append({**it, "start": round(start, 3), "end": round(min(t, start + float(it.get("dur", 1))), 3)})
    return out


def end_length(project: dict, template: str | None, title: str, total: float) -> float:
    """How long the end card is (the explainer checklist grows with its items)."""
    if template == "explainer":
        return explainer.counts(project, title, total)["endLen"] or END_LEN
    return END_LEN if total <= 0 else max(MIN_END, min(END_LEN, total - last_word_end(project) - 0.15))


def last_word_end(project: dict) -> float:
    """When the last spoken word on the timeline ends (0 when nobody speaks). Without a
    transcript (speech recognition unavailable), the voice detector's ranges are used."""
    from . import captions
    words = captions.timeline_words(project)
    if words:
        return max(w["end"] for w in words)
    analysis = project.get("analysis") or {}
    last, t0 = 0.0, 0.0
    for clip in project.get("clips") or []:
        dur = clip["out"] - clip["in"]
        for a, b in ([] if clip.get("hold") else (analysis.get(clip["sourceId"]) or {}).get("voice") or []):
            if b > clip["in"] and a < clip["out"]:
                last = max(last, t0 + min(clip["out"], b) - clip["in"])
        t0 += dur
    return round(last, 3)


def end_text(project: dict, template: str, title: str) -> str:
    settings = project.get("settings") or {}
    if not settings.get("endCard", True):
        return ""
    typed = " ".join(str(settings.get("endText") or "").split())
    if typed:
        return typed[:60]
    return title if template == "film" else "Thanks for watching"


def counts(project: dict, template: str | None, title: str, total: float) -> dict:
    items = resolve(project) if template and template != "film" else []
    settings = project.get("settings") or {}
    if template == "explainer":
        ex = explainer.counts(project, title, total)
        return {
            "template": template, "title": ex["hook"], "lowerThirds": 0, "popups": 0,
            "endCard": ex["endCard"], "letterbox": False, "grain": bool(settings.get("grain", False)),
            "explainer": ex,
        }
    return {
        "template": template,
        "title": bool(template and title),
        "lowerThirds": sum(1 for i in items if i["type"] == "lower"),
        "popups": sum(1 for i in items if i["type"] == "pop"),
        "endCard": bool(template and total >= 6 and end_text(project, template, title)),
        "letterbox": bool(template and _letterbox_on(settings)),
        "grain": bool(template and settings.get("grain", template == "film")),
    }


# --------------------------------------------------------------------------- drawing (ASS)

def _ts(t: float) -> str:
    cs = int(round(max(0.0, t) * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def _esc(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", " ")


def ass_colour(hex_colour: str | None, default: str = WHITE) -> str:
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})", (hex_colour or "").strip())
    if not m:
        return default
    rr, gg, bb = m.group(1)[0:2], m.group(1)[2:4], m.group(1)[4:6]
    return f"&H00{bb}{gg}{rr}&".upper()


def _letterbox_on(settings: dict) -> bool:
    w, h = int(settings.get("width", 1920)), int(settings.get("height", 1080))
    return bool(settings.get("letterbox", False)) and w > h * 1.2


def letterbox_bar(width: int, height: int) -> int:
    """Height of each bar for a 2.39:1 picture inside the frame (0 if the frame is already wider)."""
    return max(0, int(round((height - width / 2.39) / 2 / 2)) * 2)


def styles(width: int, height: int, sans: str, serif: str) -> list[str]:
    vertical = width <= height * 1.1
    u = width / 100 if vertical else height / 100  # one "unit": 1% of the short side's scale
    big = round(u * (9.5 if vertical else 9.0))

    def st(name, font, size, primary, outline_col, back, bold, border_style, outline, shadow, align, ml, mr, mv, spacing=0):
        return (f"Style: {name},{font},{round(size)},{primary},{primary},{outline_col},{back},{-1 if bold else 0},0,0,0,"
                f"100,100,{spacing},0,{border_style},{round(outline)},{round(shadow)},{align},{round(ml)},{round(mr)},{round(mv)},1")
    return [
        st("TitleBold", sans, big, BLACK, GOLD, GOLD, True, 3, u * 1.6, 0, 5, 0, 0, 0),
        st("TitleBoldSub", sans, big * 0.42, WHITE, BLACK, "&H80000000&", True, 1, u * 0.35, u * 0.2, 5, 0, 0, 0),
        st("TitleClean", sans, big * 0.8, WHITE, BLACK, "&H80000000&", True, 1, 0, u * 0.35, 7, 0, 0, 0),
        st("TitleCleanSub", sans, big * 0.38, WHITE, BLACK, "&H80000000&", False, 1, 0, u * 0.25, 7, 0, 0, 0),
        st("TitleFilm", serif, big * 1.05, WHITE, BLACK, "&H00000000&", False, 1, 0, u * 0.15, 5, 0, 0, 0, spacing=4),
        st("TitleFilmSub", serif, big * 0.42, WHITE, BLACK, "&H00000000&", False, 1, 0, u * 0.1, 5, 0, 0, 0, spacing=2),
        st("Lower", sans, u * 6.2, BLACK, GOLD, GOLD, True, 3, u * 0.9, 0, 1, 0, 0, 0),
        st("LowerSub", sans, u * 4.3, WHITE, "&H20000000&", "&H20000000&", True, 3, u * 0.7, 0, 7, 0, 0, 0),
        st("LowerClean", sans, u * 5.8, WHITE, "&H50000000&", "&H50000000&", True, 3, u * 0.9, 0, 1, 0, 0, 0),
        st("Pop", sans, u * 10, BLACK, WHITE, "&H00000000&", True, 1, u * 0.7, 0, 5, 0, 0, 0),
        st("PopClean", sans, u * 7, WHITE, "&H50000000&", "&H50000000&", True, 3, u * 1.0, 0, 5, 0, 0, 0),
        st("Shape", sans, 20, GOLD, BLACK, BLACK, False, 1, 0, 0, 7, 0, 0, 0),
        st("EndBold", sans, big * 0.85, BLACK, GOLD, GOLD, True, 3, u * 1.5, 0, 5, 0, 0, 0),
        st("EndClean", sans, big * 0.75, WHITE, BLACK, "&H80000000&", True, 1, 0, u * 0.3, 5, 0, 0, 0),
    ] + explainer.styles(width, height, sans)


def _star(r: float, points: int = 10) -> str:
    pts = []
    for k in range(points * 2):
        rad = r if k % 2 == 0 else r * 0.62
        a = math.pi * k / points - math.pi / 2
        pts.append((round(r + rad * math.cos(a)), round(r + rad * math.sin(a))))
    return "m {} {} ".format(*pts[0]) + "l " + " ".join(f"{x} {y}" for x, y in pts[1:])


def _rect(w: float, h: float) -> str:
    w, h = round(w), round(h)
    return f"m 0 0 l {w} 0 {w} {h} 0 {h}"


def events(project: dict, width: int, height: int, total: float, title: str) -> list[str]:
    """ASS Dialogue lines for the title card, labels, pop-ups and end card."""
    settings = project.get("settings") or {}
    template = template_for(settings)
    if not template:
        return []
    if template == "explainer":
        return explainer.events(project, width, height, total, title)
    vertical = width <= height * 1.1
    u = width / 100 if vertical else height / 100
    cx, out = width / 2, []
    sub = " ".join(str(settings.get("titleSub") or "").split())[:60]
    colour = ass_colour(settings.get("titleColor"))

    # --- title card
    if title:
        if template == "film":
            t0, t1 = 0.4, min(total - 0.2, 4.4)
            ms = int((t1 - t0) * 1000)
            y = height * 0.47
            out.append(f"Dialogue: 5,{_ts(t0)},{_ts(t1)},TitleFilm,,0,0,0,,"
                       f"{{\\an5\\pos({cx:.0f},{y:.0f})\\1c{colour}\\fad(800,700)\\fsp{u * 0.3:.1f}\\t(0,{ms},\\fsp{u * 1.6:.1f})}}{_esc(title.upper())}")
            if sub:
                out.append(f"Dialogue: 5,{_ts(t0 + 0.3)},{_ts(t1)},TitleFilmSub,,0,0,0,,"
                           f"{{\\an5\\pos({cx:.0f},{y + u * 7.5:.0f})\\1c{colour}\\fad(800,700)}}{_esc(sub)}")
        elif template == "clean":
            t0, t1 = TITLE_START, min(total - 0.2, 3.2)
            x, y = width * 0.07, height * (0.10 if not vertical else 0.12)
            out.append(f"Dialogue: 5,{_ts(t0)},{_ts(t1)},TitleClean,,0,0,0,,"
                       f"{{\\an7\\move({x:.0f},{y + u * 2:.0f},{x:.0f},{y:.0f},0,350)\\fad(250,300)}}{_esc(title)}")
            bar_y = y + u * 9.2
            out.append(f"Dialogue: 4,{_ts(t0 + 0.1)},{_ts(t1)},Shape,,0,0,0,,"
                       f"{{\\an7\\pos({x:.0f},{bar_y:.0f})\\bord0\\shad0\\fscx0\\t(0,450,\\fscx100)\\fad(0,300)\\p1}}{_rect(u * 14, u * 0.8)}{{\\p0}}")
            if sub:
                out.append(f"Dialogue: 5,{_ts(t0 + 0.2)},{_ts(t1)},TitleCleanSub,,0,0,0,,"
                           f"{{\\an7\\pos({x:.0f},{bar_y + u * 2:.0f})\\fad(300,300)}}{_esc(sub)}")
        else:
            t0, t1 = TITLE_START, min(total - 0.2, 2.8)
            y = height * (0.42 if not vertical else 0.17)  # vertical: above the speaker's head
            out.append(f"Dialogue: 5,{_ts(t0)},{_ts(t1)},TitleBold,,0,0,0,,"
                       f"{{\\an5\\pos({cx:.0f},{y:.0f})\\fscx40\\fscy40\\t(0,170,\\fscx112\\fscy112)\\t(170,300,\\fscx100\\fscy100)\\fad(0,250)}}{_esc(title.upper())}")
            if sub:
                out.append(f"Dialogue: 5,{_ts(t0 + 0.25)},{_ts(t1)},TitleBoldSub,,0,0,0,,"
                           f"{{\\an5\\pos({cx:.0f},{y + u * 9:.0f})\\fad(200,250)}}{_esc(sub)}")

    # --- name / step labels and pop-ups (not in the film look, which keeps the picture clean)
    for it in (resolve(project) if template != "film" else []):
        a, b = it["start"], it["end"]
        if it["type"] == "lower":
            x, y = width * (0.06 if not vertical else 0.07), height * (0.70 if not vertical else 0.62)
            slide = width * 0.3
            if template == "bold":
                out.append(f"Dialogue: 6,{_ts(a)},{_ts(b)},Lower,,0,0,0,,"
                           f"{{\\an1\\move({x - slide:.0f},{y:.0f},{x:.0f},{y:.0f},0,280)\\fad(0,250)}}{_esc(it['text'])}")
                if it.get("sub"):
                    out.append(f"Dialogue: 6,{_ts(a + 0.08)},{_ts(b)},LowerSub,,0,0,0,,"
                               f"{{\\an7\\move({x - slide:.0f},{y + u * 2:.0f},{x:.0f},{y + u * 2:.0f},0,340)\\fad(0,250)}}{_esc(it['sub'])}")
            else:
                out.append(f"Dialogue: 6,{_ts(a)},{_ts(b)},Shape,,0,0,0,,"
                           f"{{\\an1\\pos({x - u * 1.6:.0f},{y + u * 0.9:.0f})\\bord0\\shad0\\fscy0\\t(0,250,\\fscy100)\\fad(0,250)\\p1}}{_rect(u * 0.8, u * 9.6)}{{\\p0}}")
                out.append(f"Dialogue: 6,{_ts(a + 0.05)},{_ts(b)},LowerClean,,0,0,0,,"
                           f"{{\\an1\\move({x:.0f},{y + u * 1.5:.0f},{x:.0f},{y:.0f},0,300)\\fad(200,250)}}{_esc(it['text'])}")
                if it.get("sub"):
                    out.append(f"Dialogue: 6,{_ts(a + 0.12)},{_ts(b)},LowerSub,,0,0,0,,"
                               f"{{\\an7\\pos({x:.0f},{y + u * 2:.0f})\\fad(250,250)}}{_esc(it['sub'])}")
        elif it["type"] == "pop":
            # Vertical: small and high (above the eyes), so it never covers the face or mouth.
            y = height * (0.36 if not vertical else 0.15)
            if template == "bold":
                if vertical:
                    from .explainer import EM, text_width
                    fs = u * 7.5
                    tw = text_width(it["text"], fs * EM, bold=True)
                    k = min(1.0, width * 0.62 / max(tw, 1))  # long words shrink to fit
                    r = min(u * 28, max(u * 12, tw * k * 0.7))
                    scale = int(round(75 * k))
                else:
                    r, scale = max(u * 11, u * (4 + 3.6 * len(it["text"]))), 100
                out.append(f"Dialogue: 7,{_ts(a)},{_ts(b)},Shape,,0,0,0,,"
                           f"{{\\an5\\pos({cx:.0f},{y:.0f})\\bord0\\shad0\\alpha&H20&\\fscx0\\fscy0"
                           f"\\t(0,160,\\fscx112\\fscy112)\\t(160,260,\\fscx100\\fscy100)\\t(0,{int((b - a) * 1000)},\\frz25)\\fad(0,200)\\p1}}{_star(r)}{{\\p0}}")
                out.append(f"Dialogue: 8,{_ts(a)},{_ts(b)},Pop,,0,0,0,,"
                           f"{{\\an5\\pos({cx:.0f},{y:.0f})\\frz-4\\fscx{scale * 0.3:.0f}\\fscy{scale * 0.3:.0f}"
                           f"\\t(0,150,\\fscx{scale * 1.18:.0f}\\fscy{scale * 1.18:.0f})\\t(150,240,\\fscx{scale}\\fscy{scale})\\fad(0,180)}}{_esc(it['text'])}")
            else:
                out.append(f"Dialogue: 7,{_ts(a)},{_ts(b)},PopClean,,0,0,0,,"
                           f"{{\\an5\\move({cx:.0f},{y + u * 2:.0f},{cx:.0f},{y:.0f},0,250)\\fad(180,220)}}{_esc(it['text'])}")

    # --- end card
    end = end_text(project, template, title)
    if end and total >= 6:
        a, b = total - end_length(project, template, title, total), total
        if template == "film":
            out.append(f"Dialogue: 5,{_ts(a + 0.2)},{_ts(b - 0.1)},TitleFilm,,0,0,0,,"
                       f"{{\\an5\\pos({cx:.0f},{height * 0.47:.0f})\\1c{colour}\\fscx70\\fscy70\\fsp{u * 1.2:.1f}\\fad(700,500)}}{_esc(end.upper())}")
        else:
            out.append(f"Dialogue: 4,{_ts(a)},{_ts(b)},Shape,,0,0,0,,"
                       f"{{\\an7\\pos(0,0)\\bord0\\shad0\\1c{BLACK}\\alpha&H{'50' if template == 'bold' else '40'}&\\fad(350,0)\\p1}}{_rect(width, height)}{{\\p0}}")
            if template == "bold":
                out.append(f"Dialogue: 5,{_ts(a + 0.2)},{_ts(b)},EndBold,,0,0,0,,"
                           f"{{\\an5\\pos({cx:.0f},{height * END_Y:.0f})\\fscx40\\fscy40\\t(0,170,\\fscx110\\fscy110)\\t(170,300,\\fscx100\\fscy100)}}{_esc(end.upper())}")
            else:
                out.append(f"Dialogue: 5,{_ts(a + 0.2)},{_ts(b)},EndClean,,0,0,0,,"
                           f"{{\\an5\\move({cx:.0f},{height * (END_Y + 0.03):.0f},{cx:.0f},{height * END_Y:.0f},0,400)\\fad(350,0)}}{_esc(end)}")
            if title and end != title:
                out.append(f"Dialogue: 5,{_ts(a + 0.45)},{_ts(b)},TitleBoldSub,,0,0,0,,"
                           f"{{\\an5\\pos({cx:.0f},{height * END_Y + u * 10:.0f})\\fad(250,0)}}{_esc(title)}")
    return out


def video_filters(settings: dict, width: int, height: int) -> list[str]:
    """FFmpeg filters for the film look: grain, then letterbox bars (before any text)."""
    template = template_for(settings)
    if not template:
        return []
    vf = []
    if settings.get("grain", template == "film"):
        vf.append("noise=alls=7:allf=t")
    if _letterbox_on(settings) and template != "explainer":
        bar = letterbox_bar(width, height)
        if bar > 0:
            vf.append(f"drawbox=x=0:y=0:w=iw:h={bar}:color=black:t=fill")
            vf.append(f"drawbox=x=0:y=ih-{bar}:w=iw:h={bar}:color=black:t=fill")
    return vf
