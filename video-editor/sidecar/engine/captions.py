"""Word-by-word captions from the transcript, burned in at export with libass.

The cues are built from the *timeline* (clips in order) and each source's transcript, so
they follow every trim, split and reorder. Words are grouped into short lines (2-3 words
on vertical/square video, up to 5 on landscape) and the word being spoken is highlighted.
The preview builds the same cues in app/src/lib/captions.ts: keep the rules in step.

The font is a bold system font found at export time (Arial Bold on Windows and macOS), so
nothing is bundled or redistributed.
"""

from __future__ import annotations

import os
import re
import shutil
import sys

SENTENCE_END = (".", "?", "!")
MAX_GAP = 0.6       # a longer silence starts a new line
LINGER = 0.4        # keep a line up this long after its last word
HIGHLIGHT = "&H0000D7FF&"  # ASS colours are &HAABBGGRR: this is gold (#FFD700)


def layout_limits(width: int, height: int) -> tuple[int, int]:
    """(max words, max characters) per caption line for this frame shape."""
    return (3, 16) if width <= height * 1.1 else (5, 30)


def fix_key(source_id: str, start: float) -> str:
    """How a corrected caption word is stored in project["wordFixes"] (same in the app)."""
    return f"{source_id}|{float(start):.3f}"


def timeline_words(project: dict, with_clip: bool = False) -> list[dict]:
    """Every spoken word on the timeline, in timeline seconds (with_clip: also the clip id and
    the time into that clip, for graphics anchored to a clip)."""
    analysis = project.get("analysis") or {}
    fixes = project.get("wordFixes") or {}  # the user's corrections, by fix_key
    out: list[dict] = []
    t0 = 0.0
    previous: set[tuple] = set()  # words already shown by the clip before (no doubles)
    for clip in project.get("clips", []):
        dur = clip["out"] - clip["in"]
        if dur <= 0:
            continue
        if clip.get("hold"):  # a held frame says nothing
            t0 += dur
            continue
        shown: set[tuple] = set()
        for seg in (analysis.get(clip["sourceId"]) or {}).get("transcript") or []:
            if seg["end"] < clip["in"] or seg["start"] > clip["out"]:
                continue
            for w in seg.get("words") or []:
                mid = (w["start"] + w["end"]) / 2
                text = re.sub(r"^-+(?=\w)", "", (w.get("word") or "").strip())  # "-resolution" (split word)
                fix = fixes.get(fix_key(clip["sourceId"], w["start"]))
                if fix is not None:
                    text = " ".join(str(fix).split())  # "" removes the word
                key = (clip["sourceId"], w["start"], w["end"])
                # Middle inside, or at least 0.1 s inside (Whisper stretches a first word back
                # into the pause before it).
                inside = min(clip["out"], w["end"]) - max(clip["in"], w["start"])
                if text and key not in previous and (clip["in"] <= mid < clip["out"] or inside >= 0.1):
                    shown.add(key)
                    out.append({
                        "word": text,
                        "start": round(t0 + max(0.0, w["start"] - clip["in"]), 3),
                        "end": round(t0 + min(dur, w["end"] - clip["in"]), 3),
                        **({"clipId": clip["id"], "at": round(max(0.0, w["start"] - clip["in"]), 3)} if with_clip else {}),
                    })
        t0 += dur
        previous = shown
    return out


def cues(words: list[dict], width: int, height: int) -> list[dict]:
    """Group words into caption lines: [{"start", "end", "words": [...]}]."""
    max_words, max_chars = layout_limits(width, height)
    lines: list[list[dict]] = []
    for w in words:
        cur = lines[-1] if lines else None
        if cur:
            last = cur[-1]
            chars = sum(len(x["word"]) + 1 for x in cur) + len(w["word"])
            if (len(cur) >= max_words or chars > max_chars or w["start"] - last["end"] > MAX_GAP
                    or last["word"].endswith(SENTENCE_END)):
                cur = None
        if cur is None:
            lines.append([w])
        else:
            cur.append(w)
    out = []
    for i, line in enumerate(lines):
        end = line[-1]["end"] + LINGER
        if i + 1 < len(lines):
            end = min(end, lines[i + 1][0]["start"])
        out.append({"start": line[0]["start"], "end": round(max(end, line[-1]["end"]), 3), "words": line})
    return out


