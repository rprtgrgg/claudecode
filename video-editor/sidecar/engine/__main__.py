"""Command line entry point:  python -m engine <command> [options]

Commands
  doctor                       FFmpeg build/licence check, encoder, models, API key
  assets                       list colour presets and music
  autoedit --project P         analyse sources and write a draft timeline into P
  render --project P --out O   export the timeline (add --preview for a quick low-res file)
  beats --music FILE           tempo and beat times of a music file
"""

from __future__ import annotations

import argparse
import os
import sys
import traceback

from . import __version__, events


def cmd_doctor(_args) -> dict:
    from . import ffmpeg

    report: dict = {"engine": __version__, "python": sys.version.split()[0]}
    try:
        info = ffmpeg.build_info()
        report["ffmpeg"] = info.to_dict()
        report["videoEncoder"] = ffmpeg.pick_video_encoder()
        if not info.shippable:
            events.warn("FFmpeg is a GPL/nonfree build. OK for development; ship an LGPL build.")
    except ffmpeg.FFmpegError as exc:
        report["ffmpeg"] = {"error": str(exc)}
    report["claudeKey"] = bool(os.environ.get("ANTHROPIC_API_KEY"))
    report["autoEditor"] = os.environ.get("AIVE_AUTO_EDITOR") or None
    from . import zoom
    report["faceFinder"] = zoom.face_detector() is not None
    from . import transcribe
    report["speechModels"] = [m for m in ("tiny", "base", "small", "medium", "large-v3-turbo") if transcribe.local_model(m)]
    excluded = {}
    for mod in ("soxr", "soundfile", "av"):
        try:
            m = __import__(mod)
            excluded[mod] = "shim" if "aive-shim" in getattr(m, "__version__", "") else "REAL PACKAGE INSTALLED"
        except ImportError:
            excluded[mod] = "absent"
    report["excludedPackages"] = excluded
    return report


def cmd_assets(_args) -> dict:
    from . import assets

    return assets.manifest()


def cmd_autoedit(args) -> dict:
    from . import pipeline

    return pipeline.autoedit(args.project)


def cmd_render(args) -> dict:
    from . import project as project_mod, render

    project = project_mod.load(args.project)
    out = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    return render.render(project, out, "preview" if args.preview else "high")


def cmd_beats(args) -> dict:
    from . import beats

    return beats.analyze(args.music, args.cache)


def main(argv: list[str] | None = None) -> int:
    events.redirect_stdout_to_stderr()
    parser = argparse.ArgumentParser(prog="engine")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("doctor").set_defaults(fn=cmd_doctor)
    sub.add_parser("assets").set_defaults(fn=cmd_assets)
    p = sub.add_parser("autoedit")
    p.add_argument("--project", required=True)
    p.set_defaults(fn=cmd_autoedit)
    p = sub.add_parser("render")
    p.add_argument("--project", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--preview", action="store_true")
    p.set_defaults(fn=cmd_render)
    p = sub.add_parser("beats")
    p.add_argument("--music", required=True)
    p.add_argument("--cache")
    p.set_defaults(fn=cmd_beats)
    args = parser.parse_args(argv)
    try:
        events.result(args.fn(args))
        return 0
    except KeyboardInterrupt:
        events.error("Cancelled")
        return 130
    except Exception as exc:  # report every failure to the UI in one shape
        events.error(str(exc) or type(exc).__name__, traceback.format_exc())
        return 1


if __name__ == "__main__":
    sys.exit(main())
