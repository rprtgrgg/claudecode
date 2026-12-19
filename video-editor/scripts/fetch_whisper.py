"""Put the speech-recognition model into assets/models/ so the installer ships it.

Captions are the core feature, so the app must not depend on downloading the model on
first use (Hugging Face can be blocked by a firewall, a school or office network, or be
offline). The engine looks in assets/models/whisper-<name>/ first (see transcribe.py).

  python scripts/fetch_whisper.py            # base (default model, ~145 MB)
  python scripts/fetch_whisper.py tiny base  # several

Source: the CTranslate2 conversions of OpenAI Whisper by Systran
(https://huggingface.co/Systran/faster-whisper-<name>), MIT licence, like the original
Whisper weights. Files are checked for size so a broken download fails the build.
"""

from __future__ import annotations

import os
import shutil
import sys
import urllib.request

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
MODELS = os.path.join(ROOT, "assets", "models")
FILES = ["config.json", "model.bin", "tokenizer.json", "vocabulary.txt"]
MIN_BIN = {"tiny": 30_000_000, "base": 100_000_000, "small": 400_000_000}


def fetch(name: str) -> str:
    out = os.path.join(MODELS, f"whisper-{name}")
    os.makedirs(out, exist_ok=True)
    for f in FILES:
        dest = os.path.join(out, f)
        if os.path.exists(dest) and os.path.getsize(dest) > 0 and f != "model.bin":
            continue
        if f == "model.bin" and os.path.exists(dest) and os.path.getsize(dest) >= MIN_BIN.get(name, 1):
            continue
        url = f"https://huggingface.co/Systran/faster-whisper-{name}/resolve/main/{f}"
        print(f"downloading {url}", flush=True)
        req = urllib.request.Request(url, headers={"User-Agent": "video-editor-build"})
        with urllib.request.urlopen(req, timeout=600) as r, open(dest + ".part", "wb") as w:
            shutil.copyfileobj(r, w, 1 << 20)
        os.replace(dest + ".part", dest)
    size = os.path.getsize(os.path.join(out, "model.bin"))
    if size < MIN_BIN.get(name, 1):
        sys.exit(f"whisper-{name}/model.bin is only {size} bytes: the download is broken")
    print(f"whisper-{name}: {size / 1e6:.0f} MB in {out}", flush=True)
    return out


if __name__ == "__main__":
    for model in sys.argv[1:] or ["base"]:
        fetch(model)
