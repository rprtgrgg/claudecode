"""The auto-edit pipeline: analyse every source, pick the best parts, build the timeline.

Analysis results are cached per source (keyed on file identity and the settings that
affect them), so changing the target length, style or brief and re-running is fast.
Dead-air ranges are recomputed every run from the cached loudness levels (cheap), so
styles with different speech padding don't trigger a new transcription.
"""

from __future__ import annotations

import hashlib
import json
import os
import time

import numpy as np

from . import assets, captions, explainer, graphics, visual, beats, paths, candidates, events, ffmpeg, picker, project as project_mod, scenes, sfx, silence, styles, timeline, transcribe, zoom

LEVELS_FPS = 30.0


class Stages:
    """Maps each stage's own 0..1 progress onto one overall bar."""

    WEIGHTS = [("probe", 0.03), ("audio", 0.07), ("scenes", 0.25), ("speech", 0.45), ("pick", 0.13), ("music", 0.04), ("polish", 0.03)]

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
    relevant = {k: settings.get(k) for k in ("whisperModel", "language", "captionLanguage", "sceneThreshold")}
    raw = f"v4|{os.path.abspath(path)}|{st.st_size}|{st.st_mtime_ns}|{json.dumps(relevant, sort_keys=True)}"
    return hashlib.sha1(raw.encode()).hexdigest()[:16]


def analyse_source(
    src: dict, idx: int, settings: dict, cache: str, prev: dict | None, stages: Stages
) -> tuple[dict, np.ndarray, list[tuple[float, float]] | None]:
    """Returns (analysis, loudness levels, dead-air keep ranges if computed here)."""
    name = src["name"]
    key = _analysis_key(src["path"], settings)
    levels_path = os.path.join(cache, f"levels-{key}.npy")
    # Reuse a cached analysis only if speech recognition worked (or there was no speech):
    # a failed transcription is retried on the next run instead of quietly sticking.
    if (prev and prev.get("key") == key and os.path.exists(levels_path)
            and prev.get("speech") in ("ok", "none", "no-audio")):
        stages.report("speech", 1.0, f"{name}: using cached analysis", idx)
        return prev, np.load(levels_path), None

    # 1. Audio: decode once (16 kHz mono), measure loudness, find dead air.
    stages.report("audio", 0.0, f"{name}: reading audio", idx)
    samples = ffmpeg.decode_audio(src["path"], transcribe.SAMPLE_RATE) if src.get("hasAudio") else np.zeros(0, np.float32)
    levels = silence.frame_levels(samples, transcribe.SAMPLE_RATE, LEVELS_FPS)
    np.save(levels_path, levels)
    voice = transcribe.voice_ranges(samples) if samples.size else None
    keep = dead_air(src, levels, settings, voice)
    kept = sum(e - s for s, e in keep)
    stages.report("audio", 1.0, f"{name}: audio measured", idx)

    # 2. Shots.
    cuts: list[float] = []
    if src.get("hasVideo"):
        cuts = scenes.detect_cuts(
            src["path"], src["duration"], src["width"], src["height"], settings["sceneThreshold"],
            on_progress=lambda p: stages.report("scenes", p, f"{name}: finding shots", idx),
        )
    events.log(f"{name}: {len(cuts) + 1} shot(s)")
    look = visual.measure(src["path"], int(src.get("width") or 0), int(src.get("height") or 0)) if src.get("hasVideo") else None
    stages.report("scenes", 1.0, f"{name}: shots found", idx)

    # 3. Speech.
    transcript: list[dict] = []
    language = settings.get("language")
    speech, speech_error = ("none", None) if samples.size else ("no-audio", None)
    if samples.size and kept > 0:
        try:
            stages.report("speech", 0.0, f"{name}: transcribing", idx)
            tr = transcribe.transcribe(
                samples, settings["whisperModel"], settings.get("language"),
                on_progress=lambda p: stages.report("speech", p, f"{name}: transcribing", idx),
                caption_language=settings.get("captionLanguage"),
            )
            transcript, language = tr["segments"], tr["language"]
            speech = "ok" if transcript else "none"
        except Exception as exc:  # never a quiet basic edit: say what failed
            speech, speech_error = "failed", str(exc)[:300]
            events.warn(f"Speech recognition failed for {name}, so there are no captions or speech "
                        f"clean-up for it: {speech_error}")
    stages.report("speech", 1.0, f"{name}: transcribed", idx)

    return {
        "key": key,
        "scenes": cuts,
        "transcript": transcript,
        "language": language,
        "speech": speech,
        "speechError": speech_error,
        "visual": look,
        "voice": voice,
    }, levels, keep


