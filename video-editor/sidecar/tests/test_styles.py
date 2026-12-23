"""Style presets: settings they apply, pacing, beat grid, picking, and rendered transitions."""

import json
import os
import shutil
import subprocess

import numpy as np
import pytest

from conftest import make_clip, needs_ffmpeg
from engine import assets, candidates, ffmpeg, picker, pipeline, project as project_mod, render, styles, timeline

ASSETS = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", "assets"))


@pytest.fixture(autouse=True)
def real_assets(monkeypatch):
    monkeypatch.setenv("AIVE_ASSETS", ASSETS)


def test_every_style_is_complete_and_points_at_real_assets():
    data = assets.manifest()
    luts = {l["id"] for l in data["luts"]}
    music = {m["id"] for m in data["music"]}
    ids = [s["id"] for s in data["styles"]]
    assert {"cinematic", "storytelling", "upbeat", "travel"} <= set(ids)
    assert len(ids) == len(set(ids))
    for s in data["styles"]:
        st = s["settings"]
        assert st["colorPreset"] in luts, s["id"]
        assert st["transition"]["type"] in styles.TRANSITIONS, s["id"]
        assert 0 < st["minClip"] < st["maxClip"], s["id"]
        assert st["beatEvery"] in (1, 2, 4), s["id"]
        # Each style's mood has a dedicated track, not just the fallback.
        assert any(s["musicMood"] in m.get("moods", []) for m in data["music"]), s["id"]
        applied = styles.apply(project_mod.DEFAULT_SETTINGS, s["id"], data)
        assert applied["musicId"] in music
        assert applied["stylePreset"] == s["id"]
        assert set(applied) == set(project_mod.DEFAULT_SETTINGS), "styles may only set known settings"


def test_apply_keeps_unrelated_settings():
    base = {**project_mod.DEFAULT_SETTINGS, "targetDuration": 42, "style": "keep the jokes", "width": 1080}
    out = styles.apply(base, "cinematic")
    assert (out["targetDuration"], out["style"], out["width"]) == (42, "keep the jokes", 1080)
    assert out["colorPreset"] == "night-film" and out["musicId"] == "placeholder-cinematic"
    with pytest.raises(ValueError):
        styles.apply(base, "nope")


def test_pacing_bounds_candidate_length():
    src = {"id": "s", "name": "s"}
    keep = [(0.0, 30.0)]
    transcript = [{"start": t, "end": t + 1.9, "text": "word " * 5} for t in np.arange(0, 30, 2.0)]
    fast = candidates.build(src, keep, [], transcript, None, 30, min_len=0.8, max_len=3)
    slow = candidates.build(src, keep, [], transcript, None, 30, min_len=2.5, max_len=7)
    assert all(0.8 <= c["duration"] <= 3.0 + 1e-6 for c in fast)
    assert all(2.5 <= c["duration"] <= 7.0 + 1e-6 for c in slow)
    assert len(fast) > len(slow) * 2
    # Without sentence ends the split is even, and nothing is lost.
    broll = candidates.build(src, [(0.0, 10.0)], [], [], None, 30, min_len=1.5, max_len=4)
    assert [c["duration"] for c in broll] == pytest.approx([10 / 3] * 3, abs=1e-3)


def test_beat_sync_on_the_bar():
    sources = {"s": {"duration": 100}}
    clips = [{"sourceId": "s", "in": 0.0, "out": 3.7}, {"sourceId": "s", "in": 10.0, "out": 14.4}]
    beats = [0.25 + 0.5 * k for k in range(64)]  # 120 BPM, music starts on its first beat
    out = timeline.beat_sync(clips, sources, beats, offset=0.25, every=4)
    ends = np.cumsum([c["out"] - c["in"] for c in out])
    assert ends == pytest.approx([4.0, 8.0], abs=1e-3)  # bars at 2 s; 3.7 -> 4.0, 8.1 -> 8.0
    every_beat = timeline.beat_sync(clips, sources, beats, offset=0.25, every=1)
    assert np.cumsum([c["out"] - c["in"] for c in every_beat])[0] == pytest.approx(3.5, abs=1e-3)


