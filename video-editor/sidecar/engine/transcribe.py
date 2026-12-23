"""Speech to text with faster-whisper (MIT; Whisper weights MIT).

Audio is decoded by FFmpeg to 16 kHz mono float32 and passed as a numpy array, so
faster-whisper never needs PyAV (see shims/README.md).
"""

from __future__ import annotations

import os
import re
from typing import Callable

import numpy as np

SAMPLE_RATE = 16000


class TranscriptionUnavailable(RuntimeError):
    pass


_model_cache: dict[tuple[str, str, str], object] = {}

# The app does not ship NVIDIA's CUDA libraries, so the GPU is used only when the
# user's own install provides them. Any CUDA failure falls back to the CPU.
_CUDA_LIBS = {"win32": ["cublas64_12.dll", "cudnn64_9.dll"], "linux": ["libcublas.so.12"]}
_gpu_failed = False


def _cuda_usable() -> bool:
    """True only if a CUDA device exists and cuBLAS (+ cuDNN on Windows) can be loaded."""
    try:
        import ctranslate2
        if ctranslate2.get_cuda_device_count() <= 0:
            return False
    except Exception:
        return False
    import ctypes
    import sys
    for lib in _CUDA_LIBS.get(sys.platform, []):
        try:
            ctypes.CDLL(lib)
        except OSError:
            return False
    return sys.platform in _CUDA_LIBS


def _device() -> str:
    """Speech recognition runs on the CPU. The app ships no CUDA libraries, so the GPU is
    never touched unless AIVE_WHISPER_DEVICE is set: "cuda" forces it, "auto" uses it
    only if CUDA really loads. Any GPU failure still falls back to the CPU."""
    if _gpu_failed:
        return "cpu"
    want = (os.environ.get("AIVE_WHISPER_DEVICE") or "cpu").lower()
    if want == "cuda":
        return "cuda"
    if want == "auto":
        return "cuda" if _cuda_usable() else "cpu"
    return "cpu"


def _is_gpu_error(exc: BaseException) -> bool:
    text = f"{type(exc).__name__} {exc}".lower()
    return any(k in text for k in ("cuda", "cublas", "cudnn", "gpu", "nvidia"))


def _load_model(name: str, device: str | None = None):
    from . import paths
    models_dir = paths.plain(os.environ.get("AIVE_MODELS_DIR")) or None
    offline = os.environ.get("AIVE_WHISPER_OFFLINE") == "1"
    device = device or _device()
    key = (name, models_dir or "", device)
    if key in _model_cache:
        return _model_cache[key]
    try:
        from faster_whisper import WhisperModel
    except Exception as exc:  # pragma: no cover - packaging problem
        raise TranscriptionUnavailable(f"faster-whisper is not installed: {exc}") from exc
    local = local_model(name, models_dir)
    try:
        model = WhisperModel(
            local or name,
            device=device,
            compute_type="int8",
            download_root=None if local else (os.path.join(models_dir, "whisper") if models_dir else None),
            local_files_only=offline or bool(local),
        )
    except Exception as exc:
        if device != "cpu" and _is_gpu_error(exc):
            return _fall_back_to_cpu(name, exc)
        spare = next((m for m in FALLBACKS if m != name and local_model(m, models_dir)), None)
        if spare and (not local or name not in FALLBACKS):
            # The chosen model isn't in the app and couldn't be downloaded, or wouldn't load (too
            # little memory on an old PC): use the smaller one that ships.
            from . import events
            why = "could not be loaded" if local else "could not be downloaded"
            events.log(f"The '{name}' speech model {why}, so the built-in '{spare}' model was used.")
            model = _load_model(spare, device)
            _model_cache[key] = model
            return model
        raise TranscriptionUnavailable(
            f"The speech model for captions is missing (looked for '{name}' in the app's models folder and "
            f"could not download it: {type(exc).__name__}: {str(exc)[:160]}). Reinstall the app, or connect "
            "to the internet once so it can download, then run Auto-edit again."
        ) from exc
    _model_cache[key] = model
    return model


MODEL_FILES = ("model.bin", "config.json", "tokenizer.json")
DEFAULT_MODEL = "large-v3-turbo"  # 94% of words right on Tagalog/English test speech (base: 55%)
FALLBACKS = ("base", "small", "tiny")  # smaller models that may ship, in order of preference


def local_model(name: str, models_dir: str | None = None) -> str | None:
    """Folder of a speech model that is already on this computer: one the user put in the app's
    models folder, or the one that ships inside the app (assets/models/whisper-<name>)."""
    from . import assets
    for root in (models_dir, os.path.join(assets.assets_dir(), "models")):
        if not root:
            continue
        folder = os.path.join(root, f"whisper-{name}")
        if all(os.path.isfile(os.path.join(folder, f)) for f in MODEL_FILES):
            return folder
    return None


def _fall_back_to_cpu(name: str, exc: BaseException):
    global _gpu_failed
    _gpu_failed = True
    from . import events
    # An info log, not a warning: nothing is wrong from the user's point of view.
    events.log(f"Speech recognition switched to the processor (CPU); the GPU was unavailable: {str(exc)[:160]}")
    return _load_model(name, "cpu")


