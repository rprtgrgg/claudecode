"""Polish: tightened speech becomes jump cuts, zooms and captions render in the export."""
import json
import os
import subprocess

import numpy as np
import pytest

from conftest import needs_ffmpeg
from engine import captions, render, timeline, zoom


# ------------------------------------------------------------------ jump cuts + beat sync
def test_tightened_moment_becomes_jump_cuts_and_beat_sync_keeps_them():
    cands = [
        {"id": "a", "sourceId": "s", "sourceName": "test.mp4", "start": 0.0, "end": 4.0, "text": "Test presenter",
         "parts": [[0.0, 1.0], [1.6, 4.0]], "duration": 3.4},
        {"id": "b", "sourceId": "s", "sourceName": "test.mp4", "start": 6.0, "end": 9.0, "text": "", "duration": 3.0},
    ]
    clips = timeline.assemble({"clips": [{"id": "a"}, {"id": "b"}]}, cands, {"type": "dissolve", "duration": 0.5})
    assert [(c["in"], c["out"], c["group"]) for c in clips] == [(0.0, 1.0, 1), (1.6, 4.0, 1), (6.0, 9.0, 2)]
    assert "transition" not in clips[1] and clips[2]["transition"]["type"] == "dissolve"  # jump cuts are hard cuts
    synced = timeline.beat_sync(clips, {"s": {"duration": 20}}, [0.0, 1.2, 3.6, 6.3], every=1)
    assert synced[0]["out"] == 1.0          # inside the moment: untouched
    assert synced[1]["out"] != 4.0          # end of the moment: snapped to a beat
    assert round(synced[0]["out"] - synced[0]["in"] + synced[1]["out"] - synced[1]["in"], 3) == 3.6


# ------------------------------------------------------------------ zoom planning
def _clip(i, a, b, src="s", group=None):
    c = {"id": f"c{i}", "sourceId": src, "in": a, "out": b, "label": "", "reason": ""}
    if group is not None:
        c["group"] = group
    return c


def test_zoom_plan_punches_alternate_on_jump_cuts():
    clips = [_clip(1, 0, 3, group=1), _clip(2, 3.4, 5, group=1), _clip(3, 5.3, 8, group=1), _clip(4, 20, 23, "t")]
    srcs = {"s": {"path": "s.mp4"}, "t": {"path": "t.mp4"}}
    out = zoom.plan(clips, srcs, "subtle", find_focus=lambda src, t: (0.4, 0.3))
    kinds = [(c.get("zoom") or {}).get("type") for c in out]
    assert kinds == ["push", "punch", None, None]  # 1st new shot pushes; jump cuts alternate; 2nd new shot rests
    assert out[1]["zoom"] == {"type": "punch", "scale": 1.12, "x": 0.4, "y": 0.3}
    assert all("zoom" not in c for c in zoom.plan(out, srcs, "off"))


def test_focus_point_falls_back_to_centre_without_a_face(tmp_path):
    from conftest import make_clip
    path = make_clip(str(tmp_path / "plain.mp4"), 2.0, ["gray"], [])
    assert zoom.focus_point({"path": path, "width": 320, "height": 180}, 1.0) == (0.5, 0.5)


# ------------------------------------------------------------------ captions
def W(word, a, b):
    return {"word": word, "start": a, "end": b}


def test_caption_lines_follow_the_timeline():
    project = {
        "clips": [{"sourceId": "s", "in": 10.0, "out": 12.0}, {"sourceId": "s", "in": 2.0, "out": 3.0}],
        "analysis": {"s": {"transcript": [{"start": 0, "end": 30, "words": [
            W("Early", 2.1, 2.5), W("bit.", 2.5, 2.9), W("Hello", 10.1, 10.4), W("test", 10.5, 10.8),
            W("presenter", 10.85, 11.3), W("here.", 11.35, 11.8), W("Unused", 20, 21)]}]}},
    }
    words = captions.timeline_words(project)
    assert [w["word"] for w in words] == ["Hello", "test", "presenter", "here.", "Early", "bit."]
    assert words[0]["start"] == 0.1 and words[4]["start"] == pytest.approx(2.1)
    landscape = captions.cues(words, 1920, 1080)
    assert [" ".join(w["word"] for w in c["words"]) for c in landscape] == ["Hello test presenter here.", "Early bit."]
    vertical = captions.cues(words, 1080, 1920)
    assert [" ".join(w["word"] for w in c["words"]) for c in vertical] == ["Hello test", "presenter here.", "Early bit."]
    ass = captions.to_ass(vertical, 1080, 1920, "Arial")
    assert ass.count("Dialogue:") == 6 and "PlayResY: 1920" in ass and "Style: Caption,Arial," in ass


# ------------------------------------------------------------------ rendering
def _frame(path, t, w, h):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", path, "-frames:v", "1", "-f", "rawvideo",
                          "-pix_fmt", "gray", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw[: w * h], np.uint8).reshape(h, w)


@pytest.fixture
def strip_source(tmp_path):
    """Black 320x180 video with a white strip down the left edge, 3 s, test tone."""
    path = str(tmp_path / "strip.mp4")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=320x180:r=30:d=3",
                    "-f", "lavfi", "-i", "sine=f=330:r=48000:d=3", "-vf", "drawbox=x=0:y=0:w=24:h=180:color=white:t=fill",
                    "-c:v", "mpeg4", "-q:v", "2", "-c:a", "aac", "-shortest", path], check=True)
    return path


