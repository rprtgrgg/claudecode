"""Export the timeline to a video file with the separate FFmpeg binary.

Graph per clip:  seek+trim the source -> fit into the output frame -> constant fps,
plus its audio (or silence) with 10 ms fades to avoid clicks at the cuts. Clips are
joined with hard cuts (concat) or transitions (xfade), the colour preset is applied with
lut3d, and the music bed is mixed in, ducked under speech with sidechaincompress. All of
these filters are in LGPL FFmpeg.

Transitions are centred on the cut and use "handles": a few extra frames of source
beyond each clip's in/out point. So a transition never changes the timeline's length or
where a cut lands (beat sync stays exact). Where the source has no spare frames, the
transition shrinks, down to a hard cut. Audio always cuts cleanly at the edit point.
"""

from __future__ import annotations

import os
import tempfile

import math

from . import graphics, assets, captions, events, explainer, ffmpeg, sfx, styles

# Music and effects add a little on top of the -16 LUFS voice: take 1 dB back and keep true
# peaks under -1 dBTP (sample peaks held at -2 dBFS, 4x oversampled limiter).
FINAL_LIMIT = "volume=-1dB,alimiter=limit=0.794:level=disabled"
AUDIO_FMT = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo"


def plan_transitions(clips: list[dict], sources: dict[str, dict], fps: float) -> list[dict]:
    """Per clip: handle before (hin), handle after (hout), and the xfade into it (or None).

    A transition of duration D into clip k borrows up to D/2 of source after clip k-1's
    out-point and D/2 before clip k's in-point, never more than 45% of either clip (so
    neighbouring transitions can't overlap), snapped to whole frames."""
    plan = [{"hin": 0.0, "hout": 0.0, "xfade": None} for _ in clips]
    frame = 1.0 / fps
    for k in range(1, len(clips)):
        t = clips[k].get("transition") or {}
        name = styles.TRANSITIONS.get(t.get("type", "cut"), (None, None))[1]
        dur = float(t.get("duration") or 0)
        prev, cur = clips[k - 1], clips[k]
        if cur.get("hold") or prev.get("hold"):
            continue  # a held last frame joins with a plain cut
        sp, sc = sources[prev["sourceId"]], sources[cur["sourceId"]]
        if not name or dur < 2 * frame or not sp.get("hasVideo", True) or not sc.get("hasVideo", True):
            continue
        cap = 0.45 * min(prev["out"] - prev["in"], cur["out"] - cur["in"])
        room_after = max(0.0, (sp.get("duration") or prev["out"]) - prev["out"])
        a = math.floor(min(dur / 2, cap, room_after) / frame) * frame
        b = math.floor(min(dur / 2, cap, cur["in"]) / frame) * frame
        if a + b < 2 * frame:
            continue
        plan[k - 1]["hout"], plan[k]["hin"] = round(a, 4), round(b, 4)
        plan[k]["xfade"] = name
    return plan


def _even(x: float) -> int:
    return max(2, int(round(x / 2)) * 2)


FILL_EYE_LINE = 0.40  # a filled (cropped) frame puts the face this far down


def _upscaled(clips: list[dict], sources: dict, width: int, height: int) -> bool:
    """Most of the timeline is footage smaller than the output frame."""
    small = sum(c["out"] - c["in"] for c in clips
                if min(float(sources[c["sourceId"]].get("width") or width), float(sources[c["sourceId"]].get("height") or height))
                < 0.75 * min(width, height))
    return small > 0.5 * sum(c["out"] - c["in"] for c in clips)


def _near_same_shape(sw: float, sh: float, width: int, height: int) -> bool:
    """Nearly the frame's shape (a 464x832 phone clip in 1080x1920): fill it exactly, no thin bars."""
    return abs(sw / sh - width / height) < 0.12 * (width / height) and abs(sw / sh - width / height) > 1e-3


def boxed(src: dict, frame: dict | None) -> tuple[dict, str]:
    """The source as seen inside burned-in black bars (frame["box"]), and the crop that cuts them."""
    box = (frame or {}).get("box")
    if not box:
        return src, ""
    x, y, w, h = (int(v) for v in box)
    return {**src, "width": w, "height": h}, f"crop={w}:{h}:{x}:{y},"


