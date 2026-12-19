"""Smoke test for a built engine: auto-edit and render synthetic test footage, no network.

Used by the Windows installer workflow to catch a broken Nuitka build before packaging.

    python scripts/smoke_engine.py --engine path/to/engine.exe --ffmpeg path/to/ffmpeg.exe \
        --ffprobe path/to/ffprobe.exe --assets ../assets

With --speech WAV the footage carries that spoken test audio instead of a tone, and the
check also requires a non-empty transcript (downloads the small "tiny" Whisper model).

Exit 0 = auto-edit produced clips and the render wrote a playable MP4.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile


WARNINGS: list[str] = []


def run(cmd: list[str], env: dict) -> dict:
    print("+", " ".join(cmd), flush=True)
    p = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=900)
    result = None
    for line in p.stdout.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev.get("type") == "result":
            result = ev.get("data")
        elif ev.get("type") in ("log", "error"):
            if ev.get("level") == "warn":
                WARNINGS.append(ev.get("message", ""))
            print("  ", ev.get("level", ev["type"]), ev.get("message"), flush=True)
    if p.returncode != 0:
        print(p.stdout[-3000:], p.stderr[-3000:], sep="\n")
        sys.exit(f"engine exited with {p.returncode}")
    return result or {}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", required=True)
    ap.add_argument("--ffmpeg", required=True)
    ap.add_argument("--ffprobe", required=True)
    ap.add_argument("--assets", required=True)
    ap.add_argument("--speech", help="WAV of spoken test audio: also check transcription")
    a = ap.parse_args()
    # --assets may be given in Windows extended-length form ("\\\\?\\C:\\..."), as the app
    # can pass it; the bundled music and LUT paths must still resolve (WinError 123).
    assets_dir = a.assets if a.assets.startswith(("\\\\?\\", "//?/")) else os.path.abspath(a.assets)
    env = {**os.environ, "AIVE_FFMPEG": a.ffmpeg, "AIVE_FFPROBE": a.ffprobe, "AIVE_ASSETS": assets_dir}
    plain_assets = assets_dir[4:] if assets_dir.startswith(("\\\\?\\", "//?/")) else assets_dir
    with open(os.path.join(plain_assets, "manifest.json"), encoding="utf-8") as f:
        music_id = json.load(f)["music"][0]["id"]
    env.pop("ANTHROPIC_API_KEY", None)  # offline picker only
    env.pop("AIVE_WHISPER_DEVICE", None)  # exercise the shipped default (CPU)
    if not a.speech:
        env["AIVE_WHISPER_OFFLINE"] = "1"

    with tempfile.TemporaryDirectory() as tmp:
        clip = os.path.join(tmp, "test-footage.mp4")
        shots = ["red", "lime", "blue", "yellow"]
        cmd = [a.ffmpeg, "-loglevel", "error", "-y"]
        for c in shots:
            cmd += ["-f", "lavfi", "-i", f"color=c={c}:s=320x180:r=30:d=3"]
        if a.speech:
            cmd += ["-i", os.path.abspath(a.speech)]
            # Captions must work with no internet: only the model that ships with the app.
            env["AIVE_MODELS_DIR"] = os.path.join(tmp, "models")
            env["AIVE_WHISPER_OFFLINE"] = "1"
        else:
            cmd += ["-f", "lavfi", "-i", "sine=f=330:r=48000:d=12"]
        cmd += [
                "-filter_complex", "".join(f"[{i}:v]" for i in range(len(shots))) + f"concat=n={len(shots)}:v=1:a=0[v]",
                "-map", "[v]", "-map", f"{len(shots)}:a", "-c:v", "mpeg4", "-c:a", "aac", "-shortest", clip]
        subprocess.run(cmd, check=True)

        proj = os.path.join(tmp, "project.json")
        with open(proj, "w", encoding="utf-8") as f:
            json.dump({"id": "smoke", "name": "Smoke test", "clips": [],
                       "settings": {"targetDuration": 8, "width": 320, "height": 180, "useClaude": False,
                                    "whisperModel": "large-v3-turbo" if a.speech else "base", "musicId": music_id, "colorPreset": "warm"},
                       "sources": [{"id": "test-src", "path": clip, "name": "test-footage.mp4"}]}, f)
        doctor = run([a.engine, "doctor"], env) or {}
        for m in ("base", "large-v3-turbo") if a.speech else ():
            if m not in (doctor.get("speechModels") or []):
                sys.exit(f"the '{m}' speech model for captions is not inside the app (run scripts/fetch_whisper.py)")
        if not doctor.get("faceFinder"):
            sys.exit("the face finder (used to aim zooms) did not load in the built engine")
        run([a.engine, "autoedit", "--project", proj], env)
        with open(proj, encoding="utf-8") as f:
            saved = json.load(f)
        clips = saved.get("clips", [])
        print(f"auto-edit: {len(clips)} clips", flush=True)
        lines = ((saved.get("draft") or {}).get("summary") or {}).get("lines") or []
        for line in lines:
            print(f"  summary: {line}", flush=True)
        if not lines:
            sys.exit("auto-edit wrote no summary")
        if a.speech:
            if any(l.startswith("Problem") for l in lines):
                sys.exit("speech recognition reported a problem")
            if not any(l.startswith("Captions:") for l in lines):
                sys.exit("no captions were made from the speech")
        if a.speech:
            segs = (saved.get("analysis") or {}).get("test-src", {}).get("transcript") or []
            text = " ".join(s["text"] for s in segs)
            print(f"transcript: {text!r}", flush=True)
            if not text.strip():
                sys.exit("speech recognition produced no transcript")
            if "plant" not in text.lower():
                sys.exit("the transcript of the test sentence is wrong")
        if not clips:
            sys.exit("auto-edit produced no clips")
        if any("beat" in w.lower() for w in WARNINGS):
            sys.exit("beat detection failed in the built engine")
        music = saved.get("music") or {}
        print(f"music: {music.get('path')!r}", flush=True)
        if not (music.get("path") and os.path.exists(music["path"])):
            sys.exit("bundled music track was not found")
        if not music.get("beats"):
            sys.exit("no beats found in the bundled music")
        out = os.path.join(tmp, "out.mp4")
        run([a.engine, "render", "--project", proj, "--out", out], env)
        size = os.path.getsize(out) if os.path.exists(out) else 0
        print(f"render: {size} bytes", flush=True)
        if size < 1000:
            sys.exit("render wrote no video")
        if any("no bold system font" in w.lower() for w in WARNINGS):
            sys.exit("captions could not be burned in (no font)")
        if not any(l.startswith("Motion graphics") for l in lines):
            sys.exit("no motion graphics were made")
        # The film look too: serif title, letterbox bars and grain.
        saved["settings"].update({"graphics": "film", "letterbox": True, "grain": True, "titleColor": "#F2D21B",
                                  "titleSub": "Sample Street"})
        with open(proj, "w", encoding="utf-8") as f:
            json.dump(saved, f)
        film = os.path.join(tmp, "film.mp4")
        run([a.engine, "render", "--project", proj, "--out", film], env)
        size = os.path.getsize(film) if os.path.exists(film) else 0
        print(f"film render: {size} bytes", flush=True)
        if size < 1000:
            sys.exit("film-look render wrote no video")
        if any("no bold system font" in w.lower() for w in WARNINGS):
            sys.exit("the film title could not be drawn (no font)")
        # The explainer look: the clip on a floating card over a dark canvas (rotate, alphamerge,
        # overlay with time expressions), phrase captions, checklist end card.
        saved["settings"].update({"graphics": "explainer", "letterbox": False, "grain": False, "width": 180, "height": 320})
        with open(proj, "w", encoding="utf-8") as f:
            json.dump(saved, f)
        explained = os.path.join(tmp, "explainer.mp4")
        run([a.engine, "render", "--project", proj, "--out", explained], env)
        size = os.path.getsize(explained) if os.path.exists(explained) else 0
        print(f"explainer render: {size} bytes", flush=True)
        if size < 1000:
            sys.exit("explainer-look render wrote no video")
    print("Engine smoke test passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
