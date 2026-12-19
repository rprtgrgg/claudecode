"""The "Explainer" look: a dark, fully animated reel built around the speaker's clip.

  * Kinetic captions in the upper third: short phrases (1-3 words) in thin light-grey text, with
    the key word of each phrase in bold white inside a thin blue selection box with corner
    handles, like a selected layer in a design app.
  * The clip plays on a rounded "card" floating over a dark canvas: tilted, slowly drifting,
    with a soft shadow. On every new shot the card slides in again, so there are no hard cuts.
  * When the speech counts items ("Step 1", "First", "Next", ...) a "2/5" counter with dots shows
    progress through the list.
  * Hook: a bold opening line with a 3D block above it, before the card slides in.
  * End: a checklist card whose items tick green one by one.

All text and shapes are drawn by libass (ASS script) like the other looks. The card is made with
LGPL FFmpeg filters only (crop, scale, alphamerge, rotate, overlay); the canvas, card mask and
shadow are small images made here with OpenCV. The FFmpeg "perspective" filter is GPL, so the
tilt is a 2D tilt with a drop shadow rather than true 3D perspective.
"""

from __future__ import annotations

import math
import os
import re

BLUE = "&H00F6823B&"        # #3B82F6
BLUE_SOFT = "&H00FAA560&"   # #60A5FA
GREY = "&H00D4CDC9&"        # #C9CDD4 light grey text
DIM = "&H00807872&"         # #727880 dimmed text
GREEN = "&H005EC522&"       # #22C55E
WHITE = "&H00FFFFFF&"
BLACK = "&H00000000&"
PANEL = "&H00221D19&"       # #191D22
PANEL_EDGE = "&H00433A33&"  # #333A43
DOT_OFF = "&H00635B4B&"     # #4B5B63

BG_RGB = (11, 12, 16)
CONNECTIVES = {"and", "so", "then", "but", "to", "also", "because", "or"}
GREETING = re.compile(r"^(hi|hello|hey)\b|\b(i'm|i am|i’m|my name is)\b", re.I)

HOOK_END = 2.4     # the card slides in after the opening line
SLIDE = 0.45       # seconds for a card to slide in
MAX_WORDS = 3
PHRASE_GAP = 0.35  # a pause this long starts a new phrase
MAX_PHRASE = 1.6   # seconds: a longer phrase is split

STOP = {
    "the", "a", "an", "and", "or", "but", "to", "of", "in", "on", "at", "for", "is", "it", "this",
    "that", "i", "we", "you", "be", "are", "was", "with", "my", "our", "your", "so", "just", "then",
    "they", "them", "their", "there", "here", "have", "has", "had", "do", "does", "did", "can",
    "will", "would", "could", "should", "what", "when", "where", "which", "who", "how", "why",
    "about", "into", "from", "like", "really", "very", "also", "some", "these", "those", "because",
    "going", "gonna", "want", "need", "get", "got", "make", "made", "let's", "lets", "it's", "i'm",
    "you're", "we're", "that's", "don't", "doesn't", "step", "first", "next", "finally", "number",
    "one", "okay", "yeah", "right", "well", "now", "all", "any", "more", "most", "if", "not", "no",
}

# Advance widths (1/1000 em) of Arial / Liberation Sans (metric-compatible), regular and bold.
_REG = dict(zip("abcdefghijklmnopqrstuvwxyz",
                [556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333,
                 500, 278, 556, 500, 722, 500, 500, 500]))
_REG.update(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ",
                [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722,
                 667, 611, 722, 667, 944, 667, 667, 611]))
_BOLD = dict(zip("abcdefghijklmnopqrstuvwxyz",
                 [556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389,
                  556, 333, 611, 556, 778, 556, 556, 500]))
_BOLD.update(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ",
                 [722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722,
                  667, 611, 722, 667, 944, 667, 667, 611]))
_PUNCT = {" ": 278, ".": 278, ",": 278, "'": 191, "’": 278, "!": 278, "?": 556, "-": 333, ":": 278,
          ";": 278, "%": 889, "$": 556, "&": 667, "(": 333, ")": 333, '"': 355}
EM = 2048 / 2288  # libass font size is ascent+descent; Arial's em is this share of it


def text_width(text: str, size: float, bold: bool = False) -> float:
    table = _BOLD if bold else _REG
    units = 0
    for ch in text:
        if ch.isdigit():
            units += 556
        else:
            units += table.get(ch, _PUNCT.get(ch, 600 if bold else 556))
    return units / 1000 * size * EM


# --------------------------------------------------------------------------- layout

def quiet(project: dict) -> bool:
    """No captions to show (no talking, or captions off): the card can use the whole frame."""
    from . import captions
    return not (project.get("settings") or {}).get("captions", True) or not captions.timeline_words(project)


