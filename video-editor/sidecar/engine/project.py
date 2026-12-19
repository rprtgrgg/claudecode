"""Project file (project.json) shared by the engine and the UI.

The timeline is one magnetic video track (clips play back to back, in order) plus an
optional music bed. Times are seconds in the clip's source file.

{
  "version": 1, "id": "...", "name": "...",
  "sources": [{"id", "path", "name", "duration", "width", "height", "fps", "hasAudio", "hasVideo"}],
  "settings": {... see DEFAULT_SETTINGS ...},
  "clips": [{"id", "sourceId", "in", "out", "label", "reason", "transition"?: {"type", "duration"}}],
           (a clip's transition is the one INTO it from the previous clip; none = hard cut)
  "music": {"id", "path", "name", "offset", "bpm", "beats"} | null,
  "draft": {"picker", "model", "title", "notes", "createdAt"} | null,
  "analysis": {"<sourceId>": {"scenes": [..cut times..], "keep": [[s, e]], "transcript": [...]}}
}
"""

from __future__ import annotations

import json
import os
import tempfile

from . import paths

DEFAULT_SETTINGS = {
    "width": 1920,
    "height": 1080,
    "fps": 30,
    "targetDuration": 60,
    "style": "",
    "colorPreset": "natural",
    "musicId": None,
    "musicVolume": 0.35,
    "ducking": True,
    "beatSync": True,
    "silenceThreshold": 0.04,
    "silenceMargin": 0.2,
    "useClaude": True,
    "whisperModel": "large-v3-turbo",
    "language": None,
    "captionLanguage": "auto",  # auto | en | tl (Tagalog/Filipino) | taglish (mixed)
    "sceneThreshold": 27.0,
    # Style and pacing (a style preset fills these in; see styles.py).
    "stylePreset": None,
    "minClip": 1.0,
    "maxClip": 12.0,
    "beatEvery": 1,  # cut every N beats when beatSync is on (4 = once a bar)
    "transition": {"type": "cut", "duration": 0.0},  # default transition between clips
    "fadeEnds": False,  # fade in from / out to black at the start and end
    # Polish (applied by auto-edit and export).
    "tightenSpeech": "tight",  # off | natural | tight: cut pauses/fillers inside speech
    "zoom": "punchy",  # off | subtle | punchy: punch-ins on jump cuts, slow push-ins
    "captions": True,  # burn in word-by-word captions from the transcript
    "levelAudio": True,  # even out speech loudness (EBU R128, -16 LUFS) on export
    "titleCard": True,  # show a title over the first seconds
    "titleText": "",  # empty: the project name, else a tidy version of the file name
    "titleSub": "",  # a second, smaller title line (place, date...)
    "titleColor": "",  # film titles: "#RRGGBB", empty = white
    # Motion graphics (graphics.py): auto = by style (film / clean / bold), or one of those, or off.
    "graphics": "auto",
    # Framing (zoom.framing): a clip of another shape (square or wide in a vertical video) is
    # auto = cropped around the face to fill the frame, or shown whole over a blurred copy
    # when there is no face; fill = always crop; fit = whole picture with black bars.
    "framing": "auto",
    # Sound effects (sfx.py): auto = by style, subtle, punchy or off.
    "sfx": "auto",
    "endCard": True,
    "endText": "",  # empty: "Thanks for watching" (film: the title)
    "letterbox": False,  # 2.39:1 bars (film look)
    "grain": False,  # film grain
}


def load(path: str) -> dict:
    with open(path, encoding="utf-8") as f:
        project = json.load(f)
    project.setdefault("version", 1)
    project.setdefault("sources", [])
    project.setdefault("clips", [])
    project.setdefault("music", None)
    project.setdefault("draft", None)
    project.setdefault("analysis", {})
    saved = project.get("settings") or {}
    if "captionLanguage" not in saved and saved.get("whisperModel") in ("tiny", "base", "small"):
        saved = {k: v for k, v in saved.items() if k != "whisperModel"}  # older builds' default: upgrade
    project["settings"] = {**DEFAULT_SETTINGS, **saved}
    # Projects saved by older builds may hold "\\?\C:\...\assets\music/x.m4a" (WinError 123).
    music = project.get("music")
    if isinstance(music, dict) and music.get("path"):
        music["path"] = paths.plain(music["path"])
    for src in project["sources"]:
        if str(src.get("path", "")).startswith(("\\\\?\\", "//?/")):
            src["path"] = paths.plain(src["path"])
    return project


def save(path: str, project: dict) -> None:
    """Atomic write so a crash never leaves a half-written project."""
    folder = os.path.dirname(os.path.abspath(path))
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(project, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def cache_dir(project_path: str) -> str:
    d = os.path.join(os.path.dirname(os.path.abspath(project_path)), "cache")
    os.makedirs(d, exist_ok=True)
    return d


def timeline_duration(project: dict) -> float:
    return sum(max(0.0, c["out"] - c["in"]) for c in project.get("clips", []))
