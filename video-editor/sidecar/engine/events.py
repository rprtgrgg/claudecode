"""JSON-lines protocol between the engine and the desktop shell.

Every line the engine writes to stdout is one JSON object with a "type":
  {"type": "progress", "stage": "scenes", "pct": 0.42, "message": "..."}
  {"type": "log", "level": "info"|"warn", "message": "..."}
  {"type": "result", "data": {...}}          (exactly one, on success)
  {"type": "error", "message": "...", "detail": "..."}   (on failure; exit code 1)
Anything else (library chatter) goes to stderr.
"""

from __future__ import annotations

import json
import sys
import threading

_lock = threading.Lock()
_out = sys.stdout


def redirect_stdout_to_stderr() -> None:
    """Keep stdout clean for the protocol: stray prints from libraries go to stderr."""
    global _out
    _out = sys.stdout
    sys.stdout = sys.stderr


def emit(kind: str, **data) -> None:
    line = json.dumps({"type": kind, **data}, ensure_ascii=False)
    with _lock:
        _out.write(line + "\n")
        _out.flush()


def progress(stage: str, pct: float | None = None, message: str = "") -> None:
    if pct is not None:
        pct = max(0.0, min(1.0, float(pct)))
    emit("progress", stage=stage, pct=pct, message=message)


def log(message: str, level: str = "info") -> None:
    emit("log", level=level, message=message)


def warn(message: str) -> None:
    log(message, level="warn")


def result(data) -> None:
    emit("result", data=data)


def error(message: str, detail: str = "") -> None:
    emit("error", message=message, detail=detail)