def _ts(t: float) -> str:
    cs = int(round(max(0.0, t) * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def _esc(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", " ")


TITLE_START, TITLE_END = 0.15, 2.9
_CAMERA_NAME = re.compile(r"^(img|vid|video|dsc|dscn|mov|mvi|pxl|gopr|gp|dji|wa|screen ?recording|clip|untitled)[\s_-]*\d*", re.I)
_DEFAULT_NAMES = {"", "untitled edit", "untitled", "new project"}


def title_text(project: dict) -> str:
    """The title card text: typed title, else the project name, else a tidy file name."""
    settings = project.get("settings") or {}
    if not settings.get("titleCard", True):
        return ""
    typed = " ".join(str(settings.get("titleText") or "").split())
    if typed:
        return typed[:60]
    name = " ".join(str(project.get("name") or "").split())
    if name.lower() not in _DEFAULT_NAMES:
        return name[:60]
    for src in project.get("sources") or []:
        stem = os.path.splitext(os.path.basename(src.get("name") or src.get("path") or ""))[0]
        words = [w for w in re.split(r"[\s_.\-]+", stem) if w]
        letters = [w for w in words if re.fullmatch(r"[^\W\d_]{3,}", w)]
        if _CAMERA_NAME.match(stem) or not letters or sum(len(w) for w in letters) < 0.6 * len("".join(words)):
            continue
        return " ".join(w if w.isupper() else w.capitalize() for w in words)[:60]
    # A strong line from the first seconds of speech (set by auto-edit, pipeline.spoken_title).
    spoken = " ".join(str(project.get("spokenTitle") or "").split())
    if spoken:
        return spoken[:60]
    # Phone and WhatsApp names carry the date they were filmed ("VID-20261219-WA0001",
    # "WhatsApp Video 2026-12-19 at ..."): a month and year makes a soft title.
    for src in project.get("sources") or []:
        d = dated_name(src)
        if d:
            return d
    return ""


def dated_name(src: dict) -> str:
    """"December 2026" from a phone or WhatsApp file name with the filming date, else ""."""
    m = _DATE.search(os.path.basename(src.get("name") or src.get("path") or ""))
    if m and 1 <= int(m.group(2)) <= 12 and 1 <= int(m.group(3)) <= 31:
        return f"{_MONTHS[int(m.group(2)) - 1]} {m.group(1)}"
    return ""


_DATE = re.compile(r"(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)")
_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
           "October", "November", "December"]


def _title_event(title: str, total: float | None) -> str:
    end = TITLE_END if total is None else min(TITLE_END, max(0.5, total - 0.1))
    return f"Dialogue: 1,{_ts(TITLE_START)},{_ts(end)},Title,,0,0,0,,{{\\fad(250,400)}}{_esc(title)}"


def to_ass(cue_list: list[dict], width: int, height: int, font: str, title: str = "", total: float | None = None,
           caption_style: str = "clean", extra_styles: list[str] | None = None,
           extra_events: list[str] | None = None, margin_bottom: float | None = None,
           cut_after: float | None = None) -> str:
    """An ASS subtitle script: one event per word, with that word highlighted, an optional plain
    title card (used when motion graphics are off) and any motion-graphics styles and events.

    caption_style: "clean" (gold highlight), "bold" (upper case, the spoken word pops in gold)
    or "film" (small and quiet, no highlight)."""
    vertical = width <= height * 1.1
    size = round((width * 0.09) if vertical else (height * 0.085))
    if caption_style == "film":
        size = round(size * 0.62)
    outline = max(2, round(size * 0.09))
    margin_v = round(height * (0.22 if vertical else 0.10)) if margin_bottom is None else round(margin_bottom)
    margin_h = round(width * 0.06)
    head = (
        "[Script Info]\nScriptType: v4.00+\n"
        f"PlayResX: {width}\nPlayResY: {height}\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n"
        "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
        "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, "
        "Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
        f"Style: Caption,{font},{size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,"
        f"{outline},{max(1, outline // 2)},2,{margin_h},{margin_h},{margin_v},1\n"
        # BorderStyle 3: an opaque box in OutlineColour (here 38% see-through black) behind the title.
        f"Style: Title,{font},{round(size * 1.15)},&H00FFFFFF,&H00FFFFFF,&H60000000,&H60000000,-1,0,0,0,100,100,0,0,3,"
        f"{max(8, round(size * 0.28))},0,8,{margin_h},{margin_h},{round(height * 0.09)},1\n"
        + "".join(line + "\n" for line in (extra_styles or []))
        + "\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
    )
    events = [_title_event(title, total)] if title else []
    events += extra_events or []
    for cue in cue_list:
        ws = cue["words"]
        for i, w in enumerate(ws):
            start = cue["start"] if i == 0 else w["start"]
            end = ws[i + 1]["start"] if i + 1 < len(ws) else cue["end"]
            if caption_style == "film":
                if i > 0:
                    continue  # one quiet event per line, no word highlight
                end = cue["end"]
            if cut_after is not None:  # no captions under the end card
                if start >= cut_after:
                    continue
                end = min(end, cut_after)
            if end - start < 0.01:
                continue
            if caption_style == "film":
                text = _esc(" ".join(x["word"] for x in ws))
            elif caption_style == "bold":
                text = " ".join(
                    f"{{\\c{HIGHLIGHT}\\fscx80\\fscy80\\t(0,90,\\fscx118\\fscy118)\\t(90,170,\\fscx110\\fscy110)}}"
                    f"{_esc(x['word'].upper())}{{\\c&H00FFFFFF&\\fscx100\\fscy100}}"
                    if j == i else _esc(x["word"].upper())
                    for j, x in enumerate(ws)
                )
            else:
                text = " ".join(
                    f"{{\\c{HIGHLIGHT}\\fscx108\\fscy108}}{_esc(x['word'])}{{\\c&H00FFFFFF&\\fscx100\\fscy100}}"
                    if j == i else _esc(x["word"])
                    for j, x in enumerate(ws)
                )
            events.append(f"Dialogue: 0,{_ts(start)},{_ts(end)},Caption,,0,0,0,,{text}")
    return head + "\n".join(events) + "\n"


# Bold system fonts: (file, family name libass will match).
_FONT_CANDIDATES = {
    "win32": [("arialbd.ttf", "Arial"), ("segoeuib.ttf", "Segoe UI"), ("verdanab.ttf", "Verdana")],
    "darwin": [("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "Arial"),
               ("/Library/Fonts/Arial Bold.ttf", "Arial"),
               ("/System/Library/Fonts/Supplemental/Verdana Bold.ttf", "Verdana")],
    "linux": [("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "Liberation Sans"),
              ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "DejaVu Sans"),
              ("/usr/share/fonts/opentype/inter/Inter-Bold.otf", "Inter")],
}


# Serif system fonts for the film titles.
_SERIF_CANDIDATES = {
    "win32": [("times.ttf", "Times New Roman"), ("georgia.ttf", "Georgia"), ("cambria.ttc", "Cambria")],
    "darwin": [("/System/Library/Fonts/Supplemental/Times New Roman.ttf", "Times New Roman"),
               ("/System/Library/Fonts/Supplemental/Georgia.ttf", "Georgia"),
               ("/Library/Fonts/Georgia.ttf", "Georgia")],
    "linux": [("/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf", "Liberation Serif"),
              ("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", "DejaVu Serif")],
}


# Regular (not bold) sans fonts, for the thin explainer captions; same families as the bold ones.
_REGULAR_CANDIDATES = {
    "win32": [("arial.ttf", "Arial"), ("segoeui.ttf", "Segoe UI"), ("verdana.ttf", "Verdana")],
    "darwin": [("/System/Library/Fonts/Supplemental/Arial.ttf", "Arial"), ("/Library/Fonts/Arial.ttf", "Arial")],
    "linux": [("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", "Liberation Sans"),
              ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "DejaVu Sans")],
}


def find_font(kind: str = "sans") -> tuple[str, str] | None:
    """(font file, family) of a bold sans (kind="serif": a serif; kind="regular": a regular-weight
    sans) system font, or None."""
    windir = os.environ.get("WINDIR") or os.environ.get("SystemRoot") or "C:\\Windows"
    table = {"serif": _SERIF_CANDIDATES, "regular": _REGULAR_CANDIDATES}.get(kind, _FONT_CANDIDATES)
    for file, family in table.get(sys.platform if sys.platform in table else "linux", []):
        path = os.path.join(windir, "Fonts", file) if sys.platform == "win32" else file
        if os.path.exists(path):
            return path, family
    return None


def prepare(project: dict, width: int, height: int, play_res: tuple[int, int], workdir: str,
            with_captions: bool = True, total: float | None = None) -> tuple[str, str] | None:
    """Write the ASS file (captions and/or title card) and a one-font folder into workdir.
    Returns (ass path, fonts dir), or None when there is nothing to show or no usable font."""
    from . import graphics

    settings = project.get("settings") or {}
    template = graphics.template_for(settings)
    words = timeline_words(project) if with_captions else []
    title = title_text(project)
    pw, ph = play_res
    length = total or sum(c["out"] - c["in"] for c in project.get("clips", []))
    extra = graphics.events(project, pw, ph, length, title)
    end_card = template and graphics.counts(project, template, title, length)["endCard"]
    if not words and not title and not extra:
        return None
    font = find_font()
    if font is None:
        return None
    serif = find_font("serif") or font
    regular = find_font("regular")
    fonts_dir = os.path.join(workdir, "fonts")
    os.makedirs(fonts_dir, exist_ok=True)
    for path in {font[0], serif[0]} | ({regular[0]} if regular and regular[1] == font[1] else set()):
        shutil.copy(path, os.path.join(fonts_dir, os.path.basename(path)))
    margin = None
    if graphics._letterbox_on(settings) and ph < pw:
        margin = graphics.letterbox_bar(pw, ph) + ph * 0.04
    ass = os.path.join(workdir, "captions.ass")
    with open(ass, "w", encoding="utf-8") as f:
        explained = template == "explainer"  # it draws its own phrase captions
        f.write(to_ass(
            cues(words, pw, ph) if words and not explained else [], pw, ph, font[1],
            "" if template else title, total,
            caption_style=template or "clean",
            extra_styles=graphics.styles(pw, ph, font[1], serif[1]) if template else None,
            extra_events=extra, margin_bottom=margin,
            cut_after=(length - graphics.end_length(project, template, title, length)) if end_card and template != "film" else None,
        ))
    return ass, fonts_dir
