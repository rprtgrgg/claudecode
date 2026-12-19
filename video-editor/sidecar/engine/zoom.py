"""Zooms and punch-ins, the way an editor dresses up talking footage.

- Punch-in: on a jump cut (the next piece of the same take), alternate between the wide
  framing and a closer crop, so the cut reads as a deliberate change of shot.
- Push-in: a slow zoom over a new shot, every other new shot, to keep the picture alive.

Each clip gets `zoom = {"type": "punch"|"push", "scale": s, "x": fx, "y": fy}` where (fx, fy)
is the point to zoom towards, as a fraction of the *source* frame (a detected face if there
is one, else the centre). render.py turns it into FFmpeg filters; the preview into CSS.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

import numpy as np

from . import ffmpeg

LEVELS = {
    # punch-in scale, push-in amount (scale grows from 1 to 1 + push over the clip)
    "subtle": (1.12, 0.06),
    "punchy": (1.22, 0.12),
}
JUMP_GAP = 2.0  # same source, next in-point within this many seconds = a jump cut
MIN_PUSH = 1.5  # shortest clip worth a push-in


def _is_jump(prev: dict, clip: dict) -> bool:
    if prev["sourceId"] != clip["sourceId"]:
        return False
    if prev.get("group") is not None and prev.get("group") == clip.get("group"):
        return True
    return -0.1 <= clip["in"] - prev["out"] <= JUMP_GAP


MODEL = Path(__file__).resolve().parent / "data" / "face_detection_yunet_2023mar.onnx"
FRAME_WIDTH = 320
_detector = None


def face_detector():
    """OpenCV's YuNet face detector (model in engine/data, MIT licence), or None."""
    global _detector
    if _detector is None:
        _detector = False
        try:
            import cv2
            try:  # errors only; the DNN backend warns on stderr otherwise
                cv2.utils.logging.setLogLevel(cv2.utils.logging.LOG_LEVEL_ERROR)
            except Exception:
                pass
            if MODEL.is_file():
                _detector = cv2.FaceDetectorYN.create(str(MODEL), "", (FRAME_WIDTH, FRAME_WIDTH), 0.7, 0.3, 50)
        except Exception:
            _detector = False
    return _detector or None