MIN_PAUSE_CUT = 0.3  # shorter gaps are left in: cutting them saves nothing and shows as a jump


def dead_air(src: dict, levels: np.ndarray, settings: dict, voice: list | None = None) -> list[tuple[float, float]]:
    """What to keep after removing dead air, with the current threshold and padding.
    `voice` (from the voice detector) protects quiet syllables and word endings that the
    loudness threshold alone would cut."""
    external = paths.plain(os.environ.get("AIVE_AUTO_EDITOR"))
    if not src.get("hasAudio"):
        keep = [(0.0, src["duration"])]  # nothing to judge silence by: keep it all
    elif external:
        events.log(f"{src['name']}: using installed auto-editor at {external}")
        keep = silence.run_external_auto_editor(external, src["path"], settings["silenceThreshold"], settings["silenceMargin"])
    else:
        keep = silence.keep_ranges(
            levels, LEVELS_FPS, settings["silenceThreshold"], settings["silenceMargin"], total=src["duration"]
        )
        if voice:
            pad = float(settings["silenceMargin"])
            keep = silence.union(keep, [(max(0.0, a - pad), min(float(src["duration"]), b + pad)) for a, b in voice])
    keep = silence.close_gaps(keep, MIN_PAUSE_CUT)
    kept = sum(e - s for s, e in keep)
    events.log(f"{src['name']}: kept {kept:.1f} s of {src['duration']:.1f} s after removing dead air")
    return keep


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

    # Analyse and collect candidates, sized by the style's pacing.
    style = styles.picking(settings.get("stylePreset"))
    if style["name"]:
        events.log(f"Style: {style['name']}")
    pacing = (float(settings.get("minClip", candidates.MIN_LEN)), float(settings.get("maxClip", candidates.MAX_LEN)))
    all_candidates: list[dict] = []
    analysis = project.get("analysis") or {}
    for i, src in enumerate(project["sources"]):
        result, levels, keep = analyse_source(src, i, settings, cache, analysis.get(src["id"]), stages)
        if keep is None:  # cached analysis: dead air depends on this run's settings
            keep = dead_air(src, levels, settings, result.get("voice"))
        if result.get("speech") == "none" and src.get("hasVideo") and src.get("duration"):
            # Nobody talks in it (a beach clip, scenery): quiet moments aren't dead air,
            # the picture is what counts, so the whole clip stays in play.
            keep = [(0.0, float(src["duration"]))]
        result = {**result, "keep": [list(r) for r in keep]}
        if "bars" not in (result.get("visual") or {}) and src.get("hasVideo"):  # analysed by an older version
            result["visual"] = visual.measure(src["path"], int(src.get("width") or 0), int(src.get("height") or 0))
        analysis[src["id"]] = result
        all_candidates += candidates.build(
            src, keep, result["scenes"], result["transcript"], levels, LEVELS_FPS, *pacing,
            tighten_mode=settings.get("tightenSpeech", "natural"), visual=result.get("visual"),
        )
    project["analysis"] = analysis
    events.log(f"{len(all_candidates)} candidate segments")

    # Pick.
    stages.report("pick", 0.1, "Choosing the best parts", per_source=False)
    picked = picker.pick(
        all_candidates, float(settings["targetDuration"]), settings.get("style", ""), bool(settings.get("useClaude", True)),
        style=style if style["name"] else None, pacing=pacing,
    )
    clips = timeline.assemble(picked, all_candidates, settings.get("transition"))
    stages.report("pick", 1.0, f"Picked {len(clips)} clips", per_source=False)

    # Music and beat sync.
    project["music"] = None
    track = assets.find("music", settings.get("musicId"))
    if track:
        stages.report("music", 0.2, "Finding the beat", per_source=False)
        try:
            info = beats.analyze(track["path"], cache, track.get("bpm"))
        except Exception as exc:  # beat detection is a nicety: keep the music, skip the snapping
            events.warn(f"Could not find the beat in the music ({type(exc).__name__}); cuts are not beat-synced.")
            info = {"bpm": float(track.get("bpm") or 0), "beats": [],
                    "duration": float(ffmpeg.probe(track["path"]).get("duration") or 0)}
        offset = info["beats"][0] if info["beats"] else 0.0  # start the music on its first beat
        # The renderer loops the track, so beats repeat every loop.
        horizon = offset + sum(c["out"] - c["in"] for c in clips) * 1.2 + 10
        beat_list = beats.tile(info["beats"], info["duration"], horizon) if track.get("loop") else info["beats"]
        project["music"] = {
            "id": track["id"], "name": track["name"], "path": track["path"],
            "offset": offset, "bpm": info["bpm"], "beats": beat_list, "duration": info["duration"],
            "loop": bool(track.get("loop")),
        }
        if settings.get("beatSync", True) and beat_list:
            sources = {s["id"]: s for s in project["sources"]}
            every = int(settings.get("beatEvery", 1) or 1)
            clips = timeline.beat_sync(clips, sources, beat_list, offset, every=every)
            grid = {1: "every beat", 2: "every 2 beats", 4: "every bar"}.get(every, f"every {every} beats")
            events.log(f"Cuts snapped to the beat, {grid} ({info['bpm']:.0f} BPM)")
    stages.report("music", 1.0, "Done", per_source=False)

    # Framing: a clip of another shape fills the frame (cropped around the face) or sits on a
    # blurred copy of itself, instead of black bars. The explainer card crops for itself.
    fmode = settings.get("framing", "auto")
    if graphics.template_for(settings) == "explainer":
        fmode = "fit"
    fw_, fh_ = int(settings.get("width", 1920)), int(settings.get("height", 1080))
    bar = graphics.letterbox_bar(fw_, fh_) if graphics._letterbox_on(settings) and graphics.template_for(settings) else 0
    looks = {sid: (a or {}).get("visual") for sid, a in (project.get("analysis") or {}).items()}

    def find_box(src: dict, start: float, end: float):
        return visual.box(looks.get(src["id"]), start, end, int(src.get("width") or 0), int(src.get("height") or 0))

    clips = zoom.framing(clips, {s["id"]: s for s in project["sources"]}, fw_, fh_, fmode,
                         visible_height=fh_ - 2 * bar, find_box=find_box)

    # Zooms: punch-ins on jump cuts and slow push-ins, aimed at faces where found.
    level = settings.get("zoom", "subtle")
    if level in zoom.LEVELS:
        stages.report("polish", 0.2, "Adding zooms", per_source=False)
        clips = zoom.plan(clips, {s["id"]: s for s in project["sources"]}, level)
        z = sum(1 for c in clips if c.get("zoom"))
        if z:
            events.log(f"Added {z} zooms ({level})")
    jump = sum(1 for a, b in zip(clips, clips[1:]) if a.get("group") is not None and a.get("group") == b.get("group"))
    if jump:
        events.log(f"Tightened speech: {jump} pauses or fillers cut")
    stages.report("polish", 1.0, "Done", per_source=False)

    project["clips"] = clips
    add_end_tail(project)
    project["graphics"] = graphics.plan(project)
    spoken = spoken_title(project)
    if spoken:
        project["spokenTitle"] = spoken
    else:
        project.pop("spokenTitle", None)  # name/step labels and pop-ups from the words
    summary = summarize(project, clips, picked, all_candidates, settings)
    for line in summary["lines"]:
        events.log(line)
    project["draft"] = {
        "picker": picked["picker"],
        "model": picked.get("model"),
        "title": picked["title"],
        "notes": picked["notes"],
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "summary": summary,
    }
    project_mod.save(project_path, project)
    return project


