"""Style presets ("Cinematic", "Upbeat", ...). Defined in assets/styles.json.

A style does two things:
1. When the user picks it, its `settings` are merged into the project's settings (pacing,
   beat grid, colour, music, transitions). Those are ordinary settings the user can change.
2. During auto-edit, its `picking` block guides which clips are chosen and in what order.
The UI applies step 1 with the same rule (app/src/lib/styles.ts), so keep them in step.
"""

from __future__ import annotations

from . import assets

TRANSITIONS = {
    # id: (label, xfade transition name or None for a hard cut)
    "cut": ("Cut", None),
    "dissolve": ("Dissolve", "fade"),
    "fadeblack": ("Dip to black", "fadeblack"),
    "fadewhite": ("Dip to white", "fadewhite"),
    "slideleft": ("Slide", "slideleft"),
    "wipeleft": ("Wipe", "wipeleft"),
    "smoothleft": ("Smooth slide", "smoothleft"),
}

NEUTRAL_PICKING = {"brief": "", "speech": 1.0, "energy": 0.5, "visual": 0.2, "maxPerShot": 99, "order": "chronological", "coldOpen": False}


def get(style_id: str | None, data: dict | None = None) -> dict | None:
    if not style_id:
        return None
    return next((s for s in (data or assets.manifest()).get("styles", []) if s["id"] == style_id), None)


def apply(settings: dict, style_id: str, data: dict | None = None) -> dict:
    """Settings after picking a style: the style's settings plus its music, and its id."""
    data = data or assets.manifest()
    style = get(style_id, data)
    if style is None:
        raise ValueError(f"Unknown style: {style_id}")
    track = assets.music_for_mood(style.get("musicMood"), data)
    return {
        **settings,
        **style.get("settings", {}),
        "stylePreset": style_id,
        "musicId": track["id"] if track else settings.get("musicId"),
    }


def picking(style_id: str | None) -> dict:
    style = get(style_id)
    return {**NEUTRAL_PICKING, **(style.get("picking", {}) if style else {}), "name": style["name"] if style else None}
