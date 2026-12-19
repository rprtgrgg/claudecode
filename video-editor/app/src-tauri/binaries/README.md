# FFmpeg sidecar binaries (not committed)

Tauri bundles `ffmpeg-<target-triple>` and `ffprobe-<target-triple>` from here as separate
executables. Release builds must use an **LGPL** FFmpeg build (no `--enable-gpl`, no
`--enable-nonfree`). Fetch them with:

    python ../../scripts/fetch_ffmpeg.py            # LGPL build for this platform
    python ../../scripts/fetch_ffmpeg.py --dev-system   # dev only: copy the system ffmpeg

`scripts/license_check.py` refuses to pass if a GPL/nonfree FFmpeg is in this folder.