def voice_ranges(samples: np.ndarray) -> list[list[float]] | None:
    """Where someone is talking, in seconds, from the voice detector that ships inside
    faster-whisper (Silero VAD; no download, works without the speech model). None if unavailable."""
    if samples.size < SAMPLE_RATE // 4:
        return [] if samples.size else None
    try:
        from faster_whisper.vad import VadOptions, get_speech_timestamps
        found = get_speech_timestamps(samples.astype(np.float32), VadOptions(
            threshold=0.5, min_speech_duration_ms=120, min_silence_duration_ms=250, speech_pad_ms=80))
    except Exception:
        return None
    return [[round(t["start"] / SAMPLE_RATE, 3), round(t["end"] / SAMPLE_RATE, 3)] for t in found]


def heard_in_noise(seg, unsure_language: bool = False) -> bool:
    """True for a segment the speech model most likely made up from wind, waves or music.

    Whisper invents words in noise; the giveaways are low confidence in its own words,
    a high "no speech" score, repetitive text, or an unsure guess at the language."""
    probs = [getattr(w, "probability", 1.0) for w in (getattr(seg, "words", None) or [])]
    word_conf = sum(probs) / len(probs) if probs else 1.0
    logprob = getattr(seg, "avg_logprob", 0.0)
    if getattr(seg, "compression_ratio", 1.0) > 2.4:
        return True
    if logprob < -1.0 and word_conf < 0.5 or logprob < -1.5:
        return True
    if getattr(seg, "no_speech_prob", 0.0) > 0.6 and logprob < -0.7:
        return True
    parts = [x for x in re.split(r"[\s,.!?;:，。！？、]+", (getattr(seg, "text", "") or "").lower()) if x]
    if len(parts) >= 3 and len(set(parts)) == 1:
        return True  # "here, here, here": the model stuck in a loop
    return unsure_language and (word_conf < 0.6 or logprob < -0.8)


# The caption language setting -> what the speech model is told.
# Taglish (Tagalog and English in one sentence): decoding as Tagalog keeps the English words in
# English ("conflict", "schedule") while a guessed "English" turns the Tagalog into nonsense.
CAPTION_LANGUAGES = {"auto": None, "en": "en", "tl": "tl", "taglish": "tl"}
TAGLISH_PROMPT = None  # set from the accuracy test (see docs/speech-accuracy.md)


def speech_language(caption_language: str | None, language: str | None = None) -> tuple[str | None, str | None]:
    """(language code or None to detect, initial prompt or None) for a caption language setting."""
    mode = caption_language if caption_language in CAPTION_LANGUAGES else "auto"
    if mode == "auto":
        return language or None, None
    return CAPTION_LANGUAGES[mode], (TAGLISH_PROMPT if mode == "taglish" else None)


def taglish_guess(info) -> bool:
    """Auto-detect picked another language while Tagalog is a close second: read it as Tagalog."""
    found = getattr(info, "language", None)
    if found in ("tl", None):
        return False
    tl = dict(getattr(info, "all_language_probs", None) or []).get("tl", 0.0)
    # "English" with a fair chance of Tagalog is Taglish: decoded as English, the Tagalog parts
    # come out translated or garbled; decoded as Tagalog, English words stay English (tested).
    return tl >= (0.2 if found == "en" else 0.1)


def _run(model, samples: np.ndarray, language, on_progress, duration: float, prompt: str | None = None) -> dict:
    segments_iter, info = model.transcribe(
        samples,
        language=language,
        vad_filter=True,
        word_timestamps=True,
        condition_on_previous_text=False,
        initial_prompt=prompt or None,
    )
    if language is None and taglish_guess(info):
        # Mixed Tagalog/English is sometimes taken for a neighbour language (Malay, Indonesian...):
        # decode it as Tagalog, which also keeps the English words in English. Nothing has been
        # decoded yet (segments are lazy), so this costs nothing.
        language = "tl"
        segments_iter, info = model.transcribe(
            samples, language="tl", vad_filter=True, word_timestamps=True,
            condition_on_previous_text=False, initial_prompt=prompt or None)
    segments = []
    unsure_language = language is None and getattr(info, "language_probability", 1.0) < 0.5
    for seg in segments_iter:  # decoding happens lazily here, so GPU errors surface here too
        if on_progress and duration > 0:
            on_progress(seg.end / duration)
        if heard_in_noise(seg, unsure_language):
            continue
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
    return {"language": getattr(info, "language", language), "segments": segments}


def transcribe(
    samples: np.ndarray,
    model_name: str = "base",
    language: str | None = None,
    on_progress: Callable[[float], None] | None = None,
    caption_language: str | None = None,
) -> dict:
    """Return {"language": str, "segments": [{start, end, text, words: [{start, end, word}]}]}."""
    language, prompt = speech_language(caption_language, language)
    model = _load_model(model_name)
    duration = samples.size / SAMPLE_RATE
    audio = samples.astype(np.float32)
    try:
        return _run(model, audio, language, on_progress, duration, prompt)
    except TranscriptionUnavailable:
        raise
    except Exception as exc:
        if _is_gpu_error(exc) and not _gpu_failed:
            model = _fall_back_to_cpu(model_name, exc)
            try:
                return _run(model, audio, language, on_progress, duration, prompt)
            except Exception as exc2:
                exc = exc2
        # Never let speech recognition sink the whole auto-edit.
        raise TranscriptionUnavailable(
            f"Speech recognition failed ({type(exc).__name__}: {str(exc)[:200]})."
        ) from exc
