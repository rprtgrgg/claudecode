"""Talking-head ("headshot") videos: sound effects, the speech model that ships, pop-ups."""

import os
import wave

import numpy as np

from engine import assets, graphics, sfx, styles, transcribe


def _project(level="subtle"):
    clips = [
        {"id": "c1", "sourceId": "s", "in": 0.0, "out": 4.0},
        {"id": "c2", "sourceId": "s", "in": 4.5, "out": 8.0, "zoom": {"type": "punch", "scale": 1.2, "x": 0.5, "y": 0.5}},
        {"id": "c3", "sourceId": "s", "in": 9.0, "out": 14.0},
    ]
    return {"settings": {"sfx": level, "graphics": "bold", "stylePreset": "headshot", "endCard": True},
            "clips": clips, "graphics": [{"type": "pop", "clipId": "c3", "at": 1.0, "dur": 0.95, "text": "TWO"}],
            "sources": [{"id": "s", "width": 1080, "height": 1920}]}


def test_effects_follow_the_edit():
    events = sfx.plan(_project(), 13.5, "Test Title")
    kinds = dict((round(t, 1), k) for t, k in events)
    assert kinds[0.1] == "hit"            # under the title
    assert kinds[4.0] == "whoosh"         # into the punch-in
    assert kinds[8.5] == "pop"            # the pop-up word
    assert "riser" in kinds.values()      # into the end card
    times = [t for t, _ in events]
    assert all(b - a >= sfx.MIN_GAP for a, b in zip(times, times[1:]))


def test_effects_off_and_auto():
    assert sfx.plan(_project("off"), 13.5, "T") == []
    p = _project("auto")
    assert sfx.level_for(p["settings"]) == "subtle"
    p["settings"]["stylePreset"] = "cinematic"
    assert sfx.level_for(p["settings"]) is None


def test_effects_track_is_quiet_under_the_voice(tmp_path):
    path = str(tmp_path / "fx.wav")
    events = sfx.write(_project(), 13.5, "Test Title", path)
    assert events
    with wave.open(path) as w:
        assert (w.getnchannels(), w.getframerate()) == (2, 48000)
        data = np.frombuffer(w.readframes(w.getnframes()), "<i2").astype(np.float32) / 32767
        assert abs(w.getnframes() / 48000 - 13.5) < 0.01
    peak = float(np.abs(data).max())
    assert 0.03 < peak < 0.25  # audible, but well under speech (about -3 dBFS peaks)


def test_talking_head_style_is_vertical_with_captions_and_effects():
    s = styles.apply({}, "headshot")
    assert (s["width"], s["height"]) == (1080, 1920)
    assert s["captions"] and s["sfx"] == "subtle" and s["zoom"] == "punchy" and s["tightenSpeech"] == "tight"
    assert assets.manifest()["styles"][0]["id"] == "headshot"


def test_speech_model_found_in_app_folder(tmp_path, monkeypatch):
    folder = tmp_path / "models" / "whisper-base"
    folder.mkdir(parents=True)
    for f in transcribe.MODEL_FILES:
        (folder / f).write_bytes(b"x")
    assert transcribe.local_model("base", str(tmp_path / "models")) == str(folder)
    monkeypatch.setenv("AIVE_ASSETS", str(tmp_path / "nowhere"))
    assert transcribe.local_model("small", str(tmp_path / "models")) is None


def test_missing_speech_model_says_what_to_do(tmp_path, monkeypatch):
    monkeypatch.setenv("AIVE_ASSETS", str(tmp_path))
    monkeypatch.setenv("AIVE_MODELS_DIR", str(tmp_path / "models"))
    monkeypatch.setenv("AIVE_WHISPER_OFFLINE", "1")
    transcribe._model_cache.clear()
    try:
        transcribe._load_model("tiny", "cpu")
    except transcribe.TranscriptionUnavailable as exc:
        assert "missing" in str(exc) and "Reinstall" in str(exc)
    else:  # pragma: no cover
        raise AssertionError("expected a clear error")


def _words(text, start=0.0, step=0.5):
    return [{"word": " " + w, "start": start + i * step, "end": start + i * step + 0.4} for i, w in enumerate(text.split())]


def test_key_words_pop_up_in_the_bold_look_and_names_need_capitals():
    text = ("this is another frame I find interesting because the conversation about extraordinary "
            "breakthroughs keeps going and going while everybody listens carefully to understand")
    ws = _words(text)
    project = {"settings": {"graphics": "bold", "captions": True},
               "clips": [{"id": "c1", "sourceId": "s", "in": 0.0, "out": 20.0}],
               "sources": [{"id": "s"}],
               "analysis": {"s": {"transcript": [{"start": 0.0, "end": 14.0, "text": text, "words": ws}]}}}
    items = graphics.plan(project)
    assert not any(it["type"] == "lower" for it in items)  # "this is another frame" is not a name
    pops = [it for it in items if it["type"] == "pop"]
    assert pops and all(p["text"].isupper() and not p["text"].startswith("-") for p in pops)


