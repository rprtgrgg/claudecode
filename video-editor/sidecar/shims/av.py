"""Stand-in for PyAV (wheels bundle GPL x264/x265), which this app does not ship.
See shims/README.md. faster-whisper only uses PyAV to decode files; the engine passes
it 16 kHz numpy audio decoded by the separate FFmpeg binary instead.

`import av` succeeds (faster-whisper imports it unconditionally), but touching anything
inside raises an ImportError subclass, so libraries that probe for PyAV optionally
(PySceneDetect's PyAV backend) treat it as not installed.
"""

__version__ = "0.0+aive-shim"


class PyAVNotShipped(ImportError):
    pass


def __getattr__(name):
    if name.startswith("__"):
        raise AttributeError(name)
    raise PyAVNotShipped(
        f"PyAV ('av.{name}') is not available in this build. Pass numpy audio decoded "
        "by engine.ffmpeg.decode_audio to faster-whisper instead of a file path."
    )
