import os
import shutil
import subprocess
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import engine  # noqa: E402,F401  (installs the dependency shims on sys.path)

HAS_FFMPEG = shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None
needs_ffmpeg = pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg not installed")


def make_clip(path: str, duration: float, colors: list[str], loud: list[tuple[float, float]], size="320x180", rate=30):
    """A test clip: one solid-colour shot per entry in `colors`, a tone only inside `loud`."""
    seg = duration / len(colors)
    inputs, labels = [], []
    for i, c in enumerate(colors):
        inputs += ["-f", "lavfi", "-i", f"color=c={c}:s={size}:r={rate}:d={seg}"]
        labels.append(f"[{i}:v]")
    expr = "+".join(f"between(t,{a},{b})" for a, b in loud) or "0"
    inputs += ["-f", "lavfi", "-i", f"sine=f=330:r=48000:d={duration},volume='if({expr},1,0)':eval=frame"]
    graph = f"{''.join(labels)}concat=n={len(colors)}:v=1:a=0[v]"
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", *inputs, "-filter_complex", graph, "-map", "[v]",
         "-map", f"{len(colors)}:a", "-c:v", "mpeg4", "-q:v", "5", "-c:a", "aac", "-shortest", path],
        check=True,
    )
    return path
