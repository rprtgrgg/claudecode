"""Beat tracking: onset strength from librosa (ISC), tempo and beats in NumPy. Audio is decoded by FFmpeg at librosa's rate, so
librosa never resamples or opens files itself (no soxr / libsndfile needed)."""

from __future__ import annotations

import hashlib
import json
import os

import numpy as np

from . import ffmpeg

SAMPLE_RATE = 22050
HOP = 512

# Tempo and beat tracking are done here in NumPy rather than with librosa.beat:
# librosa's versions need numba's JIT compiler, which cannot run inside the packaged
# (Nuitka-compiled) engine. Same method as librosa (Ellis 2007, "Beat tracking by
# dynamic programming"): autocorrelation tempo with a log-normal prior, then a
# dynamic-programming search for beats that sit on strong onsets at that tempo.


def estimate_tempo(onset_env: np.ndarray, frame_rate: float, start_bpm: float = 120.0,
                   std_bpm: float = 1.0, max_bpm: float = 320.0) -> float:
    """Most likely tempo in BPM, weighted towards start_bpm (std in octaves)."""
    env = np.asarray(onset_env, dtype=np.float64)
    if env.size < 4 or not np.any(env):
        return 0.0
    # Tempogram as librosa does it: autocorrelation of ~9 s Hann-windowed slices,
    # each normalised to its peak, then averaged. Short windows avoid the half-tempo
    # bias a single whole-track autocorrelation has on repeating drum patterns.
    win = 384
    padded = np.pad(env, win // 2, mode="linear_ramp", end_values=0)
    frames = np.lib.stride_tricks.sliding_window_view(padded, win)[: env.size] * np.hanning(win + 1)[:-1]
    spec = np.fft.rfft(frames, 2 * win, axis=1)
    ac = np.fft.irfft(np.abs(spec) ** 2, axis=1)[:, :win]
    peak = np.max(np.abs(ac), axis=1, keepdims=True)
    tg = np.mean(np.divide(ac, peak, out=np.zeros_like(ac), where=peak > 0), axis=0)
    lags = np.arange(1, win)
    bpms = 60.0 * frame_rate / lags
    prior = np.exp(-0.5 * ((np.log2(bpms) - np.log2(start_bpm)) / std_bpm) ** 2)
    weighted = np.where(bpms <= max_bpm, tg[1:] * prior, -np.inf)
    best = int(np.argmax(weighted))
    lag = float(lags[best])
    if 0 < best < weighted.size - 1 and np.all(np.isfinite(weighted[best - 1: best + 2])):
        a, b, c = weighted[best - 1], weighted[best], weighted[best + 1]
        denom = a - 2 * b + c
        if denom:
            lag += 0.5 * (a - c) / denom
    return 60.0 * frame_rate / lag


def track_beats(onset_env: np.ndarray, frame_rate: float, bpm: float, tightness: float = 100.0) -> np.ndarray:
    """Beat positions (frame indices) by dynamic programming; keeps beats to both ends."""
    env = np.asarray(onset_env, dtype=np.float64)
    if bpm <= 0 or env.size == 0 or not np.any(env):
        return np.zeros(0, dtype=int)
    period = 60.0 * frame_rate / bpm
    sd = env.std(ddof=1) if env.size > 1 else 0.0
    norm = env / sd if sd > 0 else env
    # Local score: onsets smoothed by a Gaussian a fraction of a beat wide.
    w = np.arange(-int(period), int(period) + 1)
    local = np.convolve(norm, np.exp(-0.5 * (w * 32.0 / period) ** 2), mode="same")

    n = local.size
    cum = np.zeros(n)
    back = np.full(n, -1, dtype=int)
    lo, hi = int(round(2 * period)), max(1, int(round(period / 2)))
    offsets = np.arange(-lo, -hi + 1)  # where the previous beat may be
    txwt = -tightness * np.log(-offsets / period) ** 2
    first = True
    for i in range(n):
        cand = i + offsets
        ok = cand >= 0
        if not ok.any():
            cum[i] = local[i]
            continue
        scores = cum[cand[ok]] + txwt[ok]
        k = int(np.argmax(scores))
        best = scores[k]
        # Before the first real onset, don't chain back (lets the track start anywhere).
        if first and local[i] < 0.01 * local.max():
            cum[i] = local[i]
            continue
        first = False
        cum[i] = local[i] + best
        back[i] = int(cand[ok][k])

    # Last beat: the latest local maximum of the cumulative score above half its median.
    maxima = np.flatnonzero((cum[1:-1] >= cum[:-2]) & (cum[1:-1] >= cum[2:])) + 1
    if maxima.size == 0:
        return np.zeros(0, dtype=int)
    thresh = 0.5 * np.median(cum[maxima])
    last = int(maxima[cum[maxima] >= thresh][-1])
    beats = [last]
    while back[beats[-1]] >= 0:
        beats.append(int(back[beats[-1]]))
    return np.array(beats[::-1], dtype=int)


def _cache_path(music_path: str, cache_dir: str) -> str:
    st = os.stat(music_path)
    key = hashlib.sha1(f"{os.path.abspath(music_path)}|{st.st_size}|{st.st_mtime_ns}|v4".encode()).hexdigest()[:16]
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
    import librosa  # imported lazily: it takes a few seconds

    y = ffmpeg.decode_audio(music_path, sample_rate=SAMPLE_RATE)
    # Mean-aggregated onsets (median locks onto half-time on drum-heavy tracks).
    onset_env = librosa.onset.onset_strength(y=y, sr=SAMPLE_RATE, hop_length=HOP)
    tempo = estimate_tempo(onset_env, SAMPLE_RATE / HOP, float(bpm_hint) if bpm_hint else 120.0)
    frames = track_beats(onset_env, SAMPLE_RATE / HOP, tempo)
    beat_times = frames * HOP / SAMPLE_RATE
    bpm = float(tempo)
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