def _frame(path: str, t: float, w: int, h: int, width: int = FRAME_WIDTH) -> np.ndarray | None:
    """One BGR frame at time t, `width` pixels wide (source is w x h, as displayed)."""
    try:
        if not w or not h:
            return None
        height = max(2, int(round(h * width / w / 2)) * 2)
        out = subprocess.run(
            [ffmpeg.ffmpeg_bin(), "-v", "error", "-ss", f"{max(0.0, t):.3f}", "-i", path, "-frames:v", "1",
             "-vf", f"scale={width}:{height}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
            capture_output=True, timeout=30, creationflags=ffmpeg._NO_WINDOW,
        ).stdout
        size = width * height * 3
        if len(out) < size:
            return None
        return np.frombuffer(out[:size], np.uint8).reshape(height, width, 3)
    except Exception:
        return None


def find_face(img: np.ndarray) -> tuple[float, float] | None:
    """Centre (eye level) of the biggest face in a BGR image, as fractions, or None."""
    det = face_detector()
    if det is None:
        return None
    try:
        det.setInputSize((img.shape[1], img.shape[0]))
        _, faces = det.detect(np.ascontiguousarray(img))
    except Exception:
        return None
    if faces is None or len(faces) == 0:
        return None
    x, y, w, h = max(faces, key=lambda f: f[2] * f[3])[:4]
    if w < img.shape[1] / 20:
        return None
    # Aim a little above the face centre (eyes), like a framed close-up.
    fx = min(1.0, max(0.0, (x + w / 2) / img.shape[1]))
    fy = min(1.0, max(0.0, (y + h * 0.45) / img.shape[0]))
    return round(float(fx), 3), round(float(fy), 3)


_FACES: dict[tuple[str, int], tuple[float, float] | None] = {}


def face_at(src: dict, t: float) -> tuple[float, float] | None:
    """The biggest face near time t (looked up once per 3 s of source), or None."""
    key = (src.get("path", ""), int(t // 3))
    if key not in _FACES:
        img = None
        if face_detector() is not None:
            img = _frame(src["path"], t, int(src.get("width") or 0), int(src.get("height") or 0))
        _FACES[key] = find_face(img) if img is not None else None
    return _FACES[key]


def focus_point(src: dict, t: float) -> tuple[float, float]:
    """Where to zoom towards: the biggest face in the frame at t, else the centre."""
    return face_at(src, t) or (0.5, 0.5)


FRAMING_MODES = ("auto", "fit", "fill")


MIN_KEPT_HEIGHT = 0.75  # auto fill only if the crop keeps this much of the picture's height


def framing(clips: list[dict], sources: dict[str, dict], width: int, height: int, mode: str = "auto",
            find_face_at=face_at, visible_height: float | None = None, find_box=None) -> list[dict]:
    """How each clip fills the output frame when its shape differs (a square or wide clip in a
    vertical video, say). Sets clip["frame"]:
      {"mode": "fill", "x", "y"} - crop to fill the frame, centred on the speaker's face
      {"mode": "blur"}           - the whole picture over a blurred, darker copy of itself
    and removes it when the shapes match or mode is "fit" (plain black bars).
    find_box(src, start, end) gives the picture inside black bars burned into the footage
    ([x, y, w, h] or None); the bars are cut off first ("box") and the rest decided on what's left."""
    out = []
    for clip in clips:
        clip = {k: v for k, v in clip.items() if k != "frame"}
        src = sources.get(clip["sourceId"], {})
        full_w, full_h = float(src.get("width") or 0), float(src.get("height") or 0)
        box = find_box(src, clip["in"], clip["out"]) if (find_box and full_w and full_h and src.get("hasVideo", True)) else None
        sw, sh = (float(box[2]), float(box[3])) if box else (full_w, full_h)
        if mode == "fit" or not src.get("hasVideo", True) or not sw or not sh or abs(sw / sh - width / height) < 0.12 * (width / height):
            if box:
                clip["frame"] = {"box": box}
            out.append(clip)
            continue
        # Cropping a square or tall clip into a wide (or letterboxed) frame would cut the head
        # off, so "auto" only crops when most of the picture's height stays in view.
        fit = max(width / sw, height / sh)
        kept = min(1.0, (visible_height or height) / fit / sh)
        face = find_face_at(src, (clip["in"] + clip["out"]) / 2) if mode == "fill" or kept >= MIN_KEPT_HEIGHT else None
        if face is not None and box:  # face is a fraction of the whole frame: make it one of the box
            face = (min(1.0, max(0.0, (face[0] * full_w - box[0]) / sw)),
                    min(1.0, max(0.0, (face[1] * full_h - box[1]) / sh)))
        if face is not None or mode == "fill":
            fx, fy = face or (0.5, 0.45)
            clip["frame"] = {"mode": "fill", "x": fx, "y": fy}
        else:
            clip["frame"] = {"mode": "blur"}
        if box:
            clip["frame"]["box"] = box
        out.append(clip)
    return out


def _carries_on(a: dict | None, b: dict | None) -> bool:
    """b picks up the same footage exactly where a stopped (not a tightened-speech jump cut)."""
    return (a is not None and b is not None and a["sourceId"] == b["sourceId"]
            and abs(b["in"] - a["out"]) < 0.05
            and (b.get("group") is None or b.get("group") != a.get("group")))


def plan(clips: list[dict], sources: dict[str, dict], level: str = "subtle", find_focus=focus_point) -> list[dict]:
    """Return clips with a `zoom` set where one helps (removes any previous auto zoom)."""
    if level not in LEVELS:
        return [{k: v for k, v in c.items() if k != "zoom"} for c in clips]
    punch, push = LEVELS[level]
    out: list[dict] = []
    focus_cache: dict[tuple[str, int], tuple[float, float]] = {}
    new_shots = 0
    for k, clip in enumerate(clips):
        clip = {key: v for key, v in clip.items() if key != "zoom"}
        src = sources.get(clip["sourceId"], {})
        if not src.get("hasVideo", True):
            out.append(clip)
            continue

        def focus() -> tuple[float, float]:
            mid = (clip["in"] + clip["out"]) / 2
            key = (clip["sourceId"], int(mid // 3))  # one look per 3 s of source
            if key not in focus_cache:
                focus_cache[key] = find_focus(src, mid)
            return focus_cache[key]

        if (clip.get("frame") or {}).get("mode") == "fill":
            # Already cropped in to fill the frame: zoom in less so the head isn't cut off.
            punch, push = 1 + (LEVELS[level][0] - 1) * 0.55, LEVELS[level][1] * 0.55
        else:
            punch, push = LEVELS[level]
        prev = out[-1] if out else None
        nxt = clips[k + 1] if k + 1 < len(clips) else None
        if _carries_on(prev, clip) or _carries_on(clip, nxt):
            # The shot simply carries on across the cut: a zoom here would look random,
            # and one just before it would snap back at the cut.
            out.append(clip)
            continue
        if prev is not None and _is_jump(prev, clip):
            if not (prev.get("zoom") or {}).get("type") == "punch":
                fx, fy = focus()
                clip["zoom"] = {"type": "punch", "scale": round(punch, 3), "x": fx, "y": fy}
        else:
            # Subtle: a slow push on every other new shot. Punchy: on every one.
            if (new_shots % 2 == 0 or level == "punchy") and clip["out"] - clip["in"] >= MIN_PUSH:
                fx, fy = focus()
                clip["zoom"] = {"type": "push", "scale": round(1 + push, 3), "x": fx, "y": fy}
            new_shots += 1
        out.append(clip)
    return out