def add_end_tail(project: dict) -> None:
    """Let the end card start after the last words: if the speaker talks right up to the end,
    run the last clip on a little (when the footage goes on), else hold its last frame, so the
    card has room."""
    settings = project.get("settings") or {}
    clips = project.get("clips") or []
    clips[:] = [c for c in clips if not c.get("hold")]  # a held frame from an earlier run
    template = graphics.template_for(settings)
    if not clips or not template or template == "explainer" or not settings.get("endCard", True):
        return
    last_words = graphics.last_word_end(project)
    if last_words <= 0:
        return
    total = sum(c["out"] - c["in"] for c in clips)
    need = graphics.END_LEN - (total - last_words - 0.15)
    if need <= 0.05:
        return
    last = clips[-1]
    src = next((s for s in project.get("sources") or [] if s["id"] == last["sourceId"]), {})
    room = float(src.get("duration") or last["out"]) - last["out"]
    extra = round(min(need, max(0.0, room - 0.05)), 3)
    if extra > 0.05:
        clips[-1] = last = {**last, "out": round(last["out"] + extra, 3)}
        need -= extra
    if need > 0.1:
        # The footage ends while they're still talking: hold the last frame under the end card.
        hold = round(min(need, graphics.END_LEN), 3)
        clips.append({"id": "clip-end-hold", "sourceId": last["sourceId"], "in": last["out"],
                      "out": round(last["out"] + hold, 3), "hold": True, "label": "Held last frame",
                      "reason": "Room for the end card after the last words",
                      **({"frame": last["frame"]} if last.get("frame") else {})})


