"""Sound effects under the voice: whooshes on cuts and zoom-ins, pops on pop-up words and
labels, a soft hit under the title and a riser into the end card.

Every sound is made here from noise and sine waves (no sound files, nothing to license), and
the whole effects track is written as one WAV that render.py mixes under the voice.
"""

from __future__ import annotations

import math
import os
import wave

import numpy as np

SR = 48000
LEVELS = {"subtle": 0.85, "punchy": 1.4}  # whoosh peaks about -19 dBFS (subtle), voice about -3
BY_STYLE = {"headshot": "subtle", "vlog": "subtle", "upbeat": "punchy", "explainer": "subtle"}
MIN_GAP = 0.45  # seconds between two effects; the more important one wins
PRIORITY = {"hit": 4, "riser": 3, "whoosh": 2, "pop": 1}
LEAD = {"whoosh": 0.26, "riser": 1.25, "pop": 0.0, "hit": 0.0}  # sound starts this long before its moment


def level_for(settings: dict) -> str | None:
    """"subtle", "punchy" or None (off). "auto" follows the style."""
    value = settings.get("sfx", "auto")
    if value == "auto":
        return BY_STYLE.get(settings.get("stylePreset") or "")
    return value if value in LEVELS else None


def plan(project: dict, total: float, title: str = "") -> list[tuple[float, str]]:
    """(moment in the timeline, kind) for every effect, at least MIN_GAP apart."""
    from . import graphics, zoom
    settings = project.get("settings") or {}
    level = level_for(settings)
    if not level or total <= 0:
        return []
    template = graphics.template_for(settings)
    want: list[tuple[float, str]] = []
    if title and template and total >= 6:
        want.append((graphics.TITLE_START, "hit"))
    clips = project.get("clips") or []
    t = 0.0
    for k, clip in enumerate(clips):
        if k:
            prev = clips[k - 1]
            punch = (clip.get("zoom") or {}).get("type") == "punch"
            new_shot = (not zoom._carries_on(prev, clip)
                        and (clip.get("group") is None or clip.get("group") != prev.get("group")))
            if punch or (level == "punchy" and new_shot) or (new_shot and prev["sourceId"] != clip["sourceId"]):
                want.append((t, "whoosh"))
        t += clip["out"] - clip["in"]
    if template and template not in ("film",):
        for item in graphics.resolve(project):
            if item.get("type") in ("pop", "lower", "step", "name"):
                want.append((item["start"], "pop"))
    if template == "explainer":
        from . import explainer
        end = graphics.end_length(project, template, title, total)
        for s in explainer.slide_times(project, total, total - end, bool(title) and total >= 6):
            want.append((s, "whoosh"))
    if template and settings.get("endCard", True) and total >= 8:
        want.append((max(1.3, total - graphics.end_length(project, template, title, total)), "riser"))

    picked: list[tuple[float, str]] = []
    for at, kind in sorted(want, key=lambda e: (-PRIORITY[e[1]], e[0])):
        if 0 <= at <= total and all(abs(at - p) >= MIN_GAP for p, _ in picked):
            picked.append((round(at, 3), kind))
    return sorted(picked)


def counts(events: list[tuple[float, str]]) -> dict:
    out: dict[str, int] = {}
    for _, kind in events:
        out[kind] = out.get(kind, 0) + 1
    return out


# --------------------------------------------------------------------------- synthesis

def _noise(n: int, seed: int) -> np.ndarray:
    return np.random.default_rng(seed).standard_normal(n).astype(np.float32)


