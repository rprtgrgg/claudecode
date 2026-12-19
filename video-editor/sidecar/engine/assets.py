"""Bundled presets: colour LUTs and music (assets/manifest.json) and style presets (assets/styles.json)."""

from __future__ import annotations

import json
import os

from . import paths


def assets_dir() -> str:
    env = os.environ.get("AIVE_ASSETS")
    if env:
        return paths.plain(env)
    here = os.path.dirname(os.path.abspath(__file__))
    return os.path.normpath(os.path.join(here, "..", "..", "assets"))


def manifest() -> dict:
    root = assets_dir()
    with open(os.path.join(root, "manifest.json"), encoding="utf-8") as f:
        data = json.load(f)
    for group in ("luts", "music"):
        for item in data.get(group, []):
            if item.get("file"):
                item["path"] = paths.join(root, item["file"])
    styles_path = os.path.join(root, "styles.json")
    if os.path.exists(styles_path):
        with open(styles_path, encoding="utf-8") as f:
            data["styles"] = json.load(f).get("styles", [])
    else:
        data["styles"] = []
    return data


def find(group: str, item_id: str | None) -> dict | None:
    if not item_id:
        return None
    return next((x for x in manifest().get(group, []) if x["id"] == item_id), None)


def music_for_mood(mood: str | None, data: dict | None = None) -> dict | None:
    """First music track tagged with this mood (falls back to the first track)."""
    tracks = (data or manifest()).get("music", [])
    if not tracks:
        return None
    return next((t for t in tracks if mood and mood in t.get("moods", [])), tracks[0])
