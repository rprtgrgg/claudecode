"""What the picture looks like over time, for footage without talking (b-roll, holiday clips).

One cheap pass over each source at 4 frames a second, 96 pixels wide, in grey:
  motion - how much changes from one sample to the next (0..1): people moving, a dog running,
           waves; a static or repeated shot scores low
  sharp  - focus / detail (Laplacian variance, squashed to 0..1): blurry frames score low
  thumbs - an 8x8 thumbnail once a second, to spot pieces that look the same (repeats)
  bars   - black bars burned into the picture, once a second (a wide video saved as a tall
           one, a forwarded clip): [top, bottom, left, right] as fractions of the frame
The picker uses these to choose lively, sharp, different moments instead of equal slices.
"""

from __future__ import annotations

import subprocess

import numpy as np

from . import ffmpeg

FPS = 4.0
WIDTH = 96


def measure(path: str, width: int, height: int) -> dict | None:
    """{"fps", "motion": [...], "sharp": [...], "thumbs": [[64 values] per second]} or None."""
    try:
        import cv2
    except Exception:  # pragma: no cover - cv2 ships with the engine
        return None
    if not width or not height:
        return None
    h = max(2, int(round(height * WIDTH / width / 2)) * 2)
    try:
        raw = subprocess.run(
            [ffmpeg.ffmpeg_bin(), "-v", "error", "-i", path, "-vf", f"fps={FPS},scale={WIDTH}:{h},format=gray",
             "-f", "rawvideo", "-pix_fmt", "gray", "-"],
            capture_output=True, timeout=600, creationflags=ffmpeg._NO_WINDOW,
        ).stdout
    except Exception:
        return None
    n = len(raw) // (WIDTH * h)
    if n < 1:
        return None
    frames = np.frombuffer(raw[: n * WIDTH * h], np.uint8).reshape(n, h, WIDTH).astype(np.float32)
    diff = np.abs(np.diff(frames, axis=0)).mean(axis=(1, 2)) / 255.0 if n > 1 else np.zeros(0, np.float32)
    motion = np.concatenate([[diff[0] if diff.size else 0.0], diff])
    sharp = np.array([cv2.Laplacian(f, cv2.CV_32F).var() for f in frames], np.float32)
    sharp = 1 - np.exp(-sharp / 400.0)  # 0 = soft/blurred, ~1 = crisp detail
    step = int(FPS)
    thumbs = [cv2.resize(frames[i], (8, 8), interpolation=cv2.INTER_AREA).reshape(-1).round().astype(int).tolist()
              for i in range(0, n, step)]
    bars = []
    for i in range(0, n, step):
        chunk = frames[i:i + step]
        rows, cols = chunk.max(axis=(0, 2)), chunk.max(axis=(0, 1))
        bars.append([round(_edge(rows) / h, 4), round(_edge(rows[::-1]) / h, 4),
                     round(_edge(cols) / WIDTH, 4), round(_edge(cols[::-1]) / WIDTH, 4)])
    return {"fps": FPS, "motion": np.round(motion, 4).tolist(), "sharp": np.round(sharp, 3).tolist(),
            "thumbs": thumbs, "bars": bars}


BLACK = 28  # brightest a burned-in bar gets (0..255), compressed video included


def _edge(line: np.ndarray) -> int:
    """How many rows (or columns) from the start are black in every sampled frame."""
    lit = np.nonzero(line > BLACK)[0]
    return int(lit[0]) if lit.size else 0


def box(vis: dict | None, start: float, end: float, width: int, height: int) -> list[int] | None:
    """[x, y, w, h] in source pixels of the picture inside burned-in black bars between start
    and end, or None when there are no bars worth cropping (under 2% a side)."""
    bars = (vis or {}).get("bars")
    if not bars or not width or not height:
        return None
    a = max(0, int(round(start)))
    b = max(a + 1, int(round(end)))
    span_bars = bars[a:b] or bars[-1:]
    top, bottom, left, right = (min(v[i] for v in span_bars) for i in range(4))
    top, bottom = (v if v >= 0.02 else 0.0 for v in (top, bottom))
    left, right = (v if v >= 0.02 else 0.0 for v in (left, right))
    if not (top or bottom or left or right) or top + bottom > 0.7 or left + right > 0.7:
        return None
    pad = 0.006  # a hair inside, so no dark line is left at the edge
    x0 = (left + pad) * width if left else 0.0
    x1 = (1 - right - pad) * width if right else float(width)
    y0 = (top + pad) * height if top else 0.0
    y1 = (1 - bottom - pad) * height if bottom else float(height)
    x, y = int(x0) // 2 * 2, int(y0) // 2 * 2
    w, h = int(x1 - x) // 2 * 2, int(y1 - y) // 2 * 2
    return [x, y, w, h]


def span(vis: dict | None, start: float, end: float) -> dict:
    """Average motion and sharpness between start and end, and the mean thumbnail."""
    if not vis or not vis.get("motion"):
        return {"motion": 0.0, "sharp": 0.0, "thumb": None}
    fps = float(vis.get("fps") or FPS)
    a, b = int(start * fps), max(int(start * fps) + 1, int(end * fps))
    m = np.asarray(vis["motion"][a:b], np.float32)
    s = np.asarray(vis["sharp"][a:b], np.float32)
    t = vis.get("thumbs") or []
    ta, tb = int(start), max(int(start) + 1, int(end))
    th = np.asarray(t[ta:tb], np.float32)
    return {
        "motion": round(float(m.mean()), 4) if m.size else 0.0,
        "sharp": round(float(s.mean()), 3) if s.size else 0.0,
        "thumb": th.mean(axis=0).round(1).tolist() if th.size else None,
    }


def looks_alike(a: dict, b: dict) -> bool:
    """Two pieces show nearly the same thing (same framing, same amount of movement)."""
    ta, tb = a.get("thumb"), b.get("thumb")
    if ta is None or tb is None:
        return False
    picture = float(np.abs(np.asarray(ta) - np.asarray(tb)).mean())
    ma, mb = float(a.get("motion") or 0), float(b.get("motion") or 0)
    similar_motion = abs(ma - mb) <= 0.35 * max(ma, mb, 0.01)
    return picture < 7.0 and similar_motion
