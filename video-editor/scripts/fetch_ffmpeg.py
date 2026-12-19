"""Put LGPL FFmpeg + ffprobe into app/src-tauri/binaries/ for the current platform.

Release builds ship FFmpeg as separate executables (never linked), built WITHOUT
--enable-gpl and --enable-nonfree, so the app's own code can stay closed. This script
refuses any binary whose configuration says otherwise.

  python scripts/fetch_ffmpeg.py                 Windows / Linux: download BtbN's LGPL build
  python scripts/fetch_ffmpeg.py --from DIR      use ffmpeg/ffprobe you built (e.g. macOS, see
                                                 scripts/build_ffmpeg_macos.sh)
  python scripts/fetch_ffmpeg.py --dev-system    development only: copy the system ffmpeg,
                                                 even if it is GPL (license_check.py will
                                                 then block a release build)

Sources: https://github.com/BtbN/FFmpeg-Builds (LGPL variants, "*-lgpl-*").
macOS has no trusted LGPL download; build it from source with build_ffmpeg_macos.sh.
"""

from __future__ import annotations

import argparse
import io
import os
import platform
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import urllib.error
import urllib.request
import zipfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
BIN_DIR = os.path.join(ROOT, "app", "src-tauri", "binaries")
FFMPEG_SERIES = "8.1"  # BtbN publishes "n<series>-latest" LGPL builds for current releases
BTBN = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest"


def target_triple() -> str:
    out = subprocess.run(["rustc", "-vV"], capture_output=True, text=True)
    for line in out.stdout.splitlines():
        if line.startswith("host:"):
            return line.split(":", 1)[1].strip()
    machine = platform.machine().lower()
    arch = "aarch64" if machine in ("arm64", "aarch64") else "x86_64"
    if sys.platform == "win32":
        return f"{arch}-pc-windows-msvc"
    if sys.platform == "darwin":
        return f"{arch}-apple-darwin"
    return f"{arch}-unknown-linux-gnu"


def check_license(binary: str) -> tuple[bool, str]:
    out = subprocess.run([binary, "-hide_banner", "-version"], capture_output=True, text=True).stdout
    conf = next((ln for ln in out.splitlines() if ln.startswith("configuration:")), "")
    bad = [flag for flag in ("--enable-gpl", "--enable-nonfree") if flag in conf]
    return (not bad, out.splitlines()[0] if out else "unknown version") if not bad else (False, f"built with {' '.join(bad)}")


def install(src_ffmpeg: str, src_ffprobe: str, triple: str) -> None:
    os.makedirs(BIN_DIR, exist_ok=True)
    ext = ".exe" if "windows" in triple else ""
    for src, name in ((src_ffmpeg, "ffmpeg"), (src_ffprobe, "ffprobe")):
        dst = os.path.join(BIN_DIR, f"{name}-{triple}{ext}")
        shutil.copy2(src, dst)
        os.chmod(dst, os.stat(dst).st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
        print(f"  {dst}")


def download_btbn(triple: str, series: str) -> None:
    if "windows" in triple:
        plat, archive = ("winarm64" if triple.startswith("aarch64") else "win64"), "zip"
    elif "linux" in triple:
        plat, archive = ("linuxarm64" if triple.startswith("aarch64") else "linux64"), "tar.xz"
    else:
        sys.exit("No LGPL download for macOS: run scripts/build_ffmpeg_macos.sh, then --from <dir>.")
    name = f"ffmpeg-n{series}-latest-{plat}-lgpl-{series}"
    url = f"{BTBN}/{name}.{archive}"
    print(f"Downloading {url}")
    try:
        with urllib.request.urlopen(url) as resp:
            data = resp.read()
    except urllib.error.HTTPError as exc:
        sys.exit(f"{exc}: BtbN only keeps the newest release series. Check "
                 "https://github.com/BtbN/FFmpeg-Builds/releases/tag/latest and pass --series X.Y")
    with tempfile.TemporaryDirectory() as tmp:
        if archive == "zip":
            zipfile.ZipFile(io.BytesIO(data)).extractall(tmp)
        else:
            with tarfile.open(fileobj=io.BytesIO(data), mode="r:xz") as tf:
                tf.extractall(tmp, filter="data")
        ext = ".exe" if archive == "zip" else ""
        bin_dir = os.path.join(tmp, name, "bin")
        ffmpeg, ffprobe = os.path.join(bin_dir, f"ffmpeg{ext}"), os.path.join(bin_dir, f"ffprobe{ext}")
        if sys.platform == "win32" or "windows" not in triple:
            ok, info = check_license(ffmpeg)
            if not ok:
                sys.exit(f"Refusing: downloaded FFmpeg is {info}")
            print(f"Licence check passed: {info}")
        install(ffmpeg, ffprobe, triple)
        lic = os.path.join(tmp, name, "LICENSE.txt")
        if os.path.exists(lic):
            shutil.copy2(lic, os.path.join(BIN_DIR, "FFMPEG_LICENSE.txt"))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--from", dest="from_dir")
    ap.add_argument("--dev-system", action="store_true")
    ap.add_argument("--target")
    ap.add_argument("--series", default=FFMPEG_SERIES, help="FFmpeg release series, e.g. 8.1")
    args = ap.parse_args()
    triple = args.target or target_triple()
    print(f"Target: {triple}")
    if args.dev_system:
        ff, fp = shutil.which("ffmpeg"), shutil.which("ffprobe")
        if not ff or not fp:
            sys.exit("ffmpeg/ffprobe not on PATH")
        ok, info = check_license(ff)
        if not ok:
            print(f"WARNING: system FFmpeg is {info}. OK for development only; do not ship it.")
        install(ff, fp, triple)
        return
    if args.from_dir:
        ext = ".exe" if "windows" in triple else ""
        ff = os.path.join(args.from_dir, f"ffmpeg{ext}")
        fp = os.path.join(args.from_dir, f"ffprobe{ext}")
        ok, info = check_license(ff)
        if not ok:
            sys.exit(f"Refusing: {ff} is {info}")
        install(ff, fp, triple)
        return
    download_btbn(triple, args.series)


if __name__ == "__main__":
    main()
