"""The auto-edit pipeline: analyse every source, pick the best parts, build the timeline.

Analysis results are cached per source (keyed on file identity and the settings that
affect them), so changing the target length or style brief and re-running is fast.
"""

from __future__ import annotations

import hashlib
import json
import os
import time

import numpy as np

from . import assets, beats, candidates, events, ffmpeg, picker, project as project_mod, scenes, silence, timeline, transcribe

LEVELS_FPS = 30.0


class Stages:
    """Maps each stage's own 0..1 progress onto one overall bar."""

    WEIGHTS = [("probe", 0.03), ("audio", 0.07), ("scenes", 0.25), ("speech", 0.45), ("pick", 0.15), ("music", 0.05)]

    def __init__(self, n_sources: int):
        self.n = max(1, n_sources)
        self.base = {}
        acc = 0.0
        for name, w in self.WEIGHTS:
            self.base[name] = (acc, w)
            acc += w

    def report(self, stage: str, frac: float, message: str, source_index: int = 0, per_source: bool = True) -> None:
        start, w = self.base[stage]
        if per_source:
            frac = (source_index + max(0.0, min(1.0, frac))) / self.n
        events.progress(stage, start + w * frac, message)


def _analysis_key(path: str, settings: dict) -> str:
    st = os.stat(path)
    relevant = {k: settings.get(k) for k in ("silenceThreshold", "silenceMargin", "whisperModel", "language", "sceneThreshold")}
    raw = f"{os.path.abspath(path)}|{st.st_size}|{st.st_mtime_ns}|{json.dumps(relevant, sort_keys=True)}"
    return hashlib.sha1(raw.encode()).hexdigest()[:16]


def analyse_source(src: dict, idx: int, settings: dict, cache: str, prev: dict | None, stages: Stages) -> tuple[dict, np.ndarray]:
    name = src["name"]
    key = _analysis_key(src["path"], settings)
    levels_path = os.path.join(cache, f"levels-{key}.npy")
    if prev and prev.get("key") == key and os.path.exists(levels_path):
        stages.report("speech", 1.0, f"{name}: using cached analysis", idx)
        return prev, np.load(levels_path)

    # 1. Audio: decode once (16 kHz mono), measure loudness, find dead air.
    stages.report("audio", 0.0, f"{name}: reading audio", idx)
    samples = ffmpeg.decode_audio(src["path"], transcribe.SAMPLE_RATE) if src.get("hasAudio") else np.zeros(0, np.float32)
    levels = silence.frame_levels(samples, transcribe.SAMPLE_RATE, LEVELS_FPS)
    np.save(levels_path, levels)
    external = os.environ.get("AIVE_AUTO_EDITOR")
    if not src.get("hasAudio"):
        keep = [(0.0, src["duration"])]  # nothing to judge silence by: keep it all
    elif external:
        events.log(f"{name}: using installed auto-editor at {external}")
        keep = silence.run_external_auto_editor(external, src["path"], settings["silenceThreshold"], settings["silenceMargin"])
    else:
        keep = silence.keep_ranges(
            levels, LEVELS_FPS, settings["silenceThreshold"], settings["silenceMargin"], total=src["duration"]
        )
    kept = sum(e - s for s, e in keep)
    events.log(f"{name}: kept {kept:.1f} s of {src['duration']:.1f} s after removing dead air")
    stages.report("audio", 1.0, f"{name}: dead air removed", idx)

    # 2. Shots.
    cuts: list[float] = []
    if src.get("hasVideo"):
        cuts = scenes.detect_cuts(
            src["path"], src["duration"], src["width"], src["height"], settings["sceneThreshold"],
            on_progress=lambda p: stages.report("scenes", p, f"{name}: finding shots", idx),
        )
    events.log(f"{name}: {len(cuts) + 1} shot(s)")
    stages.report("scenes", 1.0, f"{name}: shots found", idx)

    # 3. Speech.
    transcript: list[dict] = []
    language = settings.get("language")
    if samples.size and kept > 0:
        try:
            stages.report("speech", 0.0, f"{name}: transcribing", idx)
            tr = transcribe.transcribe(
                samples, settings["whisperModel"], settings.get("language"),
                on_progress=lambda p: stages.report("speech", p, f"{name}: transcribing", idx),
            )
            transcript, language = tr["segments"], tr["language"]
        except transcribe.TranscriptionUnavailable as exc:
            events.warn(str(exc) + " Continuing without a transcript.")
    stages.report("speech", 1.0, f"{name}: transcribed", idx)

    return {
        "key": key,
        "scenes": cuts,
        "keep": [list(r) for r in keep],
        "transcript": transcript,
        "language": language,
    }, levels


def autoedit(project_path: str) -> dict:
    project = project_mod.load(project_path)
    settings = project["settings"]
    cache = project_mod.cache_dir(project_path)
    if not project["sources"]:
        raise ValueError("Add some videos first.")
    stages = Stages(len(project["sources"]))

    # Probe.
    for i, src in enumerate(project["sources"]):
        stages.report("probe", 0, f"Reading {src.get('name') or os.path.basename(src['path'])}", i)
        if not os.path.exists(src["path"]):
            raise FileNotFoundError(f"Missing file: {src['path']}")
        src.update(ffmpeg.probe(src["path"]))
        src.setdefault("name", os.path.basename(src["path"]))

    # Analyse and collect candidates.
    all_candidates: list[dict] = []
    analysis = project.get("analysis") or {}
    for i, src in enumerate(project["sources"]):
        result, levels = analyse_source(src, i, settings, cache, analysis.get(src["id"]), stages)
        analysis[src["id"]] = result
        all_candidates += candidates.build(
            src, [tuple(r) for r in result["keep"]], result["scenes"], result["transcript"], levels, LEVELS_FPS
        )
    project["analysis"] = analysis
    events.log(f"{len(all_candidates)} candidate segments")

    # Pick.
    stages.report("pick", 0.1, "Choosing the best parts", per_source=False)
    picked = picker.pick(all_candidates, float(settings["targetDuration"]), settings.get("style", ""), bool(settings.get("useClaude", True)))
    clips = timeline.assemble(picked, all_candidates)
    stages.report("pick", 1.0, f"Picked {len(clips)} clips", per_source=False)

    # Music and beat sync.
    project["music"] = None
    track = assets.find("music", settings.get("musicId"))
    if track:
        stages.report("music", 0.2, "Finding the beat", per_source=False)
        info = beats.analyze(track["path"], cache, track.get("bpm"))
        offset = info["beats"][0] if info["beats"] else 0.0  # start the music on its first beat
        # The renderer loops the track, so beats repeat every loop.
        horizon = offset + sum(c["out"] - c["in"] for c in clips) * 1.2 + 10
        beat_list = beats.tile(info["beats"], info["duration"], horizon) if track.get("loop") else info["beats"]
        project["music"] = {
            "id": track["id"], "name": track["name"], "path": track["path"],
            "offset": offset, "bpm": info["bpm"], "beats": beat_list, "duration": info["duration"],
            "loop": bool(track.get("loop")),
        }
        if settings.get("beatSync", True):
            sources = {s["id"]: s for s in project["sources"]}
            clips = timeline.beat_sync(clips, sources, beat_list, offset)
            events.log(f"Cuts snapped to the beat ({info['bpm']:.0f} BPM)")
    stages.report("music", 1.0, "Done", per_source=False)

    project["clips"] = clips
    project["draft"] = {
        "picker": picked["picker"],
        "model": picked.get("model"),
        "title": picked["title"],
        "notes": picked["notes"],
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    project_mod.save(project_path, project)
    return project
