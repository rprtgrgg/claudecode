"""Generate the app's own colour presets (.cube LUTs) and placeholder music.

Everything this script writes is original work of this project, so it can ship inside the
paid app with no third-party licence. Replace the placeholder music with tracks from a
royalty-free library that licenses in-app redistribution (with a written agreement) before
launch.

Run from the repo:  video-editor/sidecar/.venv/bin/python video-editor/scripts/make_assets.py
Needs numpy and an ffmpeg on PATH (only to encode the music to AAC).
"""

from __future__ import annotations

import json
import os
import subprocess
import tempfile
import wave

import numpy as np

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets"))
LUT_SIZE = 33

# ----------------------------------------------------------------------------- colour


def luma(rgb: np.ndarray) -> np.ndarray:
    return rgb @ np.array([0.2126, 0.7152, 0.0722])


def saturate(rgb: np.ndarray, amount: float) -> np.ndarray:
    y = luma(rgb)[..., None]
    return y + (rgb - y) * amount


def s_curve(x: np.ndarray, strength: float) -> np.ndarray:
    """Smooth contrast curve that keeps 0 and 1 fixed; strength 0 = identity."""
    s = x * x * (3 - 2 * x)  # smoothstep
    return x + (s - x) * strength


def lift_gain(rgb: np.ndarray, lift, gain) -> np.ndarray:
    lift, gain = np.asarray(lift), np.asarray(gain)
    return lift + rgb * (gain - lift)


def split_tone(rgb: np.ndarray, shadows, highlights, amount: float) -> np.ndarray:
    y = luma(rgb)[..., None]
    tint = (1 - y) * np.asarray(shadows) + y * np.asarray(highlights)
    return rgb + (tint - 0.5) * amount


PRESETS = {
    "natural": {
        "name": "Natural",
        "description": "Gentle contrast and a touch of colour",
        "fn": lambda c: saturate(s_curve(c, 0.25), 1.08),
    },
    "warm": {
        "name": "Warm",
        "description": "Golden-hour warmth",
        "fn": lambda c: saturate(s_curve(c * np.array([1.06, 1.0, 0.9]) + np.array([0.01, 0.0, -0.01]), 0.2), 1.1),
    },
    "cool": {
        "name": "Cool",
        "description": "Crisp blue tint",
        "fn": lambda c: saturate(s_curve(c * np.array([0.92, 1.0, 1.07]), 0.25), 1.02),
    },
    "teal-orange": {
        "name": "Teal & Orange",
        "description": "Cinematic teal shadows, warm skin tones",
        "fn": lambda c: saturate(s_curve(split_tone(c, [0.35, 0.55, 0.6], [0.68, 0.5, 0.34], 0.7), 0.35), 1.12),
    },
    "punchy": {
        "name": "Punchy",
        "description": "Bold colour and contrast for social video",
        "fn": lambda c: saturate(s_curve(c, 0.55), 1.35),
    },
    "film-fade": {
        "name": "Film Fade",
        "description": "Lifted blacks, soft highlights, muted colour",
        "fn": lambda c: saturate(lift_gain(s_curve(c, 0.2), [0.07, 0.06, 0.05], [0.95, 0.94, 0.9]), 0.82),
    },
    "night-film": {
        "name": "Night Film",
        "description": "Moody short-film look: teal-green shadows, warm practical lights, soft contrast",
        "fn": lambda c: saturate(lift_gain(s_curve(split_tone(c, [0.30, 0.52, 0.50], [0.70, 0.55, 0.38], 0.55), 0.15),
                                           [0.035, 0.045, 0.045], [0.96, 0.95, 0.9]), 0.8),
    },
    "travel-film": {
        "name": "Travel Film",
        "description": "Warm film tones, deep blues, soft blacks",
        "fn": lambda c: saturate(lift_gain(s_curve(split_tone(c, [0.33, 0.45, 0.62], [0.72, 0.56, 0.36], 0.45), 0.25),
                                           [0.03, 0.03, 0.035], [0.98, 0.96, 0.92]), 0.95),
    },
    "mono": {
        "name": "Mono",
        "description": "Contrasty black and white",
        "fn": lambda c: np.repeat(s_curve(luma(c), 0.45)[..., None], 3, axis=-1),
    },
}


def write_cube(path: str, title: str, fn) -> None:
    n = LUT_SIZE
    grid = np.linspace(0.0, 1.0, n)
    # .cube order: red changes fastest, then green, then blue.
    b, g, r = np.meshgrid(grid, grid, grid, indexing="ij")
    rgb = np.stack([r, g, b], axis=-1).reshape(-1, 3)
    out = np.clip(fn(rgb), 0.0, 1.0)
    with open(path, "w", encoding="ascii", newline="\n") as f:
        f.write(f'TITLE "{title}"\n# Original preset made for this app. (c) the app owner.\n')
        f.write(f"LUT_3D_SIZE {n}\nDOMAIN_MIN 0.0 0.0 0.0\nDOMAIN_MAX 1.0 1.0 1.0\n")
        for row in out:
            f.write(f"{row[0]:.4f} {row[1]:.4f} {row[2]:.4f}\n")


# ----------------------------------------------------------------------------- music

SR = 44100


def env(n: int, attack: float, decay: float) -> np.ndarray:
    t = np.arange(n) / SR
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    return a * np.exp(-t / decay)


def kick(n: int) -> np.ndarray:
    t = np.arange(n) / SR
    freq = 50 + 90 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(freq) / SR) * env(n, 0.002, 0.18)


def hat(n: int, rng) -> np.ndarray:
    noise = rng.standard_normal(n)
    noise = np.diff(noise, prepend=0)  # crude high-pass
    return noise * env(n, 0.001, 0.03) * 0.25