def _talk_project(text, clip_out=10.0, source_len=30.0, name="Untitled edit"):
    ws = _words(text, start=0.5)
    return {"name": name, "settings": {"graphics": "bold", "captions": True, "endCard": True, "titleCard": True},
            "clips": [{"id": "c1", "sourceId": "s", "in": 0.0, "out": clip_out}],
            "sources": [{"id": "s", "name": "VID-20261219-WA0001.mp4", "duration": source_len}],
            "analysis": {"s": {"transcript": [{"start": 0.5, "end": ws[-1]["end"], "text": text, "words": ws}]}}}


def test_end_card_waits_for_the_last_words_and_the_clip_runs_on():
    from engine import pipeline
    p = _talk_project("Three test tips that save you time every day of the week now", clip_out=7.0)
    last = graphics.last_word_end(p)
    assert last > 6.4
    pipeline.add_end_tail(p)
    total = p["clips"][0]["out"] - p["clips"][0]["in"]
    assert total - graphics.end_length(p, "bold", "T", total) >= last  # card starts after the words
    q = _talk_project("Three test tips that save you time every day of the week now", clip_out=7.0, source_len=7.0)
    pipeline.add_end_tail(q)  # no more footage: the card is short instead
    assert q["clips"][0]["out"] == 7.0 and graphics.end_length(q, "bold", "T", 7.0) == graphics.MIN_END


def test_title_from_the_first_strong_line():
    from engine import captions, pipeline
    p = _talk_project("Three mistakes everyone makes with test plants. Let me show you.")
    p["spokenTitle"] = pipeline.spoken_title(p)
    assert p["spokenTitle"] == "Three mistakes everyone makes with test plants"
    assert captions.title_text(p) == p["spokenTitle"]
    named = _talk_project("Three mistakes everyone makes with test plants.", name="Test Project")
    assert pipeline.spoken_title(named) == ""  # a typed project name wins


def test_split_word_dash_is_dropped_from_captions():
    from engine import captions
    p = _talk_project("conflict -resolution view")
    assert [w["word"] for w in captions.timeline_words(p)] == ["conflict", "resolution", "view"]


def test_final_mix_keeps_true_peaks_under_minus_one():
    from engine import render
    assert "level=disabled" in render.FINAL_LIMIT and "limit=0.794" in render.FINAL_LIMIT


def test_tiny_pauses_are_not_cut_and_quiet_words_are_kept():
    from engine import pipeline, silence
    assert silence.close_gaps([(0.0, 1.0), (1.05, 2.0), (2.6, 3.0)], 0.3) == [(0.0, 2.0), (2.6, 3.0)]
    assert silence.union([(0.0, 1.0)], [(0.8, 1.5), (3.0, 3.2)]) == [(0.0, 1.5), (3.0, 3.2)]
    fps = pipeline.LEVELS_FPS
    levels = np.full(int(10 * fps), 0.2)
    levels[int(4 * fps):int(5 * fps)] = 0.01   # a quiet stretch the loudness check would cut...
    src = {"name": "test.mp4", "hasAudio": True, "duration": 10.0}
    settings = {"silenceThreshold": 0.04, "silenceMargin": 0.1}
    assert len(pipeline.dead_air(src, levels, settings)) == 2
    keep = pipeline.dead_air(src, levels, settings, voice=[[3.9, 4.6]])  # ...but someone speaks softly in it
    assert keep[0][0] == 0.0 and keep[0][1] >= 4.7


def test_held_last_frame_when_the_footage_ends_mid_sentence():
    from engine import captions, pipeline, render
    p = _talk_project("Three test tips that save you time every day of the week now", clip_out=7.0, source_len=7.0)
    pipeline.add_end_tail(p)
    hold = p["clips"][-1]
    assert hold["hold"] and hold["in"] == 7.0 and hold["out"] > 7.5
    total = sum(c["out"] - c["in"] for c in p["clips"])
    assert total - graphics.end_length(p, "bold", "T", total) >= graphics.last_word_end(p)
    assert len(captions.timeline_words(p)) == 13  # the held frame adds no words
    pipeline.add_end_tail(p)  # running again doesn't stack holds
    assert sum(1 for c in p["clips"] if c.get("hold")) == 1
    plan = render.plan_transitions([{**c, "transition": {"type": "dissolve", "duration": 0.5}} for c in p["clips"]],
                                   {"s": {"duration": 7.0, "hasVideo": True}}, 30)
    assert plan[-1]["xfade"] is None
