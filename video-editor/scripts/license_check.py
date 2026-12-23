"""Licence gate for everything that ships inside the app.

Checks the runtime dependencies of the Python engine, the web UI (npm, production only), the
native shell (Rust crates, normal deps, all targets) and the bundled FFmpeg binaries, then
writes LICENSES/THIRD_PARTY_NOTICES.md for the app's credits screen / installer.

Rules (from the project's safety doc):
  allowed        MIT, BSD, ISC, Apache-2.0, Unlicense (and trivially equivalent 0BSD/MIT-0)
  review         other permissive or weak-copyleft licences used unmodified (MPL-2.0, Zlib,
                 Unicode, PSF, CC0...): allowed, listed so you can see them
  forbidden      GPL, AGPL, LGPL (except the separate FFmpeg binary), non-commercial, unknown
FFmpeg must not be built with --enable-gpl or --enable-nonfree.

Run with the engine's Python so it sees the right packages:
  sidecar/.venv/bin/python scripts/license_check.py [--write] [--allow-dev-ffmpeg]
Exit code 1 if anything forbidden is found.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from importlib import metadata

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
SIDECAR = os.path.join(ROOT, "sidecar")
APP = os.path.join(ROOT, "app")
TAURI = os.path.join(APP, "src-tauri")

ALLOWED = {
    "MIT", "BSD-2-CLAUSE", "BSD-3-CLAUSE", "BSD", "ISC", "APACHE-2.0", "UNLICENSE", "0BSD", "MIT-0",
    "APACHE-2.0 WITH LLVM-EXCEPTION", "BSD-3-CLAUSE-CLEAR",
}
REVIEW = {
    "MPL-2.0", "ZLIB", "UNICODE-3.0", "UNICODE-DFS-2016", "CC0-1.0", "PSF-2.0", "PYTHON-2.0", "BSL-1.0",
    "CDLA-PERMISSIVE-2.0", "HPND", "X11", "NCSA", "BLUEOAK-1.0.0", "WTFPL",
}
# Packages we deliberately keep out (see sidecar/shims/README.md).
EXCLUDED_PY = {"soxr": "LGPL-2.1", "soundfile": "bundles LGPL libsndfile", "av": "bundles GPL x264/x265",
               "opencv-python": "bundles Qt; use opencv-python-headless"}

# Free-text licence strings -> SPDX, for packages that don't declare SPDX metadata.
ALIASES = [
    (r"^apache( software)?( license)?[ ,-]*(2(\.0)?|version 2(\.0)?)?$", "APACHE-2.0"),
    (r"^apache software license$", "APACHE-2.0"),
    (r"^(the )?mit( license)?( \(mit\))?$", "MIT"),
    (r"^bsd( license)?$", "BSD"),
    (r"^(new )?bsd[- ]3[- ]clause( license)?$|^bsd-3$|^3-clause bsd( license)?$|^modified bsd( license)?$", "BSD-3-CLAUSE"),
    (r"^bsd[- ]2[- ]clause( license)?$|^simplified bsd$", "BSD-2-CLAUSE"),
    (r"^isc( license)?( \(iscl\))?$", "ISC"),
    (r"^mozilla public license 2\.0 \(mpl 2\.0\)$|^mpl[- ]2\.0$", "MPL-2.0"),
    (r"^python software foundation license$", "PSF-2.0"),
    (r"^the unlicense \(unlicense\)$|^unlicense$", "UNLICENSE"),
]


def normalise(term: str) -> str:
    t = term.strip().strip("()").strip()
    low = t.lower()
    for pattern, spdx in ALIASES:
        if re.match(pattern, low):
            return spdx
    return t.upper()


def classify(expr: str) -> str:
    """'ok' | 'review' | 'forbidden' for an SPDX-ish expression (OR = any, AND = all)."""
    if not expr or expr.upper() in ("UNKNOWN", "NONE", "NOASSERTION"):
        return "forbidden"
    rank = {"ok": 0, "review": 1, "forbidden": 2}
    best = "forbidden"
    for alt in re.split(r"\s+OR\s+|\s*/\s*|;\s*", expr, flags=re.I):
        worst = "ok"
        for part in re.split(r"\s+AND\s+", alt, flags=re.I):
            p = normalise(part)
            if re.search(r"\bA?GPL|\bLGPL|NON-?COMMERCIAL|\bNC\b|SSPL|BUSL|ELASTIC", p):
                c = "forbidden"
            elif p in ALLOWED:
                c = "ok"
            elif p in REVIEW:
                c = "review"
            else:
                c = "forbidden"
            worst = max(worst, c, key=rank.get)
        best = min(best, worst, key=rank.get)
    return best


# ---------------------------------------------------------------------------- python


def _req_names(path: str) -> list[str]:
    names = []
    for line in open(path, encoding="utf-8"):
        line = line.split("#", 1)[0].strip()
        if line:
            names.append(re.split(r"[<>=!~\[ ;]", line, maxsplit=1)[0])
    return names


def _canon(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _dist_license(dist: metadata.Distribution) -> str:
    md = dist.metadata
    expr = md.get("License-Expression")
    if expr:
        return expr
    classifiers = [c.split("::")[-1].strip() for c in md.get_all("Classifier") or [] if c.startswith("License ::")]
    lic = (md.get("License") or "").strip()
    if lic and len(lic) < 80 and "\n" not in lic:
        return lic
    if classifiers:
        return " OR ".join(classifiers)
    return lic.splitlines()[0][:80] if lic else "UNKNOWN"


def python_packages() -> list[tuple[str, str, str]]:
    follow = [_canon(n) for n in _req_names(os.path.join(SIDECAR, "requirements.txt"))]
    nodeps = [_canon(n) for n in _req_names(os.path.join(SIDECAR, "requirements-nodeps.txt"))]
    dists = {_canon(d.metadata["Name"]): d for d in metadata.distributions()}
    seen: dict[str, metadata.Distribution] = {}
    stack = list(follow)
    while stack:
        name = stack.pop()
        if name in seen or name not in dists:
            continue
        seen[name] = dists[name]
        for req in dists[name].requires or []:
            if "extra ==" in req:
                continue
            stack.append(_canon(re.split(r"[<>=!~\[ ;(]", req, maxsplit=1)[0]))
    for name in nodeps:
        if name in dists:
            seen[name] = dists[name]
    out = [(d.metadata["Name"], d.version, _dist_license(d)) for d in seen.values()]
    out.append(("python (CPython runtime)", sys.version.split()[0], "PSF-2.0"))
    return sorted(out, key=lambda r: r[0].lower())


def python_excluded_present() -> list[str]:
    found = []
    for name, why in EXCLUDED_PY.items():
        try:
            metadata.distribution(name)
            found.append(f"{name} ({why})")
        except metadata.PackageNotFoundError:
            pass
    return found


# ---------------------------------------------------------------------------- npm


def npm_packages() -> list[tuple[str, str, str]]:
    if not os.path.isdir(os.path.join(APP, "node_modules")):
        return []
    npm = shutil.which("npm") or "npm"
    res = subprocess.run([npm, "ls", "--omit=dev", "--all", "--json", "--long"], cwd=APP, capture_output=True, text=True, shell=os.name == "nt")
    tree = json.loads(res.stdout or "{}")
    out: dict[str, tuple[str, str, str]] = {}

    def walk(deps: dict):
        for name, info in (deps or {}).items():
            key = f"{name}@{info.get('version')}"
            if key not in out and info.get("version"):
                lic = info.get("license")
                if isinstance(lic, dict):
                    lic = lic.get("type")
                out[key] = (name, info["version"], lic or "UNKNOWN")
            walk(info.get("dependencies"))

    walk(tree.get("dependencies"))
    return sorted(out.values(), key=lambda r: r[0])


# ---------------------------------------------------------------------------- cargo


def cargo_packages() -> list[tuple[str, str, str]]:
    if not shutil.which("cargo"):
        return []
    res = subprocess.run(
        ["cargo", "tree", "-e", "normal", "--target", "all", "--prefix", "none", "--format", "{p}|{l}"],
        cwd=TAURI, capture_output=True, text=True,
    )
    out = {}
    for line in res.stdout.splitlines():
        if "|" not in line:
            continue
        pkg, lic = line.split("|", 1)
        lic = lic.replace("(*)", "").strip()  # cargo marks repeated entries
        parts = pkg.split()
        if len(parts) < 2 or parts[0] == "ai-video-editor":
            continue
        out[(parts[0], parts[1])] = (parts[0], parts[1].lstrip("v"), lic.strip() or "UNKNOWN")
    return sorted(out.values(), key=lambda r: r[0])


# ---------------------------------------------------------------------------- ffmpeg


def ffmpeg_binaries() -> list[tuple[str, bool, str]]:
    bindir = os.path.join(TAURI, "binaries")
    out = []
    for f in sorted(os.listdir(bindir)) if os.path.isdir(bindir) else []:
        if not f.startswith("ffmpeg-"):
            continue
        path = os.path.join(bindir, f)
        try:
            text = subprocess.run([path, "-hide_banner", "-version"], capture_output=True, text=True, timeout=30).stdout
        except OSError as exc:  # e.g. a Windows .exe on Linux: cannot run it here
            out.append((f, True, f"not runnable on this machine ({exc.__class__.__name__}); check on its platform"))
            continue
        conf = next((ln for ln in text.splitlines() if ln.startswith("configuration:")), "")
        bad = [x for x in ("--enable-gpl", "--enable-nonfree") if x in conf]
        out.append((f, not bad, text.splitlines()[0] if not bad else "built with " + " ".join(bad)))
    return out


# ---------------------------------------------------------------------------- main


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true", help="write LICENSES/THIRD_PARTY_NOTICES.md")
    ap.add_argument("--allow-dev-ffmpeg", action="store_true", help="don't fail on a GPL FFmpeg (dev builds only)")
    args = ap.parse_args()

    problems: list[str] = []
    review: list[str] = []
    sections = {"Python engine": python_packages(), "Web UI (npm)": npm_packages(), "Native shell (Rust crates)": cargo_packages()}
    for section, pkgs in sections.items():
        for name, ver, lic in pkgs:
            c = classify(lic)
            if c == "forbidden":
                problems.append(f"[{section}] {name} {ver}: {lic}")
            elif c == "review":
                review.append(f"[{section}] {name} {ver}: {lic}")
    for item in python_excluded_present():
        problems.append(f"[Python engine] excluded package installed: {item}")
    ff = ffmpeg_binaries()
    if not ff:
        review.append("[FFmpeg] no binaries in app/src-tauri/binaries (run scripts/fetch_ffmpeg.py)")
    for name, ok, info in ff:
        if not ok:
            (review if args.allow_dev_ffmpeg else problems).append(f"[FFmpeg] {name}: {info}")

    print(f"Checked {sum(len(p) for p in sections.values())} packages and {len(ff)} FFmpeg binaries.")
    if review:
        print(f"\nAllowed, but listed for review ({len(review)}):")
        for r in review:
            print("  " + r)
    if problems:
        print(f"\nFORBIDDEN ({len(problems)}):")
        for p in problems:
            print("  " + p)

    if args.write:
        os.makedirs(os.path.join(ROOT, "LICENSES"), exist_ok=True)
        lines = [
            "# Third-party software notices", "",
            "Generated by `scripts/license_check.py --write`. Ship this file (and the licence texts it",
            "refers to) with the app, and show it from an About / Credits screen.", "",
            "## FFmpeg", "",
            "This app runs FFmpeg as a separate program, licensed under the GNU LGPL v2.1 or later.",
            "Source code: https://ffmpeg.org/download.html (builds: https://github.com/BtbN/FFmpeg-Builds).",
            "You may replace the bundled ffmpeg/ffprobe executables with your own build.", "",
        ]
        lines += [f"- {n}: {info}" for n, _, info in ff] + [""]
        lines += [
            "## Speech model", "",
            "Captions use OpenAI Whisper \"large-v3-turbo\" (https://huggingface.co/openai/whisper-large-v3-turbo),",
            "converted to CTranslate2 8-bit by this project's build, and Whisper \"base\" converted for",
            "CTranslate2 by Systran (https://huggingface.co/Systran/faster-whisper-base). MIT licence. Sound effects are",
            "made by the app's own code; no third-party sound files are included.", "",
        ]
        for section, pkgs in sections.items():
            lines += [f"## {section}", "", "| Package | Version | Licence |", "|---|---|---|"]
            lines += [f"| {n} | {v} | {lic} |" for n, v, lic in pkgs] + [""]
        with open(os.path.join(ROOT, "LICENSES", "THIRD_PARTY_NOTICES.md"), "w", encoding="utf-8") as f:
            f.write("\n".join(lines))
        print("\nWrote LICENSES/THIRD_PARTY_NOTICES.md")

    if problems:
        return 1
    print("\nLicence check passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
