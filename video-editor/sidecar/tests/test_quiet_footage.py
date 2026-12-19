"""Holiday clips with no talking (a dog on the beach, filmed upright on a phone)."""

import subprocess
from types import SimpleNamespace

import numpy as np
import pytest

from conftest import needs_ffmpeg
from engine import candidates, ffmpeg, picker, render, timeline, transcribe, visual, zoom


# ----------------------------------------------------------------------------- picture

def _vis(seconds: int, motion: list[float] | None = None, bars=(0.0, 0.0, 0.0, 0.0)) -> dict:
    n = seconds * 4
    motion = motion or [0.05] * n
    thumbs = [[(i * 37 + k * 11) % 255 for k in range(64)] for i in range(seconds)]
    return {"fps": 4.0, "motion": motion, "sharp": [0.6] * n, "thumbs": thumbs, "bars": [list(bars)] * seconds}


def test_box_cuts_burned_in_bars():
    vis = _vis(10, bars=(0.2, 0.2, 0.0, 0.0))
    x, y, w, h = visual.box(vis, 0, 10, 464, 832)
    assert x == 0 and w == 464
    assert 832 * 0.2 <= y <= 832 * 0.22 and y % 2 == 0 and h % 2 == 0
    assert y + h <= 832 * 0.8
    assert visual.box(_vis(10), 0, 10, 464, 832) is None
    assert visual.box(_vis(10, bars=(0.01, 0.01, 0, 0)), 0, 10, 464, 832) is None  # a hair: leave it


@needs_ffmpeg
def test_measure_finds_bars_in_real_video(tmp_path):
    path = str(tmp_path / "barred.mp4")
    subprocess.run([ffmpeg.ffmpeg_bin(), "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=240x240:d=3:r=15",
                    "-vf", "pad=240:420:0:90:black", "-pix_fmt", "yuv420p", path], check=True)
    vis = visual.measure(path, 240, 420)
    x, y, w, h = visual.box(vis, 0, 3, 240, 420)
    assert (x, w) == (0, 240)
    assert 88 <= y <= 96 and 228 <= h <= 242
    assert len(vis["motion"]) >= 10 and len(vis["thumbs"]) == 3


def test_looks_alike():
    a = {"thumb": [100.0] * 64, "motion": 0.05}
    assert visual.looks_alike(a, {"thumb": [103.0] * 64, "motion": 0.055})
    assert not visual.looks_alike(a, {"thumb": [140.0] * 64, "motion": 0.05})  # another picture
    assert not visual.looks_alike(a, {"thumb": [100.0] * 64, "motion": 0.2})   # same view, far livelier


def test_no_talk_footage_is_cut_into_broll_pieces_with_a_look():
    src = {"id": "s1", "name": "VID-20261219-WA0001.mp4", "duration": 30.0}
    levels = np.full(30 * 30, 0.3)
    vis = _vis(30)
    cands = candidates.build(src, [(0.0, 30.0)], [], [], levels, 30.0, 1.0, 10.0, visual=vis)
    assert all(2.0 - 1e-6 <= c["duration"] <= 4.5 + 1e-6 for c in cands)
    assert all(c.get("look") for c in cands)


def test_picker_takes_lively_moments_and_spreads_them_out():
    src = {"id": "s1", "name": "beach.mp4", "duration": 40.0}
    motion = [0.01] * (20 * 4) + [0.12] * (20 * 4)  # the dog starts running at 20 s
    vis = _vis(40, motion=motion)
    cands = candidates.build(src, [(0.0, 40.0)], [], [], np.full(40 * 30, 0.3), 30.0, 1.0, 10.0, visual=vis)
    got = picker.pick_heuristic(cands, 9.0, {"speech": 1, "energy": 0.4, "visual": 0.4, "maxPerShot": 99})
    pieces = [c for u in got["units"] for c in u] if "units" in got else [
        next(c for c in cands if c["id"] == p["id"]) for p in got["clips"]]
    assert pieces and all(c["start"] >= 19.9 for c in pieces)  # the lively part, not the still start
    ordered = sorted(pieces, key=lambda c: c["start"])
    touching = sum(1 for a, b in zip(ordered, ordered[1:]) if abs(b["start"] - a["end"]) < 0.05)
    assert touching < len(ordered) - 1  # not one stretch played through in slices


