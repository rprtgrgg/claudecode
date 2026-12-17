"""Speech to text with faster-whisper (MIT; Whisper weights MIT).

Audio is decoded by FFmpeg to 16 kHz mono float32 and passed as a numpy array, so
faster-whisper never needs PyAV (see shims/README.md).
"""

from __future__ import annotations

import os
from typing import Callable

import numpy as np

SAMPLE_RATE = 16000


class TranscriptionUnavailable(RuntimeError):
    pass


_model_cache: dict[tuple[str, str], object] = {}


def _load_model(name: str):
    models_dir = os.environ.get("AIVE_MODELS_DIR") or None
    offline = os.environ.get("AIVE_WHISPER_OFFLINE") == "1"
    key = (name, models_dir or "")
    if key in _model_cache:
        return _model_cache[key]
    try:
        from faster_whisper import WhisperModel
    except Exception as exc:  # pragma: no cover - packaging problem
        raise TranscriptionUnavailable(f"faster-whisper is not installed: {exc}") from exc
    try:
        model = WhisperModel(
            name,
            device="auto",
            compute_type="int8",
            download_root=os.path.join(models_dir, "whisper") if models_dir else None,
            local_files_only=offline,
        )
    except Exception as exc:
        raise TranscriptionUnavailable(
            f"Could not load the '{name}' speech model ({type(exc).__name__}: {str(exc)[:200]}). "
            "It downloads on first use; check the internet connection or bundle the model."
        ) from exc
    _model_cache[key] = model
    return model


def transcribe(
    samples: np.ndarray,
    model_name: str = "base",
    language: str | None = None,
    on_progress: Callable[[float], None] | None = None,
) -> dict:
    """Return {"language": str, "segments": [{start, end, text, words: [{start, end, word}]}]}."""
    model = _load_model(model_name)
    duration = samples.size / SAMPLE_RATE
    segments_iter, info = model.transcribe(
        samples.astype(np.float32),
        language=language,
        vad_filter=True,
        word_timestamps=True,
        condition_on_previous_text=False,
    )
    segments = []
    for seg in segments_iter:
        words = [
            {"start": round(w.start, 3), "end": round(w.end, 3), "word": w.word}
            for w in (seg.words or [])
        ]
        segments.append({
            "start": round(seg.start, 3),
            "end": round(seg.end, 3),
            "text": seg.text.strip(),
            "words": words,
        })
        if on_progress and duration > 0:
            on_progress(seg.end / duration)
    return {"language": getattr(info, "language", language), "segments": segments}
