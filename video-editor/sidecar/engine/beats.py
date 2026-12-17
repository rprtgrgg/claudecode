"""Beat tracking with librosa (ISC). Audio is decoded by FFmpeg at librosa's rate, so
librosa never resamples or opens files itself (no soxr / libsndfile needed)."""

from __future__ import annotations

import hashlib
import json
import os

import numpy as np

from . import ffmpeg

SAMPLE_RATE = 22050


def _cache_path(music_path: str, cache_dir: str) -> str:
    st = os.stat(music_path)
    key = hashlib.sha1(f"{os.path.abspath(music_path)}|{st.st_size}|{st.st_mtime_ns}|v3".encode()).hexdigest()[:16]
    return os.path.join(cache_dir, f"beats-{key}.json")


def analyze(music_path: str, cache_dir: str | None = None, bpm_hint: float | None = None) -> dict:
    """Return {"bpm": float, "beats": [seconds], "duration": float}.

    `bpm_hint` (e.g. from the music manifest) steers librosa away from half/double tempo."""
    if cache_dir:
        os.makedirs(cache_dir, exist_ok=True)
        cp = _cache_path(music_path, cache_dir)
        if os.path.exists(cp):
            with open(cp, encoding="utf-8") as f:
                return json.load(f)
    import librosa  # imported lazily: it takes a few seconds (numba JIT)

    y = ffmpeg.decode_audio(music_path, sample_rate=SAMPLE_RATE)
    kwargs = {"start_bpm": float(bpm_hint)} if bpm_hint else {}
    # Mean-aggregated onsets (beat_track's own default is median, which locks onto
    # half-time on drum-heavy tracks); trim=False keeps the first beats of a loop.
    onset_env = librosa.onset.onset_strength(y=y, sr=SAMPLE_RATE)
    tempo, beat_times = librosa.beat.beat_track(
        onset_envelope=onset_env, sr=SAMPLE_RATE, units="time", trim=False, **kwargs
    )
    bpm = float(np.atleast_1d(tempo)[0]) if np.size(tempo) else 0.0
    data = {
        "bpm": round(bpm, 2),
        "beats": [round(float(t), 3) for t in beat_times],
        "duration": round(y.size / SAMPLE_RATE, 3),
    }
    if cache_dir:
        with open(cp, "w", encoding="utf-8") as f:
            json.dump(data, f)
    return data


def tile(beat_times: list[float], loop_duration: float, until: float) -> list[float]:
    """Beat times for a seamlessly looping track, repeated until `until` seconds."""
    if not beat_times or loop_duration <= 0:
        return list(beat_times)
    out, k = [], 0
    while True:
        shifted = [round(b + k * loop_duration, 3) for b in beat_times]
        out.extend(shifted)
        if shifted[-1] >= until:
            return out
        k += 1


def nearest_beat(beats: list[float], t: float) -> float | None:
    if not beats:
        return None
    arr = np.asarray(beats)
    return float(arr[np.abs(arr - t).argmin()])
