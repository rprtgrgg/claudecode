"""Live check: clip picking with style presets against the real Claude API.

Uses only made-up test data (a fictional "Test Presenter" transcript) and synthetic test
footage (colour bars with a test tone). Costs a few cents. The API key is read from
ANTHROPIC_API_KEY and is never printed.

    cd video-editor/sidecar
    .venv/bin/python scripts/live_claude_check.py              # picker checks for 3 styles
    .venv/bin/python scripts/live_claude_check.py --autoedit   # also a full auto-edit run

Exit code 0 = every check passed; 1 = at least one failed; 2 = could not run (no key).
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

import engine  # noqa: E402,F401  (installs the dependency shims)
from engine import picker, styles  # noqa: E402

# A fictional tutorial shoot: "Test Presenter" shows how to repot a test plant.
# Includes a false start, a repeated take, filler and b-roll so the picks can be checked.
SEGMENTS = [
    ("hook", 2.5, 0.9, 0.80, "Here's the one trick that saved every plant on my test windowsill."),
    ("false-start", 2.0, 0.9, 0.30, "Um, okay, wait, let me, no, let me start that again."),
    ("step1-take1", 4.0, 0.9, 0.40, "Step one, water the plant the day before so the roots slide out, uh, easily I think."),
    ("step1-take2", 3.5, 0.9, 0.50, "Step one: water the plant the day before, so the roots slide out easily."),
    ("step2", 4.0, 0.9, 0.50, "Step two: pick a new pot just one size bigger, with a drainage hole."),
    ("tangent", 4.5, 0.9, 0.40, "Unrelated, but my test cat knocked over a cup this morning, total chaos."),
    ("step3", 4.0, 0.9, 0.50, "Step three: loosen the roots gently with your fingers, then set it in fresh soil."),
    ("broll-window", 3.0, 0.0, 0.10, ""),
    ("broll-soil", 2.5, 0.0, 0.15, ""),
    ("reaction", 1.5, 0.8, 1.00, "Wow, look at that, it's already perking up!"),
    ("step4", 3.5, 0.9, 0.50, "Step four: water it well and keep it out of direct sun for a week."),
    ("outro", 2.5, 0.9, 0.60, "That's it. Thanks for watching this test video."),
]


def candidates() -> list[dict]:
    out, t = [], 0.0
    for i, (cid, dur, speech, loud, text) in enumerate(SEGMENTS):
        out.append({
            "id": cid, "sourceId": "test-src", "sourceName": "test-footage.mp4",
            "start": round(t, 2), "end": round(t + dur, 2), "duration": dur, "shot": i,
            "text": text, "speechRatio": speech, "loudness": loud,
        })
        t += dur + 0.5
    return out


def check(results: list, name: str, ok: bool, detail: str) -> None:
    results.append((name, ok, detail))
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}: {detail}", flush=True)


def run_style(style_id: str, target: float, results: list) -> None:
    cands = candidates()
    by_id = {c["id"]: c for c in cands}
    style = styles.picking(style_id)
    settings = styles.apply({}, style_id)
    pacing = (settings["minClip"], settings["maxClip"])
    print(f"\n== {style['name']} (target {target:.0f} s) ==", flush=True)
    t0 = time.time()
    try:
        out = picker.pick_with_claude(cands, target, "", None, style, pacing)
    except Exception as exc:
        check(results, f"{style_id}: API call", False, f"{type(exc).__name__}: {str(exc)[:300]}")
        return
    ids = [c["id"] for c in out["clips"]]
    total = sum(by_id[i]["duration"] for i in ids)
    print(f"  model {out['model']}, {time.time() - t0:.1f} s; title: {out['title']!r}")
    print(f"  picks: {', '.join(ids)}  ({total:.1f} s)")
    for c in out["clips"]:
        print(f"    - {c['id']}: {c['reason']}")
    print(f"  notes: {out['notes']}")

    check(results, f"{style_id}: returned clips", bool(ids), f"{len(ids)} clips")
    check(results, f"{style_id}: within length", total <= target * 1.1 + 1e-6, f"{total:.1f} s of {target:.0f} s")
    check(results, f"{style_id}: skipped false start", "false-start" not in ids, "false start left out" if "false-start" not in ids else "false start used")
    check(results, f"{style_id}: one take of step 1", not {"step1-take1", "step1-take2"} <= set(ids), "kept at most one take")
    if style_id == "tutorial":
        steps = [i for i in ids if i.startswith("step")]
        order = [i[:5] for i in steps]
        check(results, "tutorial: steps in order", order == sorted(order), " > ".join(steps) or "no steps")
        check(results, "tutorial: skipped the tangent", "tangent" not in ids, "tangent left out" if "tangent" not in ids else "tangent used")
    if style_id == "upbeat":
        check(results, "upbeat: opens on a strong moment", ids[0] in {"hook", "reaction"}, f"opens with {ids[0]}")
    if style_id == "cinematic":
        broll = [i for i in ids if i.startswith("broll")]
        check(results, "cinematic: uses b-roll", bool(broll), ", ".join(broll) or "no b-roll")


def make_test_footage(path: str) -> None:
    """18 s of synthetic test footage: six colour shots and a test tone."""
    shots = ["red", "lime", "blue", "yellow", "white", "purple"]
    inputs, labels = [], ""
    for i, c in enumerate(shots):
        inputs += ["-f", "lavfi", "-i", f"color=c={c}:s=320x180:r=30:d=3"]
        labels += f"[{i}:v]"
    inputs += ["-f", "lavfi", "-i", "sine=f=330:r=48000:d=18"]
    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", *inputs, "-filter_complex", f"{labels}concat=n=6:v=1:a=0[v]",
         "-map", "[v]", "-map", "6:a", "-c:v", "mpeg4", "-c:a", "aac", "-shortest", path],
        check=True,
    )


def run_autoedit(results: list) -> None:
    from engine import pipeline, project as project_mod

    print("\n== Full auto-edit on synthetic test footage (Cinematic) ==", flush=True)
    os.environ.setdefault("AIVE_WHISPER_OFFLINE", "1")  # the test tone has no speech anyway
    with tempfile.TemporaryDirectory() as tmp:
        clip = os.path.join(tmp, "test-footage.mp4")
        make_test_footage(clip)
        settings = styles.apply({"targetDuration": 10, "width": 320, "height": 180, "useClaude": True}, "cinematic")
        path = os.path.join(tmp, "project.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"id": "test", "name": "test", "settings": settings, "clips": [],
                       "sources": [{"id": "test-src", "path": clip, "name": "test-footage.mp4"}]}, f)
        proj = pipeline.autoedit(path)
        draft = proj["draft"]
        print(f"  picker: {draft['picker']} ({draft.get('model')}), {len(proj['clips'])} clips, "
              f"{project_mod.timeline_duration(proj):.1f} s; notes: {draft['notes']}")
        check(results, "autoedit: Claude picked the draft", draft["picker"] == "claude", f"picker = {draft['picker']}")
        check(results, "autoedit: style transitions applied",
              all(c.get("transition", {}).get("type") == "dissolve" for c in proj["clips"][1:]), "dissolves between clips")


def main() -> int:
    ap = argparse.ArgumentParser(description="Live Claude clip-picking check with test data")
    ap.add_argument("--autoedit", action="store_true", help="also run a full auto-edit on synthetic footage")
    a = ap.parse_args()
    if not os.environ.get("ANTHROPIC_API_KEY"):
        print("ANTHROPIC_API_KEY is not set in this environment, so the live check cannot run.")
        return 2
    results: list = []
    run_style("tutorial", 18, results)
    run_style("upbeat", 10, results)
    run_style("cinematic", 14, results)
    if a.autoedit:
        run_autoedit(results)
    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)} of {len(results)} checks passed.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