# ----------------------------------------------------------------------------- speech

def _seg(text, logprob=-0.3, nsp=0.1, cr=1.2, probs=(0.9, 0.9, 0.9)):
    words = [SimpleNamespace(probability=p) for p in probs]
    return SimpleNamespace(text=text, avg_logprob=logprob, no_speech_prob=nsp, compression_ratio=cr, words=words)


def test_words_made_up_from_wind_and_waves_are_dropped():
    assert not transcribe.heard_in_noise(_seg("Look at him go"))
    assert transcribe.heard_in_noise(_seg("ization for vacation", logprob=-2.5, probs=(0.01, 0.06)))
    assert transcribe.heard_in_noise(_seg("here, here, here"))  # stuck in a loop
    assert transcribe.heard_in_noise(_seg("ok", logprob=-1.2, probs=(0.3,)))
    # An unsure guess at the language plus low confidence: noise.
    assert transcribe.heard_in_noise(_seg("one day", logprob=-0.9, probs=(0.7, 0.7)), unsure_language=True)
    assert not transcribe.heard_in_noise(_seg("Oh yes, so far", logprob=-0.5, probs=(0.95, 0.9)), unsure_language=True)


# ----------------------------------------------------------------------------- timeline

def test_beat_sync_never_shows_the_same_moment_twice():
    sources = {"s": {"duration": 60.0}}
    clips = [
        {"sourceId": "s", "in": 30.0, "out": 32.0},
        {"sourceId": "s", "in": 32.2, "out": 36.0},
    ]
    out = timeline.beat_sync(clips, sources, [2.5, 6.0], tolerance=0.6)
    assert out[0]["out"] <= 32.2 + 1e-6  # stretched to the beat, but not into the next clip


def test_no_zoom_where_a_shot_simply_carries_on():
    sources = {"s": {"hasVideo": True, "width": 1080, "height": 1920}}
    clips = [
        {"sourceId": "s", "in": 0.0, "out": 4.0},
        {"sourceId": "s", "in": 4.0, "out": 8.0},
        {"sourceId": "s", "in": 20.0, "out": 24.0},
    ]
    out = zoom.plan(clips, sources, "punchy", find_focus=lambda src, t: (0.5, 0.5))
    assert "zoom" not in out[0] and "zoom" not in out[1]  # no snap back at the join
    assert out[2].get("zoom")


# ----------------------------------------------------------------------------- export

def test_burned_in_bars_are_cropped_before_framing():
    src = {"width": 464, "height": 832}
    lines, _ = render.frame_filter(0, src, {"mode": "blur", "box": [0, 178, 464, 474]}, 1080, 1920)
    assert "crop=464:474:0:178," in lines[0]
    sources = {"s": {"id": "s", "hasVideo": True, "width": 464, "height": 832}}
    clips = [{"sourceId": "s", "in": 0.0, "out": 3.0}]
    framed = zoom.framing(clips, sources, 1080, 1920, find_face_at=lambda s, t: None,
                          find_box=lambda s, a, b: [0, 178, 464, 474])
    assert framed[0]["frame"]["box"] == [0, 178, 464, 474]
    assert framed[0]["frame"]["mode"] == "blur"  # a near-square picture in a tall frame


def test_nearly_same_shape_fills_without_thin_bars():
    src = {"width": 464, "height": 832}  # 0.558 vs 0.5625
    lines, _ = render.frame_filter(0, src, None, 1080, 1920)
    assert "pad=" not in lines[0] and "crop=1080:1920" in lines[0]


def test_small_phone_footage_gets_a_sensible_bitrate():
    args = ffmpeg.video_encoder_args("libx264", 1080, "high", upscaled=True)
    assert args[args.index("-maxrate") + 1] == "7.5M"
    full = ffmpeg.video_encoder_args("libx264", 1080, "high")
    assert full[full.index("-maxrate") + 1] == "15M"
    assert render._upscaled([{"sourceId": "s", "in": 0, "out": 10}], {"s": {"width": 464, "height": 832}}, 1080, 1920)
    assert not render._upscaled([{"sourceId": "s", "in": 0, "out": 10}], {"s": {"width": 1080, "height": 1920}}, 1080, 1920)
