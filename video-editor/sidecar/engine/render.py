"""Export the timeline to a video file with the separate FFmpeg binary.

Graph per clip:  seek+trim the source -> fit into the output frame -> constant fps,
plus its audio (or silence) with 10 ms fades to avoid clicks at the cuts. Clips are
concatenated, the colour preset is applied with lut3d, and the music bed is mixed in,
ducked under speech with sidechaincompress. All of these filters are in LGPL FFmpeg.
"""

from __future__ import annotations

import os
import tempfile

from . import assets, events, ffmpeg

AUDIO_FMT = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo"


def build_command(project: dict, out_path: str, quality: str = "high") -> tuple[list[str], str, float]:
    """Return (ffmpeg args without the binary, filtergraph text, total duration)."""
    settings = project["settings"]
    sources = {s["id"]: s for s in project["sources"]}
    clips = [c for c in project["clips"] if c["out"] - c["in"] > 0.04]
    if not clips:
        raise ValueError("The timeline is empty.")
    width, height, fps = int(settings["width"]), int(settings["height"]), float(settings["fps"])
    if quality == "preview":
        width, height = max(2, width // 3 // 2 * 2), max(2, height // 3 // 2 * 2)

    inputs: list[str] = []
    graph: list[str] = []
    pairs: list[str] = []
    for k, clip in enumerate(clips):
        src = sources[clip["sourceId"]]
        dur = round(clip["out"] - clip["in"], 3)
        inputs += ["-ss", f"{clip['in']:.3f}", "-t", f"{dur:.3f}", "-i", src["path"]]
        if src.get("hasVideo", True):
            graph.append(
                f"[{k}:v]setpts=PTS-STARTPTS,"
                f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
                f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,"
                f"fps={fps},format=yuv420p,trim=duration={dur},setpts=PTS-STARTPTS[v{k}]"
            )
        else:
            graph.append(f"color=c=black:s={width}x{height}:r={fps}:d={dur},format=yuv420p[v{k}]")
        fade = f"afade=t=in:d=0.01,afade=t=out:st={max(0.0, dur - 0.01):.3f}:d=0.01"
        if src.get("hasAudio", True):
            graph.append(
                f"[{k}:a]asetpts=PTS-STARTPTS,{AUDIO_FMT},atrim=duration={dur},"
                f"apad=whole_dur={dur},{fade}[a{k}]"
            )
        else:
            graph.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={dur}[a{k}]")
        pairs.append(f"[v{k}][a{k}]")
    total = round(sum(c["out"] - c["in"] for c in clips), 3)
    graph.append(f"{''.join(pairs)}concat=n={len(clips)}:v=1:a=1[vcat][acat]")

    lut = assets.find("luts", settings.get("colorPreset"))
    if lut and lut.get("path"):
        graph.append(f"[vcat]lut3d=file={ffmpeg.escape_filter_path(lut['path'])}:interp=tetrahedral[vout]")
    else:
        graph.append("[vcat]null[vout]")

    music = project.get("music")
    if music and music.get("path") and os.path.exists(music["path"]):
        m = len(clips)
        inputs += ["-stream_loop", "-1", "-i", music["path"]]
        vol = float(settings.get("musicVolume", 0.35))
        fade_out = max(0.0, total - 2.0)
        graph.append(
            f"[{m}:a]atrim=start={float(music.get('offset', 0)):.3f}:duration={total},asetpts=PTS-STARTPTS,"
            f"{AUDIO_FMT},volume={vol:.3f},afade=t=in:d=0.3,afade=t=out:st={fade_out:.3f}:d=2[mus]"
        )
        if settings.get("ducking", True):
            graph.append("[acat]asplit=2[voice][key]")
            graph.append("[mus][key]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=350[ducked]")
            graph.append("[voice][ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]")
        else:
            graph.append("[acat][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]")
    else:
        graph.append("[acat]anull[aout]")

    encoder = ffmpeg.pick_video_encoder()
    graph_text = ";\n".join(graph)
    out_args = [
        "-map", "[vout]", "-map", "[aout]",
        *ffmpeg.video_encoder_args(encoder, height, quality),
        "-pix_fmt", "yuv420p", "-r", f"{fps}",
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart",
        out_path,
    ]
    return inputs + ["__FILTER__"] + out_args, graph_text, total


def render(project: dict, out_path: str, quality: str = "high") -> dict:
    args, graph_text, total = build_command(project, out_path, quality)
    encoder = ffmpeg.pick_video_encoder()
    info = ffmpeg.build_info()
    if not info.shippable:
        events.warn("This FFmpeg is a GPL/nonfree build: fine for development, but release bundles must use an LGPL build.")
    events.log(f"Encoding {total:.1f} s with {encoder}")
    with tempfile.TemporaryDirectory() as tmp:
        script = os.path.join(tmp, "graph.txt")
        with open(script, "w", encoding="utf-8") as f:
            f.write(graph_text)
        i = args.index("__FILTER__")
        full = args[:i] + ffmpeg.filter_script_args(script) + args[i + 1:]
        ffmpeg.run_with_progress(full, total, lambda p: events.progress("export", p, "Exporting"))
    events.progress("export", 1.0, "Done")
    return {"output": out_path, "duration": total, "encoder": encoder, "size": os.path.getsize(out_path)}

