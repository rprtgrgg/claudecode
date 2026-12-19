"""Dead-air removal.

The default path is a port of auto-editor's audio-loudness method (auto-editor is released
under the Unlicense, so its approach and defaults can be reused freely):
  1. per video frame, take the loudest absolute sample, normalised to the file's peak;
  2. frames >= threshold (default 4%) count as "loud";
  3. drop loud bursts shorter than min_clip and silent gaps shorter than min_cut;
  4. pad every loud section by `margin` on both sides.

We port the method rather than bundling the auto-editor binary, because its release
builds statically link FFmpeg with GPL encoders (libx264/libx265). If a user installs
auto-editor themselves, `run_external_auto_editor` can use it instead.
"""

from __future__ import annotations

import json
import os
import subprocess
import tempfile

import numpy as np

Range = tuple[float, float]


def frame_levels(samples: np.ndarray, sample_rate: int, fps: float) -> np.ndarray:
    """Loudest normalised |sample| in each 1/fps window (auto-editor's 'audio' levels)."""
    if samples.size == 0:
        return np.zeros(0, dtype=np.float32)
    hop = max(1, int(round(sample_rate / fps)))
    n = int(np.ceil(samples.size / hop))
    padded = np.zeros(n * hop, dtype=np.float32)
    padded[: samples.size] = np.abs(samples)
    levels = padded.reshape(n, hop).max(axis=1)
    peak = float(levels.max())
    return levels / peak if peak > 0 else levels


def _remove_small(mask: np.ndarray, limit: int, value: bool) -> np.ndarray:
    """Flip runs of `value` shorter than `limit` frames to the opposite value."""
    if limit <= 0 or mask.size == 0:
        return mask
    out = mask.copy()
    i = 0
    n = mask.size
    while i < n:
        if out[i] == value:
            j = i
            while j < n and out[j] == value:
                j += 1
            if j - i < limit:
                out[i:j] = not value
            i = j
        else:
            i += 1
    return out


def _dilate(mask: np.ndarray, frames: int) -> np.ndarray:
    if frames <= 0 or mask.size == 0:
        return mask
    kernel = np.ones(2 * frames + 1, dtype=np.int32)
    return np.convolve(mask.astype(np.int32), kernel, mode="same") > 0


def mask_to_ranges(mask: np.ndarray, fps: float, total: float | None = None) -> list[Range]:
    ranges: list[Range] = []
    i = 0
    n = mask.size
    while i < n:
        if mask[i]:
            j = i
            while j < n and mask[j]:
                j += 1
            start, end = i / fps, j / fps
            if total is not None:
                end = min(end, total)
            if end > start:
                ranges.append((round(start, 3), round(end, 3)))
            i = j
        else:
            i += 1
    return ranges


def keep_ranges(
    levels: np.ndarray,
    fps: float,
    threshold: float = 0.04,
    margin: float = 0.2,
    min_clip: float = 0.1,
    min_cut: float = 0.2,
    total: float | None = None,
) -> list[Range]:
    """Return the (start, end) seconds worth keeping."""
    loud = levels >= threshold
    loud = _remove_small(loud, int(round(min_clip * fps)), True)
    loud = _remove_small(loud, int(round(min_cut * fps)), False)
    loud = _dilate(loud, int(round(margin * fps)))
    return mask_to_ranges(loud, fps, total)


def run_external_auto_editor(binary: str, media: str, threshold: float, margin: float) -> list[Range]:
    """Ask a user-installed auto-editor for its cut list (its 'v1' JSON timeline export)."""
    with tempfile.TemporaryDirectory() as tmp:
        out = os.path.join(tmp, "timeline.json")
        args = [
            binary, media, "--edit", f"audio:threshold={threshold}",
            "--margin", f"{margin}s", "--export", "v1", "-o", out, "--no-open",
        ]
        res = subprocess.run(args, capture_output=True, text=True)
        if res.returncode != 0 or not os.path.exists(out):
            raise RuntimeError(f"auto-editor failed: {(res.stderr or res.stdout).strip()[:400]}")
        with open(out, encoding="utf-8") as f:
            data = json.load(f)
    num, _, den = str(data.get("timebase", "30/1")).partition("/")
    tb = float(num) / float(den or 1)
    ranges: list[Range] = []
    for start, end, speed in data.get("chunks", []):
        if speed and float(speed) < 99999:  # 99999 means "cut"
            s, e = start / tb, end / tb
            if ranges and abs(ranges[-1][1] - s) < 1e-6:
                ranges[-1] = (ranges[-1][0], round(e, 3))
            else:
                ranges.append((round(s, 3), round(e, 3)))
    return ranges


def union(a: list[Range], b: list[Range]) -> list[Range]:
    """Ranges covered by either list, merged."""
    out: list[list[float]] = []
    for s, e in sorted([*a, *b]):
        if out and s <= out[-1][1]:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return [(round(s, 3), round(e, 3)) for s, e in out]


def close_gaps(ranges: list[Range], min_gap: float) -> list[Range]:
    """Join ranges whose gap is shorter than min_gap: a cut that saves a few frames only
    shows as a jump."""
    out: list[list[float]] = []
    for s, e in sorted(ranges):
        if out and s - out[-1][1] < min_gap:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return [(round(s, 3), round(e, 3)) for s, e in out]