def spoken_title(project: dict) -> str:
    """No typed title, no useful file name: a short, strong line from the first seconds of
    speech ("Three mistakes everyone makes"), in title case without the full stop."""
    settings = project.get("settings") or {}
    if not settings.get("titleCard", True) or " ".join(str(settings.get("titleText") or "").split()):
        return ""
    if captions.title_text({**project, "spokenTitle": "", "sources": [
            s for s in project.get("sources") or [] if not captions.dated_name(s)]}):
        return ""  # a project name or a real file name wins
    from . import story
    best, best_score = "", 0.55
    for sent in graphics._sentences(captions.timeline_words(project)):
        if sent[0]["start"] > 15:
            break
        words = [w["word"].strip() for w in sent if graphics._clean(w["word"]).lower() not in graphics.FILLERS]
        text = " ".join(words).strip(" ,.;:-")
        if not 3 <= len(words) <= 8 or explainer.GREETING.search(text):
            continue
        score = story.hook_score({"text": text, "speechRatio": 1.0})
        if score > best_score:
            best, best_score = text, score
    if not best:
        return ""
    best = best.rstrip(".,;:")
    return (best[:1].upper() + best[1:])[:60]


def _n(count: int, one: str, many: str | None = None) -> str:
    return f"{count} {one if count == 1 else (many or one + 's')}"