def _project(src_path, clips, **settings):
    return {
        "sources": [{"id": "s", "path": src_path, "duration": 3.0, "width": 320, "height": 180, "hasVideo": True, "hasAudio": True}],
        "clips": clips, "music": None,
        "settings": {"width": 320, "height": 180, "fps": 30, "colorPreset": None, "captions": False, **settings},
        "analysis": {},
    }


@needs_ffmpeg
def test_punch_in_crops_towards_the_focus_point(strip_source, tmp_path):
    def left_edge(zoom_spec):
        clip = {"id": "c", "sourceId": "s", "in": 0.0, "out": 2.0, "label": "", "reason": ""}
        if zoom_spec:
            clip["zoom"] = zoom_spec
        out = str(tmp_path / f"z{len(os.listdir(tmp_path))}.mp4")
        render.render(_project(strip_source, [clip]), out)
        return float(_frame(out, 1.0, 320, 180)[:, :8].mean())

    assert left_edge(None) > 200                                                        # strip visible
    assert left_edge({"type": "punch", "scale": 1.5, "x": 0.5, "y": 0.5}) < 40          # centre crop loses it
    assert left_edge({"type": "punch", "scale": 1.5, "x": 0.02, "y": 0.5}) > 200        # aimed at it: kept


@needs_ffmpeg
def test_push_in_grows_over_the_clip_and_keeps_length(strip_source, tmp_path):
    clip = {"id": "c", "sourceId": "s", "in": 0.0, "out": 2.5, "label": "", "reason": "",
            "zoom": {"type": "push", "scale": 1.3, "x": 0.5, "y": 0.5}}
    out = str(tmp_path / "push.mp4")
    res = render.render(_project(strip_source, [clip]), out)
    assert res["duration"] == 2.5
    # The strip is 24 px wide; as the frame zooms in it moves out of view.
    start, end = _frame(out, 0.05, 320, 180)[:, :8].mean(), _frame(out, 2.4, 320, 180)[:, :8].mean()
    assert start > 200 and end < 40


@needs_ffmpeg
def test_captions_are_burned_in(strip_source, tmp_path):
    clip = {"id": "c", "sourceId": "s", "in": 0.0, "out": 2.5, "label": "", "reason": ""}
    proj = _project(strip_source, [clip], captions=True)
    proj["analysis"] = {"s": {"transcript": [{"start": 0.2, "end": 2.0, "text": "Hello test presenter", "words": [
        W("Hello", 0.2, 0.6), W("test", 0.7, 1.0), W("presenter", 1.1, 2.0)]}]}}
    with_caps, without = str(tmp_path / "caps.mp4"), str(tmp_path / "nocaps.mp4")
    render.render(proj, with_caps)
    render.render({**proj, "settings": {**proj["settings"], "captions": False}}, without)
    bottom = slice(110, 175), slice(40, 300)  # lower middle, clear of the strip
    lit = int((_frame(with_caps, 1.5, 320, 180)[bottom] > 150).sum())
    dark = int((_frame(without, 1.5, 320, 180)[bottom] > 150).sum())
    assert dark == 0 and lit > 150


def test_face_finder_loads_and_ignores_frames_without_faces():
    import numpy as np
    assert zoom.face_detector() is not None, "YuNet model missing from engine/data"
    blank = np.full((180, 320, 3), 90, np.uint8)
    assert zoom.find_face(blank) is None


def test_punchy_zooms_push_on_every_new_shot():
    clips = [_clip(1, 0, 3, group=1), _clip(2, 3.4, 5, group=1), _clip(3, 20, 23, "t"), _clip(4, 40, 43, "u")]
    srcs = {k: {"path": f"{k}.mp4"} for k in "stu"}
    kinds = [(c.get("zoom") or {}).get("type") for c in zoom.plan(clips, srcs, "punchy", find_focus=lambda s, t: (0.5, 0.5))]
    assert kinds == ["push", "punch", "push", "push"]


# ------------------------------------------------------------------ title card
def test_title_text_prefers_typed_then_project_name_then_a_tidy_file_name():
    from engine import captions as cap
    base = {"settings": {}, "name": "Untitled edit", "sources": [{"name": "test-garden_tour.mp4"}]}
    assert cap.title_text(base) == "Test Garden Tour"
    assert cap.title_text({**base, "name": "Sample Street Market"}) == "Sample Street Market"
    assert cap.title_text({**base, "settings": {"titleText": "  My  Test Title "}}) == "My Test Title"
    assert cap.title_text({**base, "settings": {"titleCard": False}}) == ""
    for camera in ("IMG_1234.MOV", "Screen Recording 2026.mov"):
        assert cap.title_text({**base, "sources": [{"name": camera}]}) == "", camera
    # Camera / WhatsApp names with the filming date give a soft month-and-year title.
    for dated in ("PXL_20261201_123.mp4", "2026-12-01 10.30.mp4", "VID-20261201-WA0001.mp4",
                  "WhatsApp Video 2026-12-01 at 10.30.00.mp4"):
        assert cap.title_text({**base, "sources": [{"name": dated}]}) == "December 2026", dated


def test_title_card_is_in_the_subtitle_script():
    from engine import captions as cap
    ass = cap.to_ass([], 1920, 1080, "Arial", "Test Garden Tour", total=10.0)
    assert "Style: Title," in ass
    assert "Dialogue: 1,0:00:00.15,0:00:02.90,Title,,0,0,0,,{\\fad(250,400)}Test Garden Tour" in ass
