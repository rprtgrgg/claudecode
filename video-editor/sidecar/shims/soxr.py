"""Stand-in for python-soxr (LGPL-2.1), which this app does not ship. See shims/README.md."""

__version__ = "0.0+aive-shim"
_MSG = (
    "soxr resampling is not available in this build. Decode audio at the target "
    "sample rate with FFmpeg (engine.ffmpeg.decode_audio) before calling librosa."
)


def resample(*_args, **_kwargs):
    raise RuntimeError(_MSG)


class ResampleStream:  # noqa: D101
    def __init__(self, *_args, **_kwargs):
        raise RuntimeError(_MSG)
