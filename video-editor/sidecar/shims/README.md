# Dependency shims

These tiny modules stand in for packages that our dependencies import but that we
deliberately do not ship, because their licences or bundled binaries break the
project rule (MIT/BSD/ISC/Apache-2.0/Unlicense only; LGPL FFmpeg kept as a separate binary).

| Shim | Real package | Why it is excluded | Who imports it |
|---|---|---|---|
| `soxr` | python-soxr | LGPL-2.1 | librosa (only for resampling) |
| `soundfile` | python-soundfile | wheels bundle libsndfile (LGPL-2.1) | librosa (only for file loading) |
| `av` | PyAV | wheels bundle libx264/libx265 (GPL) | faster-whisper (only for file decoding) |

The engine never calls those code paths: FFmpeg decodes every file to raw PCM at the
rate each library needs, and numpy arrays are passed in. If a code path is reached
anyway, the shim raises a clear error instead of silently loading excluded code.

`engine/__init__.py` puts this folder at the *end* of `sys.path`, so if a developer has the
real package installed it still wins; release builds never include the real ones
(`scripts/license_check.py` fails the build if they are present).
