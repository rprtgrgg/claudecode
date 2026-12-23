"""Put the speech-recognition model into assets/models/ so the installer ships it.

Captions are the core feature, so the app must not depend on downloading the model on
first use (Hugging Face can be blocked by a firewall, a school or office network, or be
offline). The engine looks in assets/models/whisper-<name>/ first (see transcribe.py).

  python scripts/fetch_whisper.py                       # base (~145 MB)
  python scripts/fetch_whisper.py base large-v3-turbo   # what the installer ships

Sources (MIT licence, like the original Whisper weights):
- tiny/base/small/medium: the CTranslate2 conversions by Systran
  (https://huggingface.co/Systran/faster-whisper-<name>).
- large-v3-turbo: converted here from OpenAI's own weights
  (https://huggingface.co/openai/whisper-large-v3-turbo) and stored as 8-bit (~815 MB instead
  of 1.6 GB; the app runs it in 8-bit anyway, so accuracy is the same). This needs the
  converter (pip install ctranslate2==4.9.3 "transformers<5" torch), best in a separate venv:
  python scripts/fetch_whisper.py large-v3-turbo --converter <that venv's python>
It is the default caption model: on Tagalog/English test speech it got 94% of words right,
where base got 55% (docs/speech-accuracy.md).
Files are checked for size so a broken download fails the build.
"""

from __future__ import annotations

import os
import shutil
import sys
import urllib.request

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
MODELS = os.path.join(ROOT, "assets", "models")
FILES = ["config.json", "model.bin", "tokenizer.json", "vocabulary.txt"]
MIN_BIN = {"tiny": 30_000_000, "base": 100_000_000, "small": 400_000_000, "medium": 1_400_000_000,
           "large-v3-turbo": 780_000_000}
CONVERTED = {"large-v3-turbo": "openai/whisper-large-v3-turbo"}


def convert(name: str, python: str) -> str:
    out = os.path.join(MODELS, f"whisper-{name}")
    done = os.path.join(out, "model.bin")
    if os.path.exists(done) and os.path.getsize(done) >= MIN_BIN[name]:
        print(f"whisper-{name}: already here", flush=True)
        return out
    import subprocess
    shutil.rmtree(out, ignore_errors=True)
    cmd = [python, "-c", "from ctranslate2.converters.transformers import main; main()",
           "--model", CONVERTED[name], "--output_dir", out, "--quantization", "int8",
           "--copy_files", "tokenizer.json", "preprocessor_config.json"]
    print("converting", CONVERTED[name], flush=True)
    subprocess.run(cmd, check=True)
    size = os.path.getsize(done)
    if size < MIN_BIN[name]:
        sys.exit(f"whisper-{name}/model.bin is only {size} bytes: the conversion is broken")
    print(f"whisper-{name}: {size / 1e6:.0f} MB in {out}", flush=True)
    return out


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
    args = sys.argv[1:]
    converter = sys.executable
    if "--converter" in args:
        i = args.index("--converter")
        converter = args[i + 1]
        del args[i:i + 2]
    for model in args or ["base"]:
        convert(model, converter) if model in CONVERTED else fetch(model)
