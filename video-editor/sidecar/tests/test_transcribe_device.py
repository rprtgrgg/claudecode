"""Speech recognition must work on PCs without NVIDIA's CUDA libraries (falls back to CPU)."""
from __future__ import annotations

import sys
import types

import numpy as np
import pytest

from engine import transcribe

CUBLAS_ERROR = "Library cublas64_12.dll is not found or cannot be loaded"


class FakeSeg:
    start, end, text, words = 0.0, 1.0, " Hello from the test presenter.", []


def make_fake_model(fail_on_cuda_load=False):
    devices = []

    class FakeWhisperModel:
        def __init__(self, name, device, **kw):
            devices.append(device)
            if device == "cuda" and fail_on_cuda_load:
                raise RuntimeError("CUDA failed with error no CUDA-capable device is detected")
            self.device = device

        def transcribe(self, samples, **kw):
            def gen():
                if self.device == "cuda":  # like ctranslate2: fails lazily, on first decode
                    raise RuntimeError(CUBLAS_ERROR)
                yield FakeSeg()
            return gen(), types.SimpleNamespace(language="en")

    return FakeWhisperModel, devices


@pytest.fixture
def fake_whisper(monkeypatch):
    def install(**kw):
        cls, devices = make_fake_model(**kw)
        monkeypatch.setitem(sys.modules, "faster_whisper", types.SimpleNamespace(WhisperModel=cls))
        monkeypatch.setattr(transcribe, "_model_cache", {})
        monkeypatch.setattr(transcribe, "_gpu_failed", False)
        return devices
    return install


AUDIO = np.zeros(16000, np.float32)


def test_default_is_cpu_and_never_probes_cuda(fake_whisper, monkeypatch):
    # The shipped app must never touch CUDA, even on a PC with an NVIDIA card.
    devices = fake_whisper()
    monkeypatch.delenv("AIVE_WHISPER_DEVICE", raising=False)

    def probe():
        raise AssertionError("CUDA was probed by default")
    monkeypatch.setattr(transcribe, "_cuda_usable", probe)
    out = transcribe.transcribe(AUDIO)
    assert devices == ["cpu"]
    assert out["segments"][0]["text"] == "Hello from the test presenter."


def test_auto_uses_cpu_when_cuda_libraries_missing(fake_whisper, monkeypatch):
    devices = fake_whisper()
    monkeypatch.setenv("AIVE_WHISPER_DEVICE", "auto")
    monkeypatch.setattr(transcribe, "_cuda_usable", lambda: False)
    transcribe.transcribe(AUDIO)
    assert devices == ["cpu"]


def test_gpu_fallback_shows_no_warning(fake_whisper, monkeypatch):
    # Warnings become toasts in the app; a CPU fallback is not something to alarm users with.
    from engine import events
    fake_whisper()
    monkeypatch.setenv("AIVE_WHISPER_DEVICE", "cuda")
    logged = []
    monkeypatch.setattr(events, "warn", lambda m: pytest.fail(f"warning toast: {m}"))
    monkeypatch.setattr(events, "log", lambda m, level="info": logged.append(level))
    transcribe.transcribe(AUDIO)
    assert logged == ["info"]


def test_cublas_error_mid_transcription_retries_on_cpu(fake_whisper, monkeypatch):
    # Gregg's case: a GPU is detected, the model loads, decoding then can't find cuBLAS.
    devices = fake_whisper()
    monkeypatch.setenv("AIVE_WHISPER_DEVICE", "cuda")
    out = transcribe.transcribe(AUDIO)
    assert devices == ["cuda", "cpu"]
    assert out["segments"][0]["text"] == "Hello from the test presenter."
    # Later files go straight to the CPU.
    transcribe.transcribe(AUDIO)
    assert devices == ["cuda", "cpu"]


def test_cuda_load_failure_falls_back(fake_whisper, monkeypatch):
    devices = fake_whisper(fail_on_cuda_load=True)
    monkeypatch.setenv("AIVE_WHISPER_DEVICE", "cuda")
    transcribe.transcribe(AUDIO)
    assert devices == ["cuda", "cpu"]


def test_other_failures_become_transcription_unavailable(monkeypatch):
    class Broken:
        def __init__(self, *a, **kw):
            pass

        def transcribe(self, *a, **kw):
            def gen():
                raise ValueError("something unexpected")
                yield
            return gen(), None

    monkeypatch.setitem(sys.modules, "faster_whisper", types.SimpleNamespace(WhisperModel=Broken))
    monkeypatch.setattr(transcribe, "_model_cache", {})
    monkeypatch.setattr(transcribe, "_gpu_failed", False)
    monkeypatch.setenv("AIVE_WHISPER_DEVICE", "cpu")
    with pytest.raises(transcribe.TranscriptionUnavailable):
        transcribe.transcribe(AUDIO)


def test_cuda_usable_is_false_without_a_gpu():
    assert transcribe._cuda_usable() is False  # this build machine has no NVIDIA GPU
