"""Build the analysis engine as a standalone folder for the installer (Nuitka).

Output goes to app/src-tauri/resources/engine/, which tauri.conf.json bundles
as the "engine" resource. The app runs engine/engine(.exe) in release builds.

    .venv/bin/python -m pip install nuitka   # Apache-2.0 (compiled output is yours)
    .venv/bin/python scripts/build_engine.py

Needs a C compiler (MSVC on Windows, Xcode command line tools on macOS).
Build on each target OS: Nuitka does not cross-compile.

STATUS: written for v0.1 but not yet run end to end. Expect to add a few
--include-package-data / --include-module flags the first time it is run.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

SIDECAR = Path(__file__).resolve().parent.parent
OUT = SIDECAR.parent / "app" / "src-tauri" / "resources" / "engine"
BUILD = SIDECAR / "build-nuitka"


def main() -> int:
    if shutil.which("ffmpeg") is None:
        print("note: ffmpeg is not needed to build, only to run the tests", flush=True)

    entry = BUILD / "engine_main.py"
    BUILD.mkdir(exist_ok=True)
    # A plain import, not runpy: compiled modules have no bytecode for runpy to load.
    entry.write_text("import sys\nfrom engine.__main__ import main\nsys.exit(main())\n")

    cmd = [
        sys.executable, "-m", "nuitka",
        "--standalone",
        "--assume-yes-for-downloads",
        f"--output-dir={BUILD}",
        "--output-filename=engine",
        "--include-package=engine",
        # Stand-ins for the excluded LGPL/GPL packages (see shims/README.md).
        "--include-module=soxr", "--include-module=soundfile", "--include-module=av",
        "--include-package-data=librosa",
        # Loaded by name via importlib.resources, so Nuitka cannot see the import.
        "--include-package=librosa.util.example_data",
        "--include-package-data=faster_whisper",
        "--include-package-data=scenedetect",
        # Face finder for zooms (OpenCV 5 wheels no longer include it).
        "--include-data-dir=engine/data=engine/data",
        # Speech recognition runs on the CPU; never ship NVIDIA CUDA libraries
        # (ctranslate2's Windows wheel bundles cudnn64_9.dll and loads it at import).
        "--noinclude-dlls=*cudnn*", "--noinclude-dlls=*cublas*", "--noinclude-dlls=*cudart*",
        "--nofollow-import-to=pytest",
        "--nofollow-import-to=matplotlib",
        "--nofollow-import-to=IPython",
        str(entry),
    ]
    if sys.platform == "win32":
        cmd.append("--windows-console-mode=disable")
    # Extra flags, e.g. AIVE_NUITKA_ARGS="--lto=no" for faster test builds in CI.
    cmd[-1:-1] = __import__("shlex").split(__import__("os").environ.get("AIVE_NUITKA_ARGS", ""))
    env = {**__import__("os").environ,
           "PYTHONPATH": f"{SIDECAR}{__import__('os').pathsep}{SIDECAR / 'shims'}"}
    print("+", " ".join(cmd), flush=True)
    subprocess.check_call(cmd, cwd=SIDECAR, env=env)

    dist = BUILD / "engine_main.dist"
    if OUT.exists():
        for child in OUT.iterdir():
            if child.name != "README.md":
                shutil.rmtree(child) if child.is_dir() else child.unlink()
    shutil.copytree(dist, OUT, dirs_exist_ok=True)
    print(f"\nEngine written to {OUT}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