def test_assemble_sets_transitions_after_the_first_clip():
    cands = [{"id": f"c{i}", "sourceId": "s", "sourceName": "s", "start": i, "end": i + 1, "text": ""} for i in range(3)]
    picked = {"clips": [{"id": "c0"}, {"id": "c1"}, {"id": "c2"}]}
    clips = timeline.assemble(picked, cands, {"type": "dissolve", "duration": 0.5})
    assert "transition" not in clips[0]
    assert all(c["transition"] == {"type": "dissolve", "duration": 0.5} for c in clips[1:])
    assert all("transition" not in c for c in timeline.assemble(picked, cands, {"type": "cut", "duration": 0}))


def _cand(i, shot, speech, loud, text=""):
    return {"id": f"c{i}", "sourceId": "s", "sourceName": "s", "start": i * 3.0, "end": i * 3.0 + 2,
            "duration": 2.0, "shot": shot, "speechRatio": speech, "loudness": loud, "text": text}


def test_heuristic_follows_style_weights_variety_and_hook():
    cands = [
        _cand(0, 0, 0.9, 0.2, "Today the test presenter shows the garden tools we use."),
        _cand(1, 0, 0.9, 0.2, "Next comes the watering can and a bag of test soil here."),
        _cand(2, 1, 0.0, 0.3), _cand(3, 2, 0.0, 0.25),
        _cand(4, 3, 0.8, 1.0, "wow " * 4),  # loud, talky
    ]
    talk = picker.pick_heuristic(cands, 4.0, styles.picking("tutorial"))
    assert {c["id"] for c in talk["clips"]} == {"c0", "c1"}
    visual = picker.pick_heuristic(cands, 4.0, styles.picking("travel"))
    assert {c["id"] for c in visual["clips"]} == {"c2", "c3"}
    # Variety first: with enough different shots, at most one clip per shot...
    one_per_shot = picker.pick_heuristic(cands, 8.0, styles.picking("cinematic"))
    shots = [next(c["shot"] for c in cands if c["id"] == x["id"]) for x in one_per_shot["clips"]]
    assert len(shots) == len(set(shots)) == 4
    # ...but when the shots run out, fill up to the target rather than stopping short.
    full = picker.pick_heuristic(cands, 10.0, styles.picking("cinematic"))
    assert len(full["clips"]) == 5
    hook = picker.pick_heuristic(cands, 6.0, styles.picking("upbeat"))
    assert hook["clips"][0]["id"] == "c4"  # loudest moment first, even though it was filmed last
    assert "Upbeat" in hook["notes"]


def test_single_take_footage_still_reaches_the_target():
    # One continuous shot of a test presenter talking: every candidate is in shot 0.
    lines = ["Water the plant", "Trim the leaves", "Check the soil", "Turn the pot", "Add some feed",
             "Open the window", "Move it to light", "Wipe the dust", "Label the pot", "Write the date"]
    cands = [_cand(i, 0, 0.9, 0.5, f"Step {i}: {line} like this.") for i, line in enumerate(lines)]
    for style in ("upbeat", "cinematic", "travel"):
        out = picker.pick_heuristic(cands, 12.0, styles.picking(style))
        assert len(out["clips"]) == 6, style


def test_claude_prompt_carries_the_style():
    text = picker._prompt([_cand(0, 0, 1, 0.5, "hi")], 30, "keep the jokes", styles.picking("upbeat"), (0.8, 3.0))
    assert "Style preset: Upbeat" in text and "most gripping" in text
    assert "0.8-3 s" in text and "keep the jokes" in text


# ----------------------------------------------------------------------- rendering

def _rgb_at(path, t):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-ss", f"{t}", "-i", path, "-frames:v", "1", "-vf", "scale=1:1",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        capture_output=True, check=True,
    ).stdout
    return np.frombuffer(raw[:3], np.uint8).astype(int)


def _duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path],
                         capture_output=True, text=True, check=True).stdout
    return float(json.loads(out)["format"]["duration"])


@pytest.fixture()
def shots(tmp_path):
    path = make_clip(str(tmp_path / "rgb.mp4"), 9.0, ["red", "lime", "blue"], [(0.0, 9.0)])
    src = {"id": "s", "path": path, "name": "rgb.mp4", **ffmpeg.probe(path)}
    return src


