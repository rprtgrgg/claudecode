"""Shot/scene detection with PySceneDetect (BSD-3).

Frames are decoded by the separate FFmpeg binary at a small size and reduced rate and fed
to PySceneDetect's ContentDetector, so we never depend on OpenCV's video I/O and every
format FFmpeg can read works the same way here as in export.
"""

from __future__ import annotations

from typing import Callable

from scenedetect.common import FrameTimecode
from scenedetect.detectors import ContentDetector

from . import ffmpeg

ANALYSIS_FPS = 10.0
ANALYSIS_WIDTH = 256


def _seconds(tc: FrameTimecode) -> float:
    for attr in ("seconds", "get_seconds"):
        val = getattr(tc, attr, None)
        if val is not None:
            return float(val() if callable(val) else val)
    return float(tc.frame_num) / float(tc.framerate)  # pragma: no cover


def detect_cuts(
    path: str,
    duration: float,
    width: int,
    height: int,
    threshold: float = 27.0,
    min_scene_len: float = 0.8,
    on_progress: Callable[[float], None] | None = None,
) -> list[float]:
    """Return the times (seconds) where a new shot starts, excluding 0."""
    if width <= 0 or height <= 0:
        return []
    w = ANALYSIS_WIDTH
    h = max(2, int(round(height * w / width / 2)) * 2)
    fps = ANALYSIS_FPS
    detector = ContentDetector(threshold=threshold, min_scene_len=max(1, int(min_scene_len * fps)))
    cuts: list[float] = []
    total_frames = max(1, int(duration * fps))
    last = None
    for idx, frame in ffmpeg.video_frames(path, fps, w, h):
        tc = FrameTimecode(idx, fps)
        last = tc
        cuts.extend(_seconds(c) for c in detector.process_frame(tc, frame))
        if on_progress and idx % 25 == 0:
            on_progress(idx / total_frames)
    if last is not None:
        cuts.extend(_seconds(c) for c in detector.post_process(last))
    return sorted({round(c, 3) for c in cuts if c > 0})