def snare(n: int, rng) -> np.ndarray:
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * 190 * t) * env(n, 0.001, 0.06)
    return (body * 0.5 + rng.standard_normal(n) * env(n, 0.001, 0.12) * 0.4)


def tone(freq: float, n: int, decay: float, harmonics=(1.0, 0.5, 0.25)) -> np.ndarray:
    t = np.arange(n) / SR
    wave_ = sum(a * np.sin(2 * np.pi * freq * (i + 1) * t) for i, a in enumerate(harmonics))
    return wave_ * env(n, 0.01, decay)


def midi(note: int) -> float:
    return 440.0 * 2 ** ((note - 69) / 12)


def make_track(
    bpm: float, bars: int, chords: list[list[int]], bass: list[int], swing_hats: bool, seed: int,
    kick_beats=(0, 1, 2, 3), snare_on: bool = True, hat_gain: float = 0.5, pad_gain: float = 0.09,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    beat = 60.0 / bpm
    n_total = int(round(bars * 4 * beat * SR))
    mix = np.zeros(n_total + SR, dtype=np.float64)

    def add(sig, t, gain):
        i = int(round(t * SR))
        mix[i: i + sig.size] += sig[: max(0, mix.size - i)] * gain

    for bar in range(bars):
        chord = chords[bar % len(chords)]
        root = bass[bar % len(bass)]
        t0 = bar * 4 * beat
        for b in range(4):
            tb = t0 + b * beat
            if b in kick_beats:
                add(kick(int(0.35 * SR)), tb, 0.9 if b in (0, 2) else 0.55)
            if snare_on and b in (1, 3):
                add(snare(int(0.25 * SR), rng), tb, 0.45)
            if hat_gain > 0:
                for half in (0, 1):
                    off = half * beat / 2 + (beat * 0.08 if swing_hats and half else 0)
                    add(hat(int(0.08 * SR), rng), tb + off, hat_gain)
            add(tone(midi(root), int(beat * 0.9 * SR), beat * 0.6, (1.0, 0.3)), tb, 0.35)
        pad_len = int(4 * beat * SR)
        pad = sum(tone(midi(n), pad_len, 4 * beat, (1.0, 0.2, 0.1)) for n in chord)
        add(pad, t0, pad_gain)

    # Fold the tail that rang past the loop point back to the start: a seamless loop.
    tail = mix[n_total:]
    mix = mix[:n_total]
    mix[: tail.size] += tail
    peak = np.max(np.abs(mix)) or 1.0
    return (mix / peak * 0.85).astype(np.float32)


TRACKS = [
    {
        "id": "placeholder-upbeat",
        "name": "Placeholder: Upbeat (120 BPM)",
        "bpm": 120, "bars": 16,
        "chords": [[60, 64, 67], [57, 60, 64], [65, 69, 72], [67, 71, 74]],
        "bass": [36, 33, 41, 43], "swing": False, "seed": 1,
        "moods": ["upbeat", "energetic"],
    },
    {
        "id": "placeholder-chill",
        "name": "Placeholder: Chill (90 BPM)",
        "bpm": 90, "bars": 12,
        "chords": [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]],
        "bass": [33, 29, 31, 28], "swing": True, "seed": 2,
        "moods": ["chill", "calm", "story"],
    },
    {
        "id": "placeholder-cinematic",
        "name": "Placeholder: Cinematic (72 BPM)",
        "bpm": 72, "bars": 8,
        "chords": [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 61]],
        "bass": [26, 22, 24, 21], "swing": False, "seed": 3,
        "drums": {"kick_beats": (0,), "snare_on": False, "hat_gain": 0.0, "pad_gain": 0.22},
        "moods": ["cinematic", "dramatic"],
    },
    {
        "id": "placeholder-bright",
        "name": "Placeholder: Bright (104 BPM)",
        "bpm": 104, "bars": 16,
        "chords": [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64]],
        "bass": [38, 35, 31, 33], "swing": True, "seed": 4,
        "drums": {"hat_gain": 0.6, "pad_gain": 0.12},
        "moods": ["travel", "bright", "happy"],
    },
]


def write_music(track: dict, out_path: str) -> float:
    audio = make_track(track["bpm"], track["bars"], track["chords"], track["bass"], track["swing"], track["seed"], **track.get("drums", {}))
    stereo = np.repeat(audio[:, None], 2, axis=1)
    pcm = (stereo * 32767).astype("<i2")
    with tempfile.TemporaryDirectory() as tmp:
        wav_path = os.path.join(tmp, "track.wav")
        with wave.open(wav_path, "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(pcm.tobytes())
        subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav_path,
             "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out_path],
            check=True,
        )
    return audio.size / SR


def main() -> None:
    os.makedirs(os.path.join(ROOT, "luts"), exist_ok=True)
    os.makedirs(os.path.join(ROOT, "music"), exist_ok=True)
    manifest = {"luts": [], "music": []}
    for pid, p in PRESETS.items():
        rel = f"luts/{pid}.cube"
        write_cube(os.path.join(ROOT, rel), p["name"], p["fn"])
        manifest["luts"].append({"id": pid, "name": p["name"], "description": p["description"], "file": rel, "license": "Original work of this project"})
    for t in TRACKS:
        rel = f"music/{t['id']}.m4a"
        dur = write_music(t, os.path.join(ROOT, rel))
        manifest["music"].append({
            "id": t["id"], "name": t["name"], "file": rel, "bpm": t["bpm"], "duration": round(dur, 3),
            "loop": True, "moods": t["moods"],
            "license": "Placeholder generated by this project. Replace before launch.",
        })
    with open(os.path.join(ROOT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    print(f"Wrote {len(PRESETS)} LUTs and {len(TRACKS)} tracks to {ROOT}")


if __name__ == "__main__":
    main()