def _lowpass(x: np.ndarray, cutoff: np.ndarray) -> np.ndarray:
    """One-pole low-pass whose cutoff (Hz) changes sample by sample."""
    a = 1.0 - np.exp(-2 * math.pi * np.clip(cutoff, 20, SR / 2.2) / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(x.size):
        acc += a[i] * (x[i] - acc)
        y[i] = acc
    return y


def _norm(x: np.ndarray, peak: float) -> np.ndarray:
    m = float(np.abs(x).max()) or 1.0
    return x * (peak / m)


def whoosh(seed: int = 1) -> np.ndarray:
    n = int(0.42 * SR)
    t = np.linspace(0, 1, n, dtype=np.float32)
    shape = np.where(t < 0.62, (t / 0.62) ** 2, ((1 - t) / 0.38) ** 1.5)  # swells into the cut
    cutoff = 400 + 5200 * shape
    air = _lowpass(_lowpass(_noise(n, seed), cutoff), cutoff)  # two passes: soft air, not hiss
    body = air - 0.6 * _lowpass(air, cutoff * 0.25)
    mono = _norm(body * shape, 1.0)
    pan = 0.5 + 0.45 * np.sin(np.pi * (t - 0.5))  # moves left to right
    return np.stack([mono * np.sqrt(1 - pan), mono * np.sqrt(pan)], axis=1) * 0.11


def pop() -> np.ndarray:
    n = int(0.11 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    freq = 520 + 700 * np.exp(-t * 45)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    tone = np.sin(phase) + 0.25 * np.sin(2 * phase)
    env = (1 - np.exp(-t * 2500)) * np.exp(-t * 38)
    mono = _norm(tone * env, 1.0) * 0.12
    return np.stack([mono, mono], axis=1)


def riser(seed: int = 3) -> np.ndarray:
    n = int(1.3 * SR)
    t = np.linspace(0, 1, n, dtype=np.float32)
    swell = t ** 2.2 * np.minimum(1, (1 - t) / 0.04)  # grows, stops just before the moment
    air = _lowpass(_noise(n, seed), 300 + 5500 * t ** 2)
    freq = 180 + 520 * t ** 2
    tone = np.sin(2 * np.pi * np.cumsum(freq) / SR) * 0.35
    mono = _norm((air + tone) * swell, 1.0) * 0.08
    wide = _norm(_lowpass(_noise(n, seed + 1), 300 + 5500 * t ** 2) * swell, 1.0) * 0.03
    return np.stack([mono + wide, mono - wide], axis=1)


def hit(seed: int = 5) -> np.ndarray:
    n = int(0.6 * SR)
    t = np.arange(n, dtype=np.float32) / SR
    thump = np.sin(2 * np.pi * np.cumsum(55 + 90 * np.exp(-t * 30)) / SR) * np.exp(-t * 7)
    air = _lowpass(_noise(n, seed), 2500 * np.exp(-t * 6) + 200) * np.exp(-t * 9)
    mono = _norm(thump + 0.5 * _norm(air, 1.0), 1.0) * 0.14
    return np.stack([mono, mono], axis=1)


SOUNDS = {"whoosh": whoosh, "pop": pop, "riser": riser, "hit": hit}


def track(events: list[tuple[float, str]], total: float, level: str) -> np.ndarray:
    """The whole effects track, stereo float32 at 48 kHz."""
    out = np.zeros((int(math.ceil(total * SR)) + 1, 2), np.float32)
    cache: dict[str, np.ndarray] = {}
    gain = LEVELS.get(level, 0.6)
    for at, kind in events:
        snd = cache.setdefault(kind, SOUNDS[kind]())
        start = int(round((at - LEAD[kind]) * SR))
        a, b = max(0, start), min(out.shape[0], start + snd.shape[0])
        if b > a:
            out[a:b] += snd[a - start:b - start] * gain
    return np.clip(out, -1, 1)


def write(project: dict, total: float, title: str, path: str) -> list[tuple[float, str]]:
    """Write the effects WAV to `path`; returns the effects (empty: nothing written)."""
    events = plan(project, total, title)
    if not events:
        return []
    data = (track(events, total, level_for(project.get("settings") or {}) or "subtle") * 32767).astype("<i2")
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    return events
