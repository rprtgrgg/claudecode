"""Install the sidecar's Python dependencies into the current interpreter.

Run from the sidecar folder with the venv's Python:

    python -m venv .venv
    .venv/bin/python scripts/install_deps.py          # Windows: .venv\\Scripts\\python
    .venv/bin/python scripts/install_deps.py --dev    # also pytest + pip-licenses

Two steps, because some packages must be installed without their declared
dependencies (see requirements-nodeps.txt for why). Afterwards it removes any
excluded package that slipped in, so the licence check stays clean.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent

# Packages that must never be present in the shipped engine.
EXCLUDED = ["av", "soxr", "soundfile", "opencv-python", "opencv-contrib-python"]


def pip(*args: str) -> None:
    cmd = [sys.executable, "-m", "pip", *args]
    print("+", " ".join(cmd), flush=True)
    subprocess.check_call(cmd)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dev", action="store_true", help="also install test/licence tools")
    a = ap.parse_args()

    pip("install", "--upgrade", "pip")
    pip("install", "-r", str(HERE / "requirements.txt"))
    pip("install", "--no-deps", "-r", str(HERE / "requirements-nodeps.txt"))
    if a.dev:
        pip("install", "-r", str(HERE / "requirements-dev.txt"))

    installed = subprocess.run(
        [sys.executable, "-m", "pip", "list", "--format=freeze"],
        capture_output=True, text=True, check=True,
    ).stdout.lower()
    present = [p for p in EXCLUDED if f"\n{p}==" in "\n" + installed]
    if present:
        pip("uninstall", "-y", *present)

    print("\nDone. Check with:  python -m engine doctor", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
