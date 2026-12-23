"""Beat detection must work without numba's JIT, as in the packaged (Nuitka) engine."""
import pytest

from conftest import needs_ffmpeg
from engine import assets, beats


@pytest.fixture
def no_numba_jit(monkeypatch):
    import numba.core.compiler as compiler
    from numba.core.errors import NumbaNotImplementedError

    def blocked(*a, **kw):
        raise NumbaNotImplementedError("numba JIT unavailable (simulated packaged engine)")
    monkeypatch.setattr(compiler, "compile_extra", blocked)


@needs_ffmpeg
@pytest.mark.parametrize("hint", [True, False])
def test_bundled_music_beats_without_numba(no_numba_jit, hint):
    expected = {"placeholder-upbeat": 120, "placeholder-chill": 90, "placeholder-cinematic": 72, "placeholder-bright": 104}
    for track in assets.manifest()["music"]:
        info = beats.analyze(track["path"], None, track.get("bpm") if hint else None)
        assert info["bpm"] == pytest.approx(expected[track["id"]], abs=3), track["id"]
        period = 60.0 / info["bpm"]
        # Beats cover the whole track at a steady spacing.
        assert info["beats"][0] < 2 * period
        assert info["beats"][-1] > info["duration"] - 2 * period
        gaps = [b - a for a, b in zip(info["beats"], info["beats"][1:])]
        assert all(0.8 * period < g < 1.2 * period for g in gaps), track["id"]


def test_silence_has_no_beats():
    import numpy as np
    assert beats.estimate_tempo(np.zeros(500), 43.0) == 0.0
    assert beats.track_beats(np.zeros(500), 43.0, 120.0).size == 0
