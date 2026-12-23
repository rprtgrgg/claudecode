"""Integration: real FFmpeg, real PySceneDetect, real librosa. No network needed."""

import json
import os
import shutil
import subprocess

import pytest

from conftest import make_clip, needs_ffmpeg
from engine import ffmpeg, pipeline, project as project_mod, render

ASSETS = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "..", "assets"))


@pytest.fixture()
def workspace(tmp_path, monkeypatch):
    # Awkward characters on purpose: spaces, a quote and a colon (POSIX only) in paths
    # that end up inside the FFmpeg filtergraph.
    odd = "odd dir's" + ("" if os.name == "nt" else ":x")
    assets = tmp_path / odd / "assets"
    shutil.copytree(ASSETS, assets)
    monkeypatch.setenv("AIVE_ASSETS", str(assets))
    monkeypatch.setenv("AIVE_WHISPER_OFFLINE", "1")  # never download models in tests
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    media = tmp_path / odd
    a = make_clip(str(media / "a clip.mp4"), 9.0, ["red", "green", "blue"], [(1.0, 2.5), (3.5, 5.5), (6.5, 8.5)])
    b = make_clip(str(media / "b.mp4"), 4.0, ["gray"], [(0.5, 3.5)])
    proj = {
        "version": 1, "id": "t", "name": "t",
        "sources": [{"id": "s1", "path": a, "name": "a clip.mp4"}, {"id": "s2", "path": b, "name": "b.mp4"}],
        "settings": {"targetDuration": 8, "colorPreset": "warm", "musicId": "placeholder-upbeat", "width": 640, "height": 360},
        "clips": [],
    }
    path = tmp_path / "project.json"
    path.write_text(json.dumps(proj))
    return path


def _duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path],
                         capture_output=True, text=True, check=True).stdout
    return float(json.loads(out)["format"]["duration"])


@needs_ffmpeg
def test_autoedit_then_render(workspace, tmp_path):
    proj = pipeline.autoedit(str(workspace))
    a = proj["analysis"]["s1"]
    assert [round(c) for c in a["scenes"]] == [3, 6]
    # Nobody talks in these test clips, so quiet stretches aren't dead air: all of it stays in play.
    assert a["speech"] == "none" and a["keep"] == [[0.0, pytest.approx(a["keep"][0][1])]]
    assert a["keep"][0][1] > 8
    assert proj["draft"]["picker"] == "heuristic"
    assert proj["clips"], "draft should not be empty"
    assert proj["music"]["bpm"] == pytest.approx(120, abs=5)
    total = project_mod.timeline_duration(proj)
    assert total <= 8 * 1.1 + 0.4  # target + 10% + beat-sync nudges

    # Re-running uses the cache and gives the same timeline.
    again = pipeline.autoedit(str(workspace))
    assert again["clips"] == proj["clips"]

    out = tmp_path / "out dir" / "final.mp4"
    out.parent.mkdir()
    res = render.render(project_mod.load(str(workspace)), str(out), quality="preview")
    assert os.path.getsize(out) > 0
    assert _duration(str(out)) == pytest.approx(total, abs=0.15)
    assert res["encoder"] == ffmpeg.pick_video_encoder()


@needs_ffmpeg
def test_render_without_music_or_lut(workspace, tmp_path):
    proj = project_mod.load(str(workspace))
    proj["sources"][0].update(ffmpeg.probe(proj["sources"][0]["path"]))
    proj["clips"] = [{"id": "c", "sourceId": "s1", "in": 1.0, "out": 2.0, "label": "", "reason": ""}]
    proj["settings"]["colorPreset"] = None
    out = tmp_path / "plain.mp4"
    render.render(proj, str(out), quality="preview")
    assert _duration(str(out)) == pytest.approx(1.0, abs=0.1)


def test_build_info_flags_gpl(monkeypatch):
    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed")
    info = ffmpeg.build_info()
    assert info.shippable == (not info.gpl and not info.nonfree)


@needs_ffmpeg
def test_autoedit_survives_beat_detection_failure(workspace, tmp_path, monkeypatch):
    # Seen in a Windows build: librosa failed to import inside the packaged engine.
    from engine import beats

    def broken(*a, **kw):
        raise ModuleNotFoundError("No module named 'librosa.util.example_data'")
    monkeypatch.setattr(beats, "analyze", broken)
    proj = pipeline.autoedit(str(workspace))
    assert proj["clips"], "draft should still be built"
    assert proj["music"]["beats"] == [] and proj["music"]["duration"] > 0
    out = tmp_path / "nobeat.mp4"
    render.render(project_mod.load(str(workspace)), str(out), quality="preview")
    assert os.path.getsize(out) > 0


@needs_ffmpeg
def test_speech_failure_is_reported_and_retried_next_run(workspace, monkeypatch):
    # A real PC with no internet: the speech model cannot download. The edit still works,
    # but the summary says so plainly, and the next run tries again (no stale cache).
    from engine import transcribe
    calls = []

    def blocked(*a, **kw):
        calls.append(1)
        raise transcribe.TranscriptionUnavailable("Could not download the speech model (test: no internet).")
    monkeypatch.setattr(transcribe, "transcribe", blocked)
    proj = pipeline.autoedit(str(workspace))
    lines = proj["draft"]["summary"]["lines"]
    assert proj["clips"]
    assert proj["analysis"]["s1"]["speech"] == "failed"
    assert any(l.startswith("Problem: speech recognition failed for a clip.mp4") for l in lines), lines
    first = len(calls)
    monkeypatch.setattr(transcribe, "transcribe", lambda *a, **kw: calls.append(1) or {"segments": [], "language": "en"})
    again = pipeline.autoedit(str(workspace))
    assert len(calls) > first, "a failed transcription must not be reused from the cache"
    assert again["analysis"]["s1"]["speech"] == "none"
    assert not any(l.startswith("Problem") for l in again["draft"]["summary"]["lines"])


@needs_ffmpeg
def test_summary_and_sound_levelling(workspace, monkeypatch):
    from engine import transcribe
    monkeypatch.setattr(transcribe, "transcribe", lambda *a, **kw: {"segments": [], "language": "en"})
    proj = pipeline.autoedit(str(workspace))
    s = proj["draft"]["summary"]
    assert s["lines"][0].startswith("Cut ") and "Sound levelled on export." in s["lines"]
    assert s["counts"]["clips"] == len(proj["clips"]) and s["counts"]["picker"] == "heuristic"
    args, graph, _ = render.build_command(proj, "out.mp4")
    assert "loudnorm=I=-16" in graph
    proj["settings"]["levelAudio"] = False
    assert "loudnorm" not in render.build_command(proj, "out.mp4")[1]
