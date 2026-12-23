"""Everything that touches FFmpeg.

FFmpeg is never linked into this engine. It runs as a separate executable (an LGPL build
in release bundles), found through AIVE_FFMPEG / AIVE_FFPROBE or on PATH. That keeps the
LGPL obligations simple: the user can swap the binary, and our code stays closed.
"""

from __future__ import annotations

import functools
import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass, asdict
from typing import Callable

import numpy as np

from . import paths

# On Windows, don't flash a console window for every child process.
_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0


class FFmpegError(RuntimeError):
    pass


def ffmpeg_bin() -> str:
    path = paths.plain(os.environ.get("AIVE_FFMPEG")) or shutil.which("ffmpeg")
    if not path:
        raise FFmpegError("FFmpeg was not found. Set AIVE_FFMPEG or install ffmpeg.")
    return path


def ffprobe_bin() -> str:
    path = paths.plain(os.environ.get("AIVE_FFPROBE")) or shutil.which("ffprobe")
    if not path:
        raise FFmpegError("ffprobe was not found. Set AIVE_FFPROBE or install ffmpeg.")
    return path


def _run(args: list[str], **kw) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, creationflags=_NO_WINDOW, **kw)


# --------------------------------------------------------------------------- build info


@dataclass
class BuildInfo:
    path: str
    version: str
    major: int
    configuration: str
    gpl: bool  # built with --enable-gpl: fine for development, must not ship
    nonfree: bool  # built with --enable-nonfree: not redistributable at all

    @property
    def shippable(self) -> bool:
        return not (self.gpl or self.nonfree)

    def to_dict(self) -> dict:
        d = asdict(self)
        d["shippable"] = self.shippable
        return d


@functools.lru_cache(maxsize=1)
def build_info() -> BuildInfo:
    path = ffmpeg_bin()
    out = _run([path, "-hide_banner", "-version"], text=True).stdout
    first = out.splitlines()[0] if out else ""
    m = re.search(r"ffmpeg version n?(\d+)", first)
    major = int(m.group(1)) if m else 0
    conf_line = next((ln for ln in out.splitlines() if ln.startswith("configuration:")), "")
    return BuildInfo(
        path=path,
        version=first.replace("ffmpeg version ", "").split(" Copyright")[0].strip(),
        major=major,
        configuration=conf_line,
        gpl="--enable-gpl" in conf_line,
        nonfree="--enable-nonfree" in conf_line,
    )


# --------------------------------------------------------------------------- encoders

# H.264 encoders that are available in LGPL FFmpeg builds, best first per platform.
# libx264 is GPL: it is only ever used when the FFmpeg binary is itself a GPL build,
# i.e. on a developer machine; release bundles ship an LGPL build without it.
_LGPL_H264 = {
    "darwin": ["h264_videotoolbox", "libopenh264"],
    "win32": ["h264_nvenc", "h264_qsv", "h264_amf", "h264_mf", "libopenh264"],
    "linux": ["h264_nvenc", "h264_qsv", "h264_vaapi", "libopenh264"],
}


def _listed_encoders() -> set[str]:
    out = _run([ffmpeg_bin(), "-hide_banner", "-encoders"], text=True).stdout
    names = set()
    for line in out.splitlines():
        parts = line.split()
        if len(parts) >= 2 and len(parts[0]) == 6 and parts[0][0] in "VAS":
            names.add(parts[1])
    return names


def _encoder_works(name: str) -> bool:
    """Listed is not enough (e.g. NVENC with no NVIDIA GPU): try a tiny real encode."""
    args = [
        ffmpeg_bin(), "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "color=c=gray:s=256x144:r=30:d=0.2",
        "-pix_fmt", "yuv420p", "-c:v", name, "-f", "null", "-",
    ]
    try:
        return _run(args, timeout=30).returncode == 0
    except subprocess.TimeoutExpired:
        return False


@functools.lru_cache(maxsize=1)
def pick_video_encoder() -> str:
    forced = os.environ.get("AIVE_VIDEO_ENCODER")
    if forced:
        return forced
    listed = _listed_encoders()
    plat = "darwin" if sys.platform == "darwin" else "win32" if sys.platform == "win32" else "linux"
    candidates = list(_LGPL_H264[plat])
    if build_info().gpl:
        candidates.insert(0, "libx264")  # dev machine with a GPL FFmpeg
    for name in candidates:
        if name in listed and name != "h264_vaapi" and _encoder_works(name):
            return name
    return "mpeg4"  # native, LGPL, always present; larger files


