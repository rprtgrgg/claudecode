"""Stand-in for python-soundfile (bundles LGPL libsndfile), which this app does not ship.
See shims/README.md."""

__version__ = "0.0+aive-shim"
__libsndfile_version__ = "none"
_MSG = (
    "soundfile is not available in this build. Decode audio with FFmpeg "
    "(engine.ffmpeg.decode_audio) and pass numpy arrays to librosa."
)


class SoundFileRuntimeError(RuntimeError):
    pass


LibsndfileError = SoundFileRuntimeError


def _unavailable(*_args, **_kwargs):
    raise SoundFileRuntimeError(_MSG)


read = write = info = blocks = available_formats = available_subtypes = _unavailable


class SoundFile:  # noqa: D101
    def __init__(self, *_args, **_kwargs):
        raise SoundFileRuntimeError(_MSG)
