"""Bundled presets: colour LUTs and music. Listed in assets/manifest.json."""

from __future__ import annotations

import json
import os


def assets_dir() -> str:
    env = os.environ.get("AIVE_ASSETS")
    if env:
        return env
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.normpath(os.path.join(here, "..", "..", "assets"))


def manifest() -> dict:
    root = assets_dir()
    with open(os.path.join(root, "manifest.json"), encoding="utf-8") as f:
        data = json.load(f)
    for group in ("luts", "music"):
        for item in data.get(group, []):
            if item.get("file"):
                item["path"] = os.path.join(root, item["file"])
    return data


def find(group: str, item_id: str | None) -> dict | None:
    if not item_id:
        return None
    return next((x for x in manifest().get(group, []) if x["id"] == item_id), None)