def video_encoder_args(encoder: str, height: int, quality: str = "high", upscaled: bool = False) -> list[str]:
    """`upscaled`: the footage is smaller than the output (a WhatsApp clip in 1080p), so extra
    bits add no detail: cap the bitrate to keep the file a sensible size."""
    mbps = 12 if height >= 1080 else 8 if height >= 720 else 4
    if upscaled:
        mbps = max(3, mbps // 2)
    if quality == "preview":
        mbps = max(2, mbps // 3)
    if encoder == "libx264":
        crf = ("21" if upscaled else "20") if quality == "high" else "28"
        preset = "medium" if quality == "high" else "veryfast"
        return ["-c:v", "libx264", "-preset", preset, "-crf", crf,
                "-maxrate", f"{mbps * 1.25:g}M", "-bufsize", f"{mbps * 2.5:g}M"]
    if encoder == "mpeg4":
        return ["-c:v", "mpeg4", "-q:v", "3" if quality == "high" else "6"]
    args = ["-c:v", encoder, "-b:v", f"{mbps}M", "-maxrate", f"{mbps * 2}M", "-bufsize", f"{mbps * 2}M"]
    if encoder == "h264_videotoolbox":
        args += ["-allow_sw", "1"]
    return args


def filter_script_args(script_path: str) -> list[str]:
    # -filter_complex_script was deprecated in FFmpeg 7 in favour of "-/filter_complex".
    if build_info().major >= 7:
        return ["-/filter_complex", script_path]
    return ["-filter_complex_script", script_path]


# --------------------------------------------------------------------------- probe


def probe(path: str) -> dict:
    args = [
        ffprobe_bin(), "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", path,
    ]
    res = _run(args, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0:
        raise FFmpegError(f"Could not read {os.path.basename(path)}: {res.stderr.strip()[:300]}")
    data = json.loads(res.stdout or "{}")
    streams = data.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video" and not s.get("disposition", {}).get("attached_pic")), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    duration = float(data.get("format", {}).get("duration") or (v or a or {}).get("duration") or 0)
    width = height = 0
    fps = 30.0
    rotation = 0
    if v:
        width, height = int(v.get("width") or 0), int(v.get("height") or 0)
        fps = _parse_rate(v.get("avg_frame_rate")) or _parse_rate(v.get("r_frame_rate")) or 30.0
        rotation = _rotation(v)
        if rotation in (90, 270):
            width, height = height, width
    return {
        "duration": duration,
        "width": width,
        "height": height,
        "fps": round(fps, 3),
        "hasVideo": v is not None,
        "hasAudio": a is not None,
        "videoCodec": (v or {}).get("codec_name"),
        "audioCodec": (a or {}).get("codec_name"),
        "rotation": rotation,
    }


def _parse_rate(rate: str | None) -> float:
    if not rate or rate in ("0/0", "0"):
        return 0.0
    if "/" in rate:
        n, d = rate.split("/", 1)
        return float(n) / float(d) if float(d) else 0.0
    return float(rate)


def _rotation(stream: dict) -> int:
    rot = stream.get("tags", {}).get("rotate")
    for sd in stream.get("side_data_list", []) or []:
        if "rotation" in sd:
            rot = sd["rotation"]
    try:
        return int(float(rot)) % 360 if rot is not None else 0
    except ValueError:
        return 0


# --------------------------------------------------------------------------- decoding


def decode_audio(path: str, sample_rate: int = 16000, start: float = 0.0, duration: float | None = None) -> np.ndarray:
    """Decode any media file to mono float32 PCM with FFmpeg (no Python codec libraries)."""
    args = [ffmpeg_bin(), "-hide_banner", "-loglevel", "error", "-nostdin"]
    if start:
        args += ["-ss", f"{start:.3f}"]
    args += ["-i", path]
    if duration:
        args += ["-t", f"{duration:.3f}"]
    args += ["-vn", "-ac", "1", "-ar", str(sample_rate), "-f", "f32le", "-"]
    res = _run(args)
    if res.returncode != 0:
        raise FFmpegError(f"Could not decode audio from {os.path.basename(path)}: {res.stderr.decode(errors='replace')[:300]}")
    return np.frombuffer(res.stdout, dtype=np.float32).copy()


def video_frames(path: str, fps: float, width: int, height: int):
    """Yield (index, BGR uint8 frame) decoded by FFmpeg at a reduced size and rate."""
    args = [
        ffmpeg_bin(), "-hide_banner", "-loglevel", "error", "-nostdin", "-i", path,
        "-an", "-vf", f"fps={fps},scale={width}:{height}:flags=area",
        "-pix_fmt", "bgr24", "-f", "rawvideo", "-",
    ]
    proc = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=_NO_WINDOW)
    frame_bytes = width * height * 3
    idx = 0
    try:
        assert proc.stdout is not None
        while True:
            buf = proc.stdout.read(frame_bytes)
            if len(buf) < frame_bytes:
                break
            yield idx, np.frombuffer(buf, dtype=np.uint8).reshape(height, width, 3)
            idx += 1
    finally:
        proc.kill()
        proc.wait()


# --------------------------------------------------------------------------- running


def run_with_progress(args: list[str], total_seconds: float, on_progress: Callable[[float], None] | None = None) -> None:
    """Run an FFmpeg command, reporting 0..1 progress from its -progress output."""
    full = [ffmpeg_bin(), "-hide_banner", "-nostdin", "-y", "-progress", "pipe:1", "-nostats", "-loglevel", "error"] + args
    proc = subprocess.Popen(
        full, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        encoding="utf-8", errors="replace", creationflags=_NO_WINDOW,
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        key, _, value = line.strip().partition("=")
        if key in ("out_time_us", "out_time_ms") and value.isdigit() and total_seconds > 0 and on_progress:
            on_progress(min(1.0, int(value) / 1_000_000 / total_seconds))
    stderr = proc.stderr.read() if proc.stderr else ""
    if proc.wait() != 0:
        raise FFmpegError(f"FFmpeg failed: {stderr.strip()[-800:]}")


def escape_filter_path(path: str) -> str:
    """Escape a file path for use as a filter option value inside a filtergraph.

    FFmpeg unescapes twice: once when splitting the graph into filters, then again when
    splitting a filter's options at ':'. So escape for the option level first (backslash
    before \\ ' :), then quote that for the graph level ('...', with ' written as '\\'').
    """
    p = path.replace("\\", "/")  # FFmpeg accepts forward slashes on Windows too
    option_level = re.sub(r"([\\':])", r"\\\1", p)
    return "'" + option_level.replace("'", "'\\''") + "'"