@needs_ffmpeg
def test_transitions_keep_timing_and_blend(shots, tmp_path):
    proj = {
        "sources": [shots],
        "settings": {**project_mod.DEFAULT_SETTINGS, "width": 160, "height": 90, "colorPreset": None,
                     "graphics": "off", "titleCard": False},  # pixel colours are checked below
        "clips": [
            {"id": "a", "sourceId": "s", "in": 0.5, "out": 2.5},  # red
            {"id": "b", "sourceId": "s", "in": 3.5, "out": 5.5, "transition": {"type": "dissolve", "duration": 0.6}},  # green
            {"id": "c", "sourceId": "s", "in": 6.5, "out": 8.5, "transition": {"type": "fadeblack", "duration": 0.6}},  # blue
        ],
        "music": None,
    }
    plan = render.plan_transitions(proj["clips"], {"s": shots}, 30)
    assert plan[1]["xfade"] == "fade" and plan[2]["xfade"] == "fadeblack"
    assert plan[0]["hout"] == pytest.approx(0.3, abs=0.04) and plan[1]["hin"] == pytest.approx(0.3, abs=0.04)

    out = str(tmp_path / "t.mp4")
    render.render(proj, out, quality="high")
    assert _duration(out) == pytest.approx(6.0, abs=0.1)  # transitions don't change the length
    red, green, blue = _rgb_at(out, 1.0), _rgb_at(out, 3.0), _rgb_at(out, 5.0)
    assert red[0] > 200 and red[1] < 60
    assert green[1] > 200 and green[0] < 60
    assert blue[2] > 200 and blue[0] < 60
    mid = _rgb_at(out, 2.0)  # the cut point, halfway through the dissolve
    assert 60 < mid[0] < 200 and 60 < mid[1] < 200
    dip = _rgb_at(out, 4.0)  # halfway through the dip to black
    assert dip.max() < 100  # vs 255 for a full-colour frame


@needs_ffmpeg
def test_transition_shrinks_without_source_handles(shots, tmp_path):
    clips = [
        {"id": "a", "sourceId": "s", "in": 7.0, "out": 9.0},  # ends at the end of the file: no handle after
        {"id": "b", "sourceId": "s", "in": 0.0, "out": 2.0, "transition": {"type": "dissolve", "duration": 1.0}},  # nothing before
    ]
    plan = render.plan_transitions(clips, {"s": shots}, 30)
    assert plan[1]["xfade"] is None  # no spare frames on either side: falls back to a cut
    proj = {"sources": [shots], "music": None, "clips": clips,
            "settings": {**project_mod.DEFAULT_SETTINGS, "width": 160, "height": 90, "colorPreset": None, "fadeEnds": True}}
    out = str(tmp_path / "cut.mp4")
    render.render(proj, out, quality="preview")
    assert _duration(out) == pytest.approx(4.0, abs=0.1)
    assert _rgb_at(out, 0.0).max() < 90  # fades up from black
    assert _rgb_at(out, 1.0)[2] > 200


@needs_ffmpeg
@pytest.mark.parametrize("style_id", ["cinematic", "upbeat"])
def test_autoedit_follows_the_style(style_id, tmp_path, monkeypatch):
    work = tmp_path / "w"
    shutil.copytree(ASSETS, work / "assets")
    monkeypatch.setenv("AIVE_ASSETS", str(work / "assets"))
    monkeypatch.setenv("AIVE_WHISPER_OFFLINE", "1")
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    a = make_clip(str(work / "a.mp4"), 18.0, ["red", "lime", "blue", "yellow", "white", "purple"], [(0.5, 17.5)])
    settings = styles.apply({**project_mod.DEFAULT_SETTINGS, "targetDuration": 12, "width": 320, "height": 180}, style_id)
    path = work / "project.json"
    path.write_text(json.dumps({"id": "t", "name": "t", "sources": [{"id": "s", "path": a, "name": "a.mp4"}],
                                "settings": settings, "clips": []}))
    proj = pipeline.autoedit(str(path))
    clips = proj["clips"]
    durs = [c["out"] - c["in"] for c in clips]
    assert clips and proj["music"]["id"] == settings["musicId"]
    if style_id == "upbeat":
        assert all("transition" not in c for c in clips)
        assert max(durs) <= settings["maxClip"] + 0.4  # pacing, plus a beat-sync nudge
        assert len(clips) >= 4
    else:  # film look: hard cuts on the bar, letterbox and grain, no pop-ups
        assert all("transition" not in c for c in clips)
        assert min(durs) >= settings["minClip"] - 1.0
        assert settings["graphics"] == "film" and settings["letterbox"] and settings["grain"]
        assert not any(g["type"] == "pop" for g in proj.get("graphics") or [])
    out = str(work / "out.mp4")
    render.render(project_mod.load(str(path)), out, quality="preview")
    assert _duration(out) == pytest.approx(project_mod.timeline_duration(proj), abs=0.15)