def placement(src: dict, frame: dict | None, width: int, height: int) -> tuple[float, float, float]:
    """How the source sits in the output frame: (scale, x offset, y offset) in output pixels,
    so an output pixel = source pixel * scale + offset. "fill" crops around the face; anything
    else fits the whole picture (with black bars, or a blurred copy behind for "blur").
    With a "box" the source means the picture inside its burned-in bars."""
    src, _ = boxed(src, frame)
    sw, sh = float(src.get("width") or width), float(src.get("height") or height)
    if (frame or {}).get("mode") == "fill" or _near_same_shape(sw, sh, width, height):
        frame = frame if (frame or {}).get("mode") == "fill" else {"x": 0.5, "y": 0.5}
        fit = max(width / sw, height / sh)
        fw, fh = sw * fit, sh * fit
        x = min(max(float(frame.get("x", 0.5)) * fw - width / 2, 0), fw - width)
        y = min(max(float(frame.get("y", 0.45)) * fh - height * FILL_EYE_LINE, 0), fh - height)
        return fit, -x, -y
    fit = min(width / sw, height / sh)
    return fit, (width - sw * fit) / 2, (height - sh * fit) / 2


def frame_filter(k: int, src: dict, frame: dict | None, width: int, height: int) -> tuple[list[str], str]:
    """Graph lines and the label of clip k's picture filling width x height (before fps/zoom)."""
    mode = (frame or {}).get("mode")
    src, crop = boxed(src, frame)
    sw0, sh0 = float(src.get("width") or width), float(src.get("height") or height)
    if mode == "fill" or (mode is None and _near_same_shape(sw0, sh0, width, height)):
        fit, ox, oy = placement(src, frame, width, height)
        sw, sh = float(src.get("width") or width), float(src.get("height") or height)
        fw, fh = max(width, _even(sw * fit)), max(height, _even(sh * fit))
        x, y = int(min(-ox, fw - width)), int(min(-oy, fh - height))
        return [f"[{k}:v]setpts=PTS-STARTPTS,{crop}scale={fw}:{fh},crop={width}:{height}:{x}:{y},setsar=1[f{k}]"], f"f{k}"
    if mode == "blur":
        # Small, blurred, darkened copy behind the whole picture (gblur and colorchannelmixer are LGPL).
        bw, bh = max(2, width // 8 // 2 * 2), max(2, height // 8 // 2 * 2)
        return [
            f"[{k}:v]setpts=PTS-STARTPTS,{crop}split[fb{k}][ff{k}]",
            f"[fb{k}]scale={bw}:{bh}:force_original_aspect_ratio=increase,crop={bw}:{bh},gblur=sigma=5,"
            f"scale={width}:{height},colorchannelmixer=rr=0.5:gg=0.5:bb=0.5,setsar=1[fbb{k}]",
            f"[ff{k}]scale={width}:{height}:force_original_aspect_ratio=decrease,setsar=1[fff{k}]",
            f"[fbb{k}][fff{k}]overlay=(W-w)/2:(H-h)/2,setsar=1[f{k}]",
        ], f"f{k}"
    return [f"[{k}:v]setpts=PTS-STARTPTS,{crop}scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1[f{k}]"], f"f{k}"


def zoom_filter(zoom: dict | None, src: dict, width: int, height: int, fps: float, length: float,
                frame: dict | None = None) -> str:
    """Filters (after the clip is placed in width x height) for a punch-in or push-in.

    zoom["x"], zoom["y"] is the point to zoom towards as a fraction of the source frame;
    it is mapped into the output frame (fitted or filled) first."""
    if not zoom or zoom.get("type") not in ("punch", "push") or float(zoom.get("scale") or 1) <= 1.001:
        return ""
    full_w, full_h = float(src.get("width") or width), float(src.get("height") or height)
    box = (frame or {}).get("box") or [0, 0, full_w, full_h]
    fit, offx, offy = placement(src, frame, width, height)
    # The zoom point is a fraction of the whole source frame; the box (if any) is what's shown.
    px = float(zoom.get("x", 0.5)) * full_w - float(box[0])
    py = float(zoom.get("y", 0.5)) * full_h - float(box[1])
    ox = min(1.0, max(0.0, (offx + px * fit) / width))
    oy = min(1.0, max(0.0, (offy + py * fit) / height))
    scale = float(zoom["scale"])
    if zoom["type"] == "punch":
        zw, zh = _even(width * scale), _even(height * scale)
        x = int(round(min(max(ox * zw - width / 2, 0), zw - width)))
        y = int(round(min(max(oy * zh - height / 2, 0), zh - height)))
        return f",scale={zw}:{zh},crop={width}:{height}:{x}:{y},setsar=1"
    # Push-in: zoompan, on a 2x frame so the slow movement doesn't step pixel by pixel.
    frames = max(1, int(round(length * fps)))
    amount = scale - 1
    return (
        f",scale={width * 2}:{height * 2}"
        f",zoompan=z='1+{amount:.4f}*on/{frames}':x='(iw-iw/zoom)*{ox:.4f}':y='(ih-ih/zoom)*{oy:.4f}'"
        f":d=1:s={width}x{height}:fps={fps},setsar=1"
    )


def build_command(project: dict, out_path: str, quality: str = "high", workdir: str | None = None) -> tuple[list[str], str, float]:
    """Return (ffmpeg args without the binary, filtergraph text, total duration).

    With a `workdir`, files the graph needs (captions) are written there."""
    settings = project["settings"]
    sources = {s["id"]: s for s in project["sources"]}
    clips = [c for c in project["clips"] if c["out"] - c["in"] > 0.04]
    if not clips:
        raise ValueError("The timeline is empty.")
    width, height, fps = int(settings["width"]), int(settings["height"]), float(settings["fps"])
    if quality == "preview":
        width, height = max(2, width // 3 // 2 * 2), max(2, height // 3 // 2 * 2)

    plan = plan_transitions(clips, sources, fps)
    # Explainer look: only the card's window of the frame is seen, so every clip fills that
    # window (cut around the middle) instead of sitting in it with bars.
    card = explainer.card_geometry(project, width, height) if graphics.template_for(settings) == "explainer" else None
    inputs: list[str] = []
    graph: list[str] = []
    lengths: list[float] = []
    for k, clip in enumerate(clips):
        src = sources[clip["sourceId"]]
        dur = round(clip["out"] - clip["in"], 3)
        hin, hout = plan[k]["hin"], plan[k]["hout"]
        length = round(dur + hin + hout, 4)  # video length including transition handles
        lengths.append(length)
        if clip.get("hold"):
            # Held last frame (room for the end card after the last words): one frame, frozen, no sound.
            at = max(0.0, min(clip["in"], float(src.get("duration") or clip["in"])) - 0.15)
            inputs += ["-ss", f"{at:.4f}", "-t", "0.3", "-i", src["path"]]
            lines, placed = frame_filter(k, src, clip.get("frame"), width, height)
            graph += lines
            graph.append(f"[{placed}]fps={fps},trim=end_frame=1,tpad=stop_mode=clone:stop_duration={length + 0.1:.4f},"
                         f"format=yuv420p,trim=duration={length},setpts=PTS-STARTPTS[v{k}]")
            graph.append(f"anullsrc=r=48000:cl=stereo,{AUDIO_FMT},atrim=duration={dur}[a{k}]")
            continue
        inputs += ["-ss", f"{clip['in'] - hin:.4f}", "-t", f"{length:.4f}", "-i", src["path"]]
        if src.get("hasVideo", True):
            if card:
                (cw, ch), (cx, cy) = card["content"], card["crop"]
                box = (clip.get("frame") or {}).get("box")
                lines, placed = frame_filter(k, src, {"mode": "fill", "x": 0.5, "y": 0.45, **({"box": box} if box else {})}, cw, ch)
                lines.append(f"[{placed}]pad={width}:{height}:{cx}:{cy}:color=black,setsar=1[c{k}]")
                placed = f"c{k}"
            else:
                lines, placed = frame_filter(k, src, clip.get("frame"), width, height)
            graph += lines
            graph.append(
                f"[{placed}]fps={fps}{zoom_filter(clip.get('zoom'), src, width, height, fps, length, clip.get('frame'))},"
                f"format=yuv420p,trim=duration={length},setpts=PTS-STARTPTS[v{k}]"
            )
        else:
            graph.append(f"color=c=black:s={width}x{height}:r={fps}:d={length},format=yuv420p[v{k}]")
        fade = f"afade=t=in:d=0.01,afade=t=out:st={max(0.0, dur - 0.01):.3f}:d=0.01"
        if src.get("hasAudio", True):
            graph.append(
                f"[{k}:a]asetpts=PTS-STARTPTS,{AUDIO_FMT},atrim=start={hin:.4f}:duration={dur},"
                f"asetpts=PTS-STARTPTS,apad=whole_dur={dur},{fade}[a{k}]"
            )
        else:
            graph.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={dur}[a{k}]")
    total = round(sum(c["out"] - c["in"] for c in clips), 3)

    # Video: join clip by clip with a hard cut or a centred transition.
    acc, acc_len = "v0", lengths[0]
    for k in range(1, len(clips)):
        if plan[k]["xfade"]:
            d = plan[k - 1]["hout"] + plan[k]["hin"]
            graph.append(
                f"[{acc}][v{k}]xfade=transition={plan[k]['xfade']}:duration={d:.4f}:offset={acc_len - d:.4f}[x{k}]"
            )
            acc_len += lengths[k] - d
        else:
            graph.append(f"[{acc}][v{k}]concat=n=2:v=1:a=0[x{k}]")
            acc_len += lengths[k]
        acc = f"x{k}"
    # Frame rounding can leave the picture a few frames short of the sound: hold the last frame.
    graph.append(f"[{acc}]tpad=stop_mode=clone:stop_duration=1,trim=duration={total:.4f},setpts=PTS-STARTPTS[vcat]")
    graph.append(f"{''.join(f'[a{k}]' for k in range(len(clips)))}concat=n={len(clips)}:v=0:a=1[acat0]")

    voice = "acat0"
    if settings.get("levelAudio", True):
        # Even out the speech: quiet and loud takes end up at the same loudness (-16 LUFS,
        # the usual level for online video), then back to the mixing format.
        graph.append(f"[acat0]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,{AUDIO_FMT}[alevel]")
        voice = "alevel"
    ends = min(0.6, total / 4) if settings.get("fadeEnds") else 0.0
    if ends > 0:
        graph.append(f"[{voice}]afade=t=in:d={ends:.3f},afade=t=out:st={total - ends:.3f}:d={ends:.3f}[acat]")
    else:
        graph.append(f"[{voice}]anull[acat]")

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
            graph.append("[voice][ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[amix]")
        else:
            graph.append("[acat][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[amix]")
    else:
        graph.append("[acat]anull[amix]")
    # Sound effects (whooshes, pops, risers) under the voice, made by sfx.py as one track.
    effects = sfx.write(project, total, captions.title_text(project), os.path.join(workdir, "sfx.wav")) if workdir else []
    if effects:
        s_in = inputs.count("-i")
        inputs += ["-i", os.path.join(workdir, "sfx.wav")]
        graph.append(f"[{s_in}:a]{AUDIO_FMT},atrim=duration={total:.4f}[fx]")
        graph.append(f"[amix][fx]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,{FINAL_LIMIT}[aout]")
    else:
        graph.append(f"[amix]{FINAL_LIMIT}[aout]")

    # Picture: colour, then (explainer look) the floating card over the dark canvas, then fades,
    # grain, letterbox, captions and motion graphics.
    lut = assets.find("luts", settings.get("colorPreset"))
    pre = [f"lut3d=file={ffmpeg.escape_filter_path(lut['path'])}:interp=tetrahedral"] if lut and lut.get("path") else []
    vf = []
    picture = "vcat"
    if graphics.template_for(settings) == "explainer" and workdir:
        geo = explainer.card_geometry(project, width, height)
        images = explainer.write_images(workdir, width, height, geo)
        first = inputs.count("-i")  # index of the first image input
        inputs += explainer.image_inputs(images, fps, total)
        graph.append(f"[vcat]{','.join(pre) or 'null'}[vgraded]")
        graph += explainer.card_filters(project, width, height, fps, total, captions.title_text(project),
                                        "vgraded", first, first + 1, first + 2, "vcard")
        picture, pre = "vcard", []
    vf += pre
    if ends > 0:
        vf += [f"fade=t=in:d={ends:.3f}", f"fade=t=out:st={total - ends:.3f}:d={ends:.3f}"]
    vf += graphics.video_filters(settings, width, height)  # film grain and letterbox, under the text
    want_captions = bool(settings.get("captions", True))
    if workdir and (want_captions or captions.title_text(project) or graphics.template_for(settings)):
        made = captions.prepare(project, width, height, (width, height), workdir, want_captions, total)
        if made:
            vf.append(f"subtitles=filename={ffmpeg.escape_filter_path(made[0])}:fontsdir={ffmpeg.escape_filter_path(made[1])}")
        elif (want_captions and captions.timeline_words(project)) or captions.title_text(project):
            events.warn("Captions and the title were skipped: no bold system font was found.")
    graph.append(f"[{picture}]{','.join(vf) or 'null'}[vout]")

    encoder = ffmpeg.pick_video_encoder()
    graph_text = ";\n".join(graph)
    out_args = [
        "-map", "[vout]", "-map", "[aout]",
        *ffmpeg.video_encoder_args(encoder, min(width, height), quality, upscaled=_upscaled(clips, sources, width, height)),
        "-pix_fmt", "yuv420p", "-r", f"{fps}",
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart",
        out_path,
    ]
    return inputs + ["__FILTER__"] + out_args, graph_text, total


def render(project: dict, out_path: str, quality: str = "high") -> dict:
    encoder = ffmpeg.pick_video_encoder()
    info = ffmpeg.build_info()
    if not info.shippable:
        events.warn("This FFmpeg is a GPL/nonfree build: fine for development, but release bundles must use an LGPL build.")
    with tempfile.TemporaryDirectory() as tmp:
        args, graph_text, total = build_command(project, out_path, quality, workdir=tmp)
        events.log(f"Encoding {total:.1f} s with {encoder}")
        script = os.path.join(tmp, "graph.txt")
        with open(script, "w", encoding="utf-8") as f:
            f.write(graph_text)
        i = args.index("__FILTER__")
        full = args[:i] + ffmpeg.filter_script_args(script) + args[i + 1:]
        ffmpeg.run_with_progress(full, total, lambda p: events.progress("export", p, "Exporting"))
    events.progress("export", 1.0, "Done")
    return {"output": out_path, "duration": total, "encoder": encoder, "size": os.path.getsize(out_path)}