def summarize(project: dict, clips: list[dict], picked: dict, all_candidates: list[dict], settings: dict) -> dict:
    """What the auto-edit did, in numbers and in plain sentences (shown in the app after a run),
    including anything that did not work, so a plain-looking edit is never a mystery."""
    by_id = {c["id"]: c for c in all_candidates}
    used = [by_id[c["id"]] for c in picked["clips"] if c["id"] in by_id]
    trimmed = {k: sum((c.get("trimmed") or {}).get(k, 0) for c in used) for k in ("fillers", "repeats", "pauses")}
    left = picked.get("leftOut") or {}
    analysis = project.get("analysis") or {}
    sources = project.get("sources") or []
    statuses = {s["id"]: (analysis.get(s["id"]) or {}).get("speech") for s in sources}
    failed = [(s["name"], (analysis.get(s["id"]) or {}).get("speechError") or "") for s in sources
              if statuses.get(s["id"]) == "failed"]
    words = captions.timeline_words(project) if settings.get("captions", True) else []
    w, h = int(settings.get("width", 1920)), int(settings.get("height", 1080))
    lines_n = len(captions.cues(words, w, h)) if words else 0
    font = captions.find_font()
    title = captions.title_text(project)
    zooms = sum(1 for c in clips if c.get("zoom"))
    length = sum(c["out"] - c["in"] for c in clips)
    footage = sum(float(s.get("duration") or 0) for s in sources)
    music = project.get("music") or {}
    counts = {
        "clips": len(clips), "length": round(length, 1), "footage": round(footage, 1),
        **trimmed, "retakes": int(left.get("retakes", 0)), "weak": int(left.get("weak", 0)),
        "zooms": zooms, "captionWords": len(words), "captionLines": lines_n,
        "title": title, "music": music.get("name"), "beatSync": bool(settings.get("beatSync") and music.get("beats")),
        "levelled": bool(settings.get("levelAudio", True)), "picker": picked.get("picker"),
        "openedOn": picked.get("openedOn"), "speech": statuses,
    }

    out = [f"Cut {footage:.0f} s of footage down to {length:.0f} s in {_n(len(clips), 'clip')}."]
    cleaned = []
    if trimmed["fillers"]:
        cleaned.append(_n(trimmed["fillers"], '"um"/"uh"', '"um"s and "uh"s'))
    if trimmed["repeats"]:
        cleaned.append(_n(trimmed["repeats"], "repeated word"))
    if trimmed["pauses"]:
        cleaned.append(_n(trimmed["pauses"], "pause"))
    if counts["retakes"]:
        cleaned.append(_n(counts["retakes"], "repeated take"))
    if counts["weak"]:
        cleaned.append(_n(counts["weak"], "false start or restart", "false starts and restarts"))
    if cleaned:
        out.append("Removed " + ", ".join(cleaned) + ".")
    if counts["openedOn"]:
        out.append(f'Opens on: "{counts["openedOn"][:80]}"')
    if zooms:
        faced = sum(1 for c in clips if c.get("zoom") and (c["zoom"].get("x"), c["zoom"].get("y")) != (0.5, 0.5))
        if zoom.face_detector() is None:
            aimed = " (aimed at the centre: the face finder did not load)"
        elif faced:
            aimed = f", {faced} aimed at a face"
        else:
            aimed = " (no faces seen, so aimed at the centre)"
        out.append(f"Added {_n(zooms, 'zoom')}{aimed}.")
    filled = sum(1 for c in clips if (c.get("frame") or {}).get("mode") == "fill")
    blurred = sum(1 for c in clips if (c.get("frame") or {}).get("mode") == "blur")
    if filled or blurred:
        bits = []
        if filled:
            bits.append(f"cropped {_n(filled, 'clip')} around the speaker's face")
        if blurred:
            bits.append(f"put {_n(blurred, 'clip')} on a blurred background")
        out.append("Filled the frame, no black bars: " + " and ".join(bits) + ".")
    explained = graphics.template_for(settings) == "explainer"
    if words and font and explained:
        out.append(f"Captions: {_n(len(words), 'word')} in {_n(len(explainer.phrases(words)), 'short phrase')}.")
    elif words and font:
        out.append(f"Captions: {_n(len(words), 'word')} in {_n(lines_n, 'line')}.")
    elif settings.get("captions", True) and words and not font:
        out.append("No captions: no bold font was found on this computer.")
    template = graphics.template_for(settings)
    g = graphics.counts(project, template, title, length)
    counts["graphics"] = g
    if template == "explainer" and font:
        ex = g["explainer"]
        parts = ["video on a floating card that slides in on each shot"]
        if ex["hook"]:
            parts.insert(0, f'opening line "{title}"')
        if ex["keywords"]:
            parts.append(f"{_n(ex['keywords'], 'key word')} boxed in the captions")
        if ex["counter"]:
            parts.append(f"a step counter (1/{ex['counter']} to {ex['counter']}/{ex['counter']})")
        if ex["checklist"]:
            parts.append(f"a checklist end card with {_n(ex['checklist'], 'tick')}")
        elif ex["endCard"]:
            parts.append("end card")
        out.append("Motion graphics (Explainer): " + ", ".join(parts) + ".")
    elif template and font:
        parts = []
        if g["title"]:
            parts.append(f'title "{title}"')
        if g["lowerThirds"]:
            parts.append(_n(g["lowerThirds"], "name/step label"))
        if g["popups"]:
            parts.append(_n(g["popups"], "pop-up"))
        if g["letterbox"]:
            parts.append("letterbox")
        if g["grain"]:
            parts.append("film grain")
        if g["endCard"]:
            parts.append("end card")
        if parts:
            out.append(f"Motion graphics ({template.capitalize()}): " + ", ".join(parts) + ".")
    elif title and font:
        out.append(f'Title card: "{title}".')
    # Hints when the settings don't suit the footage.
    by_src = {s["id"]: s for s in sources}
    used = [c for c in clips if c["sourceId"] in by_src]
    upright = sum(c["out"] - c["in"] for c in used
                  if float(by_src[c["sourceId"]].get("height") or 0) > float(by_src[c["sourceId"]].get("width") or 0) * 1.1)
    if w > h * 1.1 and length and upright > 0.5 * length:
        out.append("Tip: most of your clips were filmed upright (phone held straight), but this video is wide (16:9), "
                   "so they are shown whole on blurred sides. For full screen, choose the 9:16 size and run Auto-edit again.")
    if template == "explainer" and not captions.timeline_words(project):
        out.append("Tip: the Explainer look is made for videos where someone talks, and these clips have almost no "
                   "speech, so there are no captions or checklist. Vlog or Travel suit them better.")
    if template and font and not title and settings.get("titleCard", True):
        out.append("No title: the file names don't give one. Type a title under Motion graphics, Title.")
    if music.get("name"):
        out.append(f"Music: {music['name']}" + (", cuts on the beat." if counts["beatSync"] else "."))
    fx = sfx.counts(sfx.plan(project, length, title))
    if fx:
        bits = []
        if fx.get("whoosh"):
            bits.append(_n(fx["whoosh"], "whoosh on a cut or zoom", "whooshes on cuts and zooms"))
        if fx.get("pop"):
            bits.append(_n(fx["pop"], "pop on a pop-up or label", "pops on pop-ups and labels"))
        if fx.get("hit"):
            bits.append("a hit under the title")
        if fx.get("riser"):
            bits.append("a riser into the end card")
        out.append("Sound effects: " + ", ".join(bits) + ", mixed under the voice.")
    if counts["levelled"]:
        out.append("Sound levelled on export.")
    if failed:
        for name, err in failed:
            out.append(f"Problem: speech recognition failed for {name}, so it has no captions or clean-up. ({err[:160]})")
    elif settings.get("captions", True) and not words and any(st == "none" for st in statuses.values()):
        out.append("No speech was heard, so there are no captions or speech clean-up.")
    out.append("Clips chosen by " + ("Claude." if picked.get("picker") == "claude" else "the built-in editor (no Claude key needed)."))
    return {"counts": counts, "lines": out}