def layout(width: int, height: int, quiet: bool = False) -> dict:
    vertical = width <= height * 1.1
    u = width / 100 if vertical else height / 100
    if vertical:
        box = (width * 0.07, height * (0.10 if quiet else 0.335), width * 0.93, height * (0.90 if quiet else 0.875))
        cap_y, count_y = height * 0.20, height * 0.285
    else:
        box = (width * (0.10 if quiet else 0.16), height * (0.07 if quiet else 0.30), width * (0.90 if quiet else 0.84), height * 0.94)
        cap_y, count_y = height * 0.13, height * 0.225
    return {"vertical": vertical, "u": u, "box": box, "cap_y": cap_y, "count_y": count_y,
            "cap_size": u * (6.4 if vertical else 6.2)}


def content_size(project: dict, width: int, height: int) -> tuple[int, int]:
    """Size of the picture inside the output frame (the main source fitted, without black bars)."""
    sources = {s["id"]: s for s in project.get("sources") or []}
    use: dict[str, float] = {}
    for c in project.get("clips") or []:
        use[c["sourceId"]] = use.get(c["sourceId"], 0) + c["out"] - c["in"]
    main = sources.get(max(use, key=use.get)) if use else None
    sw = float((main or {}).get("width") or width)
    sh = float((main or {}).get("height") or height)
    fit = min(width / sw, height / sh)
    return max(2, int(sw * fit) // 2 * 2), max(2, int(sh * fit) // 2 * 2)


def card_geometry(project: dict, width: int, height: int) -> dict:
    lay = layout(width, height, quiet(project))
    fw, fh = content_size(project, width, height)
    # Crop the picture to a card shape that fills the space: 4:5 to 5:4 on vertical video
    # (a wide clip loses its sides, a tall one a little top and bottom), up to 16:9 on wide video.
    lo, hi = (0.8, 1.25) if lay["vertical"] else (1.0, 1.78)
    if fw / fh > hi:
        fw = max(2, int(fh * hi) // 2 * 2)
    elif fw / fh < lo:
        fh = max(2, int(fw / lo) // 2 * 2)
    x0, y0, x1, y1 = lay["box"]
    fit = min((x1 - x0) / fw, (y1 - y0) / fh)
    cw, ch = max(16, int(fw * fit) // 2 * 2), max(16, int(fh * fit) // 2 * 2)
    margin = int(max(cw, ch) * 0.09) // 2 * 2 + 2
    return {
        "content": (fw, fh), "crop": ((width - fw) // 2 // 2 * 2, (height - fh) // 2 // 2 * 2),
        "card": (cw, ch), "margin": margin, "canvas": (cw + 2 * margin, ch + 2 * margin),
        "centre": ((x0 + x1) / 2, (y0 + y1) / 2), "radius": max(4, round(lay["u"] * 3.2)),
    }


# --------------------------------------------------------------------------- words

def _clean(word: str) -> str:
    return re.sub(r"[^\w%$'’-]", "", word)


def _word_score(word: str) -> float:
    from .graphics import NUMBER_WORDS, STRONG
    w = _clean(word).lower().strip("'’")
    if not w:
        return 0
    if re.search(r"\d", w):
        return 3
    if w in NUMBER_WORDS:
        return 2.5
    if w in STRONG:
        return 2
    if w in STOP or len(w) < 4:
        return 0
    return 1 + min(len(w), 12) / 24


def phrases(words: list[dict]) -> list[dict]:
    """Group words into 1-3 word phrases; pick each phrase's key word."""
    groups: list[list[dict]] = []
    for w in words:
        cur = groups[-1] if groups else None
        if cur and (len(cur) >= MAX_WORDS or re.search(r"[.,!?;:]$", cur[-1]["word"].strip())
                    or w["start"] - cur[-1]["end"] > PHRASE_GAP or w["end"] - cur[0]["start"] > MAX_PHRASE):
            cur = None
        if cur is None:
            groups.append([w])
        else:
            cur.append(w)
    out = []
    for i, g in enumerate(groups):
        end = g[-1]["end"] + 0.35
        if i + 1 < len(groups):
            end = min(end, groups[i + 1][0]["start"])
        scores = [_word_score(w["word"]) for w in g]
        best = max(range(len(g)), key=lambda k: scores[k])
        out.append({"start": g[0]["start"], "end": round(max(end, g[-1]["end"]), 3),
                    "words": [w["word"].strip() for w in g], "key": best if scores[best] >= 1 else None})
    return out


def steps(project: dict) -> list[dict]:
    """Numbered-list moments, from the planned step labels."""
    from . import graphics
    return [it for it in graphics.resolve(project)
            if it["type"] == "lower" and graphics.STEP_START.match(it.get("text") or "")]  # not name labels


def _short(text: str, limit: int = 46) -> str:
    text = " ".join(text.replace("…", "").split()).strip(" ,.;:")
    if len(text) <= limit:
        return text
    words = text[:limit + 1].rsplit(" ", 1)[0].split()
    while len(words) > 1 and words[-1].lower().strip(",.;:") in STOP | {"every", "with", "some"}:
        words.pop()  # don't end on "the", "with", ...
    return " ".join(words).strip(" ,.;:") or text[:limit]


def checklist(project: dict, ph: list[dict], end_start: float | None = None) -> list[str]:
    """Items for the end card: the steps if the video counts them, else its strongest sentences."""
    items: list[str] = []
    for s in steps(project):
        text = s.get("sub") or s.get("text") or ""
        text = _short(text)
        if text and text.lower() not in (i.lower() for i in items):
            items.append(text[:1].upper() + text[1:])
    if len(items) >= 2:
        return items[:5]
    # No numbered steps: recap the strongest sentences (not the greeting or the sign-off).
    from . import captions, graphics, story
    picked: list[tuple[float, float, str]] = []
    for sent in graphics._sentences(captions.timeline_words(project)):
        if end_start is not None and sent[0]["start"] >= end_start:
            continue
        text = " ".join(w["word"].strip() for w in sent)
        words = [_clean(w["word"]).lower() for w in sent]
        if len(words) < 3 or GREETING.search(text) or story._has(text.lower(), story.CLOSERS) or text.rstrip().endswith("?"):
            continue
        body = [w for w in sent if _clean(w["word"]).lower() not in graphics.FILLERS]
        mid_sentence = not sent[0]["word"].strip()[:1].isupper()  # a fragment of run-on speech
        while len(body) > 3 and _clean(body[0]["word"]).lower() in CONNECTIVES:
            body = body[1:]  # "And the teacher..." -> "The teacher..."
        score = sum(_word_score(w["word"]) for w in body) / (3 + len(body)) * 4 * (0.5 if mid_sentence else 1)
        picked.append((sent[0]["start"], score, _short(graphics._phrase(body, 12))))
    seen: set[str] = set()
    unique = []
    for item in sorted(picked, key=lambda k: -k[1]):  # a line said twice is ticked once
        key = re.sub(r"[^a-z0-9 ]", "", item[2].lower()).strip()
        if key and key not in seen:
            seen.add(key)
            unique.append(item)
    best = sorted(unique[:4])
    return [b[2] for b in best] if len(best) >= 2 else []


def end_length(n_items: int) -> float:
    return round(min(5.0, max(2.6, 1.6 + 0.45 * n_items + 0.7)), 2) if n_items else 2.6


# --------------------------------------------------------------------------- drawing

def _ts(t: float) -> str:
    cs = int(round(max(0.0, t) * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def _esc(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", " ")


def _f(x: float) -> str:
    return f"{x:.0f}"


def _rect_at(x: float, y: float, w: float, h: float) -> str:
    x0, y0, x1, y1 = round(x), round(y), round(x + w), round(y + h)
    return f"m {x0} {y0} l {x1} {y0} {x1} {y1} {x0} {y1}"


def _rrect_at(x: float, y: float, w: float, h: float, r: float) -> str:
    r = min(r, w / 2, h / 2)
    k = r * 0.4477  # bezier handle for a quarter circle
    x1, y1 = x + w, y + h
    p = [f"m {_f(x + r)} {_f(y)}", f"l {_f(x1 - r)} {_f(y)}",
         f"b {_f(x1 - k)} {_f(y)} {_f(x1)} {_f(y + k)} {_f(x1)} {_f(y + r)}",
         f"l {_f(x1)} {_f(y1 - r)}",
         f"b {_f(x1)} {_f(y1 - k)} {_f(x1 - k)} {_f(y1)} {_f(x1 - r)} {_f(y1)}",
         f"l {_f(x + r)} {_f(y1)}",
         f"b {_f(x + k)} {_f(y1)} {_f(x)} {_f(y1 - k)} {_f(x)} {_f(y1 - r)}",
         f"l {_f(x)} {_f(y + r)}",
         f"b {_f(x)} {_f(y + k)} {_f(x + k)} {_f(y)} {_f(x + r)} {_f(y)}"]
    return " ".join(p)


def _circle_at(cx: float, cy: float, r: float) -> str:
    k = r * 0.5523
    return (f"m {_f(cx)} {_f(cy - r)} b {_f(cx + k)} {_f(cy - r)} {_f(cx + r)} {_f(cy - k)} {_f(cx + r)} {_f(cy)} "
            f"b {_f(cx + r)} {_f(cy + k)} {_f(cx + k)} {_f(cy + r)} {_f(cx)} {_f(cy + r)} "
            f"b {_f(cx - k)} {_f(cy + r)} {_f(cx - r)} {_f(cy + k)} {_f(cx - r)} {_f(cy)} "
            f"b {_f(cx - r)} {_f(cy - k)} {_f(cx - k)} {_f(cy - r)} {_f(cx)} {_f(cy - r)}")


def _shape(layer: int, a: float, b: float, tags: str, path: str) -> str:
    """A drawing in absolute frame coordinates (\\an7 at 0,0)."""
    return f"Dialogue: {layer},{_ts(a)},{_ts(b)},ExShape,,0,0,0,,{{\\an7\\pos(0,0)\\bord0\\shad0{tags}\\p1}}{path}{{\\p0}}"


def styles(width: int, height: int, sans: str) -> list[str]:
    lay = layout(width, height)
    u, size = lay["u"], lay["cap_size"]

    def st(name, sz, primary, bold, outline=0, shadow=0, outline_col=BLACK, back="&H00000000&"):
        return (f"Style: {name},{sans},{round(sz)},{primary},{primary},{outline_col},{back},{-1 if bold else 0},0,0,0,"
                f"100,100,0,0,1,{round(outline)},{round(shadow)},5,0,0,0,1")
    return [
        st("ExCap", size, GREY, False, shadow=u * 0.25, back="&H80000000&"),
        st("ExHook", u * (8.6 if lay["vertical"] else 8.0), WHITE, True, shadow=u * 0.4, back="&H90000000&"),
        st("ExCount", u * 4.2, WHITE, True),
        st("ExHead", u * 5.4, WHITE, True),
        st("ExItem", u * 4.4, GREY, False),
        st("ExShape", 20, WHITE, False),
    ]


def _caption_events(ph: list[dict], width: int, lay: dict, cut_after: float | None) -> list[str]:
    out = []
    u, y = lay["u"], lay["cap_y"]
    cx = width / 2
    for p in ph:
        a, b = p["start"], p["end"]
        if cut_after is not None:
            if a >= cut_after - 0.05:
                continue
            b = min(b, cut_after)
        if b - a < 0.08:
            continue
        size = lay["cap_size"]
        words, key = p["words"], p["key"]
        widths = [text_width(w, size, i == key) for i, w in enumerate(words)]
        space = text_width(" ", size)
        extra = [space * ((1 if i else 0) + (1 if i + 1 < len(words) else 0)) if i == key else 0 for i in range(len(words))]
        widths = [w + e for w, e in zip(widths, extra)]  # the key word's hard spaces
        total = sum(widths) + space * (len(words) - 1)
        scale = min(1.0, width * 0.88 / max(1, total))
        size, widths, space, total = size * scale, [w * scale for w in widths], space * scale, total * scale
        sc = f"\\fs{round(size)}" if scale < 1 else ""
        parts = []
        for i, w in enumerate(words):
            if i == key:  # a hard space each side gives the selection box room
                parts.append(("\\h" if i else "") + f"{{\\b1\\1c{WHITE}}}{_esc(w)}{{\\b0\\1c{GREY}}}"
                             + ("\\h" if i + 1 < len(words) else ""))
            else:
                parts.append(_esc(w))
        rise = u * 1.4
        move = f"\\move({_f(cx)},{_f(y + rise)},{_f(cx)},{_f(y)},0,180)"
        out.append(f"Dialogue: 6,{_ts(a)},{_ts(b)},ExCap,,0,0,0,,{{\\an5{move}{sc}\\fad(90,70)}}{' '.join(parts)}")
        if key is None:
            continue
        # The selection box around the key word, with corner handles.
        left = cx - total / 2 + sum(widths[:key]) + space * key + (space if key else 0)
        padx, pady = size * 0.16, size * 0.06
        bw, bh = widths[key] - extra[key] + 2 * padx, size * 0.95 + 2 * pady
        line = max(2.0, u * 0.22)
        hs = max(6.0, u * 0.95)  # handle size
        # Drawings start at 0,0 and are centred with \an5, so the frame and its handles line up.
        frame = " ".join([
            _rect_at(0, 0, bw, line), _rect_at(0, bh - line, bw, line),
            _rect_at(0, 0, line, bh), _rect_at(bw - line, 0, line, bh),
        ])
        handles = " ".join(_rect_at(hx, hy, hs, hs) for hx in (0, bw) for hy in (0, bh))
        bx, by = left - padx + bw / 2, y - size * 0.03
        start = a + 0.06
        mv = f"\\move({_f(bx)},{_f(by + rise)},{_f(bx)},{_f(by)},0,180)"
        pop = "\\fscx112\\fscy112\\t(0,200,\\fscx100\\fscy100)"
        out.append(f"Dialogue: 5,{_ts(start)},{_ts(b)},ExShape,,0,0,0,,{{\\an5{mv}\\bord0\\shad0\\1c{BLUE}{pop}\\fad(80,70)\\p1}}"
                   f"{frame}{{\\p0}}")
        out.append(f"Dialogue: 7,{_ts(start)},{_ts(b)},ExShape,,0,0,0,,{{\\an5{mv}\\bord{max(1.5, line * 0.8):.1f}\\shad0\\1c{WHITE}\\3c{BLUE}{pop}\\fad(80,70)\\p1}}"
                   f"{handles}{{\\p0}}")
    return out


def _hook_events(title: str, width: int, height: int, lay: dict) -> list[str]:
    u = lay["u"]
    x0, y0, x1, y1 = lay["box"]
    cx, cy = width / 2, (y0 + y1) / 2
    a, b = 0.15, HOOK_END + 0.15
    out = []
    # An isometric block (three shaded faces) that drops in and floats.
    s = u * (9 if lay["vertical"] else 8)
    bx, by = cx, cy - s * 0.9
    c30 = 0.866 * s
    faces = [
        (BLUE_SOFT, [(0, -s), (c30, -s / 2), (0, 0), (-c30, -s / 2)]),
        ("&H00D8581E&", [(-c30, -s / 2), (0, 0), (0, s), (-c30, s / 2)]),   # #1E58D8
        ("&H00A0401A&", [(0, 0), (c30, -s / 2), (c30, s / 2), (0, s)]),     # #1A40A0
    ]
    drop = u * 5
    for colour, pts in faces:
        path = "m {} {} l ".format(_f(pts[0][0] + s), _f(pts[0][1] + s)) + " ".join(f"{_f(x + s)} {_f(y + s)}" for x, y in pts[1:])
        out.append(f"Dialogue: 3,{_ts(a)},{_ts(b)},ExShape,,0,0,0,,{{\\an7\\move({_f(bx - s)},{_f(by - s - drop)},{_f(bx - s)},{_f(by - s)},0,420)"
                   f"\\bord0\\shad0\\1c{colour}\\fad(200,250)\\p1}}{path}{{\\p0}}")
    # a soft shadow under the block
    out.append(f"Dialogue: 2,{_ts(a + 0.2)},{_ts(b)},ExShape,,0,0,0,,{{\\an5\\pos({_f(bx)},{_f(by + s * 1.35)})\\bord0\\shad0"
               f"\\1c{BLACK}\\alpha&H70&\\blur{u * 0.8:.1f}\\fscy22\\fscx40\\t(0,420,\\fscx100)\\fad(200,250)\\p1}}"
               f"{_circle_at(s, s, s)}{{\\p0}}")
    # The opening line, last word in blue.
    words = title.split()
    text = _esc(" ".join(words[:-1])) + (" " if len(words) > 1 else "") + f"{{\\1c{BLUE_SOFT}}}{_esc(words[-1])}" if words else ""
    ty = cy + s * 1.0 + u * 7
    out.append(f"Dialogue: 6,{_ts(a + 0.15)},{_ts(b)},ExHook,,{_f(width * 0.06)},{_f(width * 0.06)},0,,{{\\an5\\pos({_f(cx)},{_f(ty)})"
               f"\\fscx70\\fscy70\\t(0,180,\\fscx106\\fscy106)\\t(180,300,\\fscx100\\fscy100)\\fad(0,250)\\q0}}{text}")
    return out


def _counter_events(st: list[dict], end_start: float, width: int, lay: dict) -> list[str]:
    n = len(st)
    if n < 2:
        return []
    u, y = lay["u"], lay["count_y"]
    cx = width / 2
    out = []
    gap, r = u * 3.0, u * 0.75
    textw = text_width(f"{n}/{n}", u * 4.2, True)
    left = cx - (textw + u * 1.6 + (n - 1) * gap + 2 * r) / 2  # centre the number and dots together
    for k, s in enumerate(st):
        a = s["start"]
        b = st[k + 1]["start"] if k + 1 < n else end_start
        if b - a < 0.2 or a >= end_start:
            continue
        out.append(f"Dialogue: 6,{_ts(a)},{_ts(b)},ExCount,,0,0,0,,{{\\an4\\pos({_f(left)},{_f(y)})"
                   f"\\fscx130\\fscy130\\t(0,200,\\fscx100\\fscy100)}}{k + 1}{{\\1c{DIM}}}/{n}")
        dots_x = left + textw + u * 1.6 + r
        on = " ".join(_circle_at(dots_x + i * gap, y, r) for i in range(k + 1))
        off = " ".join(_circle_at(dots_x + i * gap, y, r) for i in range(k + 1, n))
        out.append(_shape(6, a, b, f"\\1c{BLUE}", on))
        if off:
            out.append(_shape(6, a, b, f"\\1c{DOT_OFF}", off))
        # the newest dot pops
        out.append(f"Dialogue: 7,{_ts(a)},{_ts(min(b, a + 0.4))},ExShape,,0,0,0,,{{\\an5\\pos({_f(dots_x + k * gap)},{_f(y)})\\bord0\\shad0"
                   f"\\1c{BLUE_SOFT}\\fscx260\\fscy260\\alpha&H60&\\t(0,380,\\fscx100\\fscy100\\alpha&HFF&)\\p1}}{_circle_at(r, r, r)}{{\\p0}}")
    return out


def _checklist_events(items: list[str], heading: str, a: float, b: float, width: int, height: int, lay: dict) -> list[str]:
    u = lay["u"]
    x0, y0, x1, y1 = lay["box"]
    cx, cy = width / 2, (y0 + y1) / 2
    row = u * 8.4
    head = u * 10 if heading else u * 3
    pw = (x1 - x0) if lay["vertical"] else width * 0.5
    ph = head + row * len(items) + u * 3
    px, py = cx - pw / 2, cy - ph / 2
    slide = width * 0.6
    out = []
    mv = lambda x, y: f"\\move({_f(x + slide)},{_f(y)},{_f(x)},{_f(y)},0,{int(SLIDE * 1000)})"  # noqa: E731
    out.append(f"Dialogue: 2,{_ts(a)},{_ts(b)},ExShape,,0,0,0,,{{\\an7{mv(px + u * 0.6, py + u * 1.4)}\\bord0\\shad0\\1c{BLACK}\\alpha&H60&\\blur{u * 1.2:.1f}\\p1}}"
               f"{_rrect_at(0, 0, pw, ph, u * 3.2)}{{\\p0}}")
    out.append(f"Dialogue: 3,{_ts(a)},{_ts(b)},ExShape,,0,0,0,,{{\\an7{mv(px, py)}\\bord{max(1, u * 0.15):.1f}\\shad0\\1c{PANEL}\\3c{PANEL_EDGE}\\p1}}"
               f"{_rrect_at(0, 0, pw, ph, u * 3.2)}{{\\p0}}")
    if heading:
        out.append(f"Dialogue: 4,{_ts(a + 0.15)},{_ts(b)},ExHead,,0,0,0,,{{\\an4{mv(px + u * 4, py + u * 5)}\\fad(150,0)}}{_esc(heading)}")
    box = u * 4.2
    for i, item in enumerate(items):
        ry = py + head + row * i + row / 2
        bx = px + u * 4
        tick = a + SLIDE + 0.35 + 0.45 * i
        out.append(f"Dialogue: 4,{_ts(a + 0.2)},{_ts(b)},ExShape,,0,0,0,,{{\\an7{mv(bx, ry - box / 2)}\\bord{max(1.5, u * 0.22):.1f}\\shad0"
                   f"\\1c{PANEL}\\3c{DOT_OFF}\\p1}}{_rrect_at(0, 0, box, box, u * 0.9)}{{\\p0}}")
        room = pw - (bx - px) - box - u * 5.5
        fs = u * 4.4 * min(1.0, room / max(1.0, text_width(item, u * 4.4)))
        fs_tag = f"\\fs{round(fs)}" if fs < u * 4.4 - 0.5 else ""
        out.append(f"Dialogue: 4,{_ts(a + 0.2)},{_ts(tick)},ExItem,,0,0,0,,{{\\an4{mv(bx + box + u * 2.6, ry)}{fs_tag}}}{_esc(item)}")
        if tick >= b - 0.1:
            continue
        out.append(f"Dialogue: 4,{_ts(tick)},{_ts(b)},ExItem,,0,0,0,,{{\\an4\\pos({_f(bx + box + u * 2.6)},{_f(ry)})\\1c{WHITE}{fs_tag}}}{_esc(item)}")
        out.append(f"Dialogue: 5,{_ts(tick)},{_ts(b)},ExShape,,0,0,0,,{{\\an5\\pos({_f(bx + box / 2)},{_f(ry)})\\bord0\\shad0\\1c{GREEN}"
                   f"\\fscx40\\fscy40\\t(0,140,\\fscx115\\fscy115)\\t(140,240,\\fscx100\\fscy100)\\p1}}{_rrect_at(0, 0, box, box, u * 0.9)}{{\\p0}}")
        c = box
        check = (f"m {_f(c * 0.22)} {_f(c * 0.52)} l {_f(c * 0.42)} {_f(c * 0.72)} {_f(c * 0.80)} {_f(c * 0.30)} "
                 f"{_f(c * 0.88)} {_f(c * 0.38)} {_f(c * 0.42)} {_f(c * 0.86)} {_f(c * 0.14)} {_f(c * 0.60)}")
        out.append(f"Dialogue: 6,{_ts(tick + 0.06)},{_ts(b)},ExShape,,0,0,0,,{{\\an7\\pos({_f(bx)},{_f(ry - box / 2)})\\bord0\\shad0\\1c{WHITE}\\fad(80,0)\\p1}}"
                   f"{check}{{\\p0}}")
    return out


def plan_end(project: dict, total: float, title: str, ph: list[dict]) -> dict:
    settings = project.get("settings") or {}
    if not settings.get("endCard", True) or total < 6:
        return {"on": False, "len": 0.0, "items": [], "heading": ""}
    items = checklist(project, ph, total - 2.6)
    length = end_length(len(items))
    if total - length < 3:
        items, length = [], 2.6
    typed = " ".join(str(settings.get("endText") or "").split())[:40]
    heading = typed or (_short(title, 30) if items else "") or ("Quick recap" if items else "Thanks for watching")
    return {"on": True, "len": length, "items": items, "heading": heading}


def hook_on(project: dict, title: str, total: float) -> bool:
    return bool(title) and float(total) >= 6


def events(project: dict, width: int, height: int, total: float, title: str) -> list[str]:
    from . import captions
    settings = project.get("settings") or {}
    lay = layout(width, height, quiet(project))
    words = captions.timeline_words(project) if settings.get("captions", True) else []
    ph = phrases(words)
    end = plan_end(project, total, title, phrases(captions.timeline_words(project)))
    end_start = total - end["len"] if end["on"] else total
    out: list[str] = []
    out += _caption_events(ph, width, lay, end_start if end["on"] else None)
    if hook_on(project, title, total):
        out += _hook_events(title, width, height, lay)
    out += _counter_events(steps(project), end_start, width, lay)
    if end["on"]:
        if end["items"]:
            out += _checklist_events(end["items"], end["heading"], end_start, total, width, height, lay)
        else:
            cx, cy = width / 2, sum(lay["box"][1::2]) / 2
            out.append(f"Dialogue: 6,{_ts(end_start + 0.2)},{_ts(total)},ExHook,,0,0,0,,{{\\an5\\pos({_f(cx)},{_f(cy)})"
                       f"\\fscx70\\fscy70\\t(0,180,\\fscx106\\fscy106)\\t(180,300,\\fscx100\\fscy100)}}{_esc(end['heading'])}")
    return out


def counts(project: dict, title: str, total: float) -> dict:
    from . import captions
    settings = project.get("settings") or {}
    ph = phrases(captions.timeline_words(project))
    end = plan_end(project, total, title, ph)
    st = steps(project)
    return {
        "phrases": len(ph) if settings.get("captions", True) else 0,
        "keywords": sum(1 for p in ph if p["key"] is not None) if settings.get("captions", True) else 0,
        "counter": len(st) if len(st) >= 2 else 0,
        "hook": hook_on(project, title, total),
        "checklist": len(end["items"]),
        "endCard": end["on"],
        "endLen": end["len"],
    }


# --------------------------------------------------------------------------- the floating card (FFmpeg)

def slide_times(project: dict, total: float, end_start: float, hook: bool) -> list[float]:
    """When the card slides in: after the hook, then on each new shot (not too close together)."""
    times = [HOOK_END] if hook else []
    t = 0.0
    for c in project.get("clips") or []:
        if t > 0.01:
            last = times[-1] if times else -10
            if t - last >= 1.2 and t < end_start - 1.0 and (not hook or t > HOOK_END + 0.8):
                times.append(round(t, 3))
        t += c["out"] - c["in"]
    return times


def write_images(workdir: str, width: int, height: int, geo: dict) -> dict:
    """The dark canvas, the card's rounded mask and its soft shadow, as PNG files."""
    import cv2
    import numpy as np

    lay = layout(width, height)
    u = lay["u"]
    cw, ch = geo["card"]
    m = geo["margin"]
    r = geo["radius"]
    gx, gy = geo["centre"]

    def rrect_mask(w: int, h: int, rad: int, ss: int = 4) -> np.ndarray:
        big = np.zeros((h * ss, w * ss), np.uint8)
        R = rad * ss
        cv2.rectangle(big, (R, 0), (w * ss - R - 1, h * ss - 1), 255, -1)
        cv2.rectangle(big, (0, R), (w * ss - 1, h * ss - R - 1), 255, -1)
        for x, y in ((R, R), (w * ss - R - 1, R), (R, h * ss - R - 1), (w * ss - R - 1, h * ss - R - 1)):
            cv2.circle(big, (x, y), R, 255, -1, lineType=cv2.LINE_AA)
        return cv2.resize(big, (w, h), interpolation=cv2.INTER_AREA)

    # Canvas: near-black, a soft glow behind the card, a faint dot grid, and two cards stacked
    # behind the video card for depth.
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    d = np.sqrt(((xx - gx) / (width * 0.7)) ** 2 + ((yy - gy) / (height * 0.5)) ** 2)
    glow = np.clip(1 - d, 0, 1) ** 2
    base = np.array(BG_RGB[::-1], np.float32)
    img = base + glow[..., None] * np.array([22, 16, 12], np.float32)
    step = max(8, int(u * 4))
    dots = ((xx.astype(int) % step == step // 2) & (yy.astype(int) % step == step // 2))
    img[dots] += 14
    img = np.clip(img, 0, 255).astype(np.uint8)
    for angle, scale, dy, shade in ((6.0, 0.86, -u * 3.6, 26), (-3.5, 0.93, -u * 1.8, 34)):
        w2, h2 = int(cw * scale), int(ch * scale)
        mask = rrect_mask(w2, h2, r)
        pad = int(max(w2, h2) * 0.3)
        layer = np.zeros((h2 + 2 * pad, w2 + 2 * pad), np.uint8)
        layer[pad:pad + h2, pad:pad + w2] = mask
        rot = cv2.getRotationMatrix2D((layer.shape[1] / 2, layer.shape[0] / 2), angle, 1.0)
        layer = cv2.warpAffine(layer, rot, (layer.shape[1], layer.shape[0]), flags=cv2.INTER_LINEAR)
        ox, oy = int(gx - layer.shape[1] / 2), int(gy + dy - layer.shape[0] / 2)
        x0, y0 = max(0, ox), max(0, oy)
        x1, y1 = min(width, ox + layer.shape[1]), min(height, oy + layer.shape[0])
        if x1 <= x0 or y1 <= y0:
            continue
        a = layer[y0 - oy:y1 - oy, x0 - ox:x1 - ox].astype(np.float32)[..., None] / 255
        colour = np.array([shade + 6, shade + 2, shade], np.float32)
        region = img[y0:y1, x0:x1].astype(np.float32)
        img[y0:y1, x0:x1] = np.clip(region * (1 - a) + colour * a, 0, 255).astype(np.uint8)

    paths = {k: os.path.join(workdir, f"explainer_{k}.png") for k in ("bg", "mask", "shadow")}
    cv2.imwrite(paths["bg"], img)
    cv2.imwrite(paths["mask"], rrect_mask(cw, ch, r))
    # Shadow: the card's shape, blurred, a little lower, on the rotation canvas (BGRA).
    sh = np.zeros((ch + 2 * m, cw + 2 * m), np.float32)
    off = int(u * 1.6)
    sh[m + off:m + off + ch, m:m + cw] = rrect_mask(cw, ch, r).astype(np.float32)[: max(0, min(ch, sh.shape[0] - m - off))]
    sigma = max(2.0, u * 1.6)
    sh = cv2.GaussianBlur(sh, (0, 0), sigma) * 0.75
    bgra = np.zeros((sh.shape[0], sh.shape[1], 4), np.uint8)
    bgra[..., 3] = np.clip(sh, 0, 255).astype(np.uint8)
    cv2.imwrite(paths["shadow"], bgra)
    return paths


def _sum_terms(times: list[float], term) -> str:
    return "+".join(term(t) for t in times) or "0"


def card_filters(project: dict, width: int, height: int, fps: float, total: float, title: str,
                 src: str, bg: int, mask: int, shadow: int, out: str) -> list[str]:
    """Filtergraph lines: the edited picture [src] on a floating card over the canvas -> [out].
    bg, mask, shadow are the input indexes of the three images."""
    geo = card_geometry(project, width, height)
    lay = layout(width, height)
    u = lay["u"]
    words = captions_words(project)
    end = plan_end(project, total, title, phrases(words))
    end_start = total - end["len"] if end["on"] else total + 10
    hook = hook_on(project, title, total)
    slides = slide_times(project, total, end_start, hook)
    fw, fh = geo["content"]
    cx0, cy0 = geo["crop"]
    cw, ch = geo["card"]
    ow, oh = geo["canvas"]
    gx, gy = geo["centre"]
    d = SLIDE

    def ease(t: float) -> str:  # 1 -> 0 over the slide, cubic ease-out
        return f"if(between(t,{t:.3f},{t + d:.3f}),pow(1-(t-{t:.3f})/{d},3),0)"

    enter = _sum_terms(slides, ease)
    hidden = f"if(lt(t,{HOOK_END:.3f}),3,0)" if hook else "0"
    leave = f"if(gte(t,{end_start:.3f}),pow(min(1,(t-{end_start:.3f})/{d}),2),0)"
    x = f"{gx - ow / 2:.1f}+{width}*(({enter})*0.95+{hidden}-({leave})*1.2)"
    y = f"{gy - oh / 2:.1f}+{u * 0.9:.2f}*sin(2*PI*t/7)"
    kick = _sum_terms(slides, lambda t: f"if(between(t,{t:.3f},{t + d:.3f}),pow(1-(t-{t:.3f})/{d},2),0)")
    angle = f"-0.034+0.012*sin(2*PI*t/9)+0.10*({kick})-0.12*({leave})"
    return [
        f"[{src}]crop={fw}:{fh}:{cx0}:{cy0},scale={cw}:{ch},format=yuva420p[exc]",
        f"[{mask}:v]format=gray,scale={cw}:{ch}[exm]",
        "[exc][exm]alphamerge[exa]",
        f"[exa]rotate=a='{angle}':ow={ow}:oh={oh}:c=black@0[exr]",
        f"[{shadow}:v]format=yuva420p,rotate=a='{angle}':ow={ow}:oh={oh}:c=black@0[exs]",
        f"[{bg}:v]format=yuv420p,setsar=1[exb]",
        f"[exb][exs]overlay=x='{x}':y='{y}+{u * 0.4:.1f}':eval=frame:eof_action=pass:format=auto[exbs]",
        f"[exbs][exr]overlay=x='{x}':y='{y}':eval=frame:eof_action=pass:format=auto,format=yuv420p,trim=duration={total:.3f}[{out}]",
    ]


def captions_words(project: dict) -> list[dict]:
    from . import captions
    return captions.timeline_words(project)


def image_inputs(paths: dict, fps: float, total: float) -> list[str]:
    args = []
    for k in ("bg", "mask", "shadow"):
        args += ["-loop", "1", "-framerate", f"{fps}", "-t", f"{total + 0.5:.3f}", "-i", paths[k]]
    return args
