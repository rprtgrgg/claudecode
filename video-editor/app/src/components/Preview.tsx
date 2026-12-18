import { useEffect, useMemo, useRef } from "react";
import { TITLE_END, TITLE_START, captionAt, cues, timelineWords, titleText } from "../lib/captions";
import { END_LEN, endText, letterboxOn, resolve, templateFor } from "../lib/graphics";
import { isCut } from "../lib/styles";
import { clipAt, layout, totalDuration, type Placed } from "../lib/timeline";
import type { Project, Source } from "../lib/types";

/** CSS for a clip's punch-in / push-in at timeline time t. Same framing maths as the
 *  export (sidecar/engine/render.py zoom_filter): the focus point is mapped into the
 *  letterboxed frame, then the visible window is placed like FFmpeg's crop / zoompan. */
export function zoomTransform(p: Placed | null, src: Source | undefined, frameW: number, frameH: number, t: number): string {
  const z = p?.clip.zoom;
  if (!p || !z || z.scale <= 1.001) return "none";
  const sw = src?.width || frameW, sh = src?.height || frameH;
  const fit = Math.min(frameW / sw, frameH / sh);
  const ox = ((frameW - sw * fit) / 2 + z.x * sw * fit) / frameW;
  const oy = ((frameH - sh * fit) / 2 + z.y * sh * fit) / frameH;
  const dur = Math.max(0.001, p.end - p.start);
  const s = z.type === "push" ? 1 + (z.scale - 1) * Math.min(1, Math.max(0, (t - p.start) / dur)) : z.scale;
  const clamp = (v: number) => Math.min(Math.max(v, 0), s - 1);
  const xn = z.type === "push" ? ox * (s - 1) : clamp(ox * s - 0.5);
  const yn = z.type === "push" ? oy * (s - 1) : clamp(oy * s - 0.5);
  return `translate(${-xn * 100}%, ${-yn * 100}%) scale(${s})`;
}

/** Live stand-in for transitions and end fades: a black or white veil over the video.
 *  Export renders the real transition (cross-dissolve, slide, ...) with FFmpeg. */
export function transitionVeil(placed: Placed[], t: number, fadeEnds: boolean): { color: string; opacity: number } {
  const total = placed.length ? placed[placed.length - 1].end : 0;
  for (let k = 1; k < placed.length; k++) {
    const tr = placed[k].clip.transition;
    if (isCut(tr)) continue;
    const half = Math.min(tr!.duration / 2, 0.45 * (placed[k - 1].end - placed[k - 1].start), 0.45 * (placed[k].end - placed[k].start));
    const d = Math.abs(t - placed[k].start);
    if (half > 0 && d < half) {
      const depth = 1 - d / half; // 1 at the cut, 0 at the edges
      if (tr!.type === "fadeblack") return { color: "#000", opacity: depth };
      if (tr!.type === "fadewhite") return { color: "#fff", opacity: depth };
      return { color: "#000", opacity: depth * 0.45 };
    }
  }
  if (fadeEnds && total > 0) {
    const f = Math.min(0.6, total / 4);
    if (t < f) return { color: "#000", opacity: 1 - t / f };
    if (t > total - f) return { color: "#000", opacity: Math.min(1, (t - (total - f)) / f) };
  }
  return { color: "#000", opacity: 0 };
}

// CSS stand-ins for the LUTs so the preview is live. Export applies the exact .cube LUT.
const PREVIEW_FILTER: Record<string, string> = {
  natural: "contrast(1.05) saturate(1.08)",
  warm: "sepia(0.18) saturate(1.15) contrast(1.04)",
  cool: "hue-rotate(-10deg) saturate(0.95) contrast(1.05) brightness(1.02)",
  "teal-orange": "contrast(1.12) saturate(1.2) sepia(0.12) hue-rotate(-6deg)",
  punchy: "contrast(1.25) saturate(1.4)",
  "film-fade": "contrast(0.88) brightness(1.06) saturate(0.8) sepia(0.08)",
  "night-film": "contrast(0.9) saturate(0.78) hue-rotate(-12deg) brightness(0.97) sepia(0.1)",
  "travel-film": "contrast(0.95) saturate(0.95) sepia(0.14) brightness(1.02)",
  mono: "grayscale(1) contrast(1.25)",
};

interface Props {
  project: Project;
  time: number;
  playing: boolean;
  mediaUrl: (path: string) => string;
  onTime: (t: number) => void;
  onEnded: () => void;
}

export function Preview({ project, time, playing, mediaUrl, onTime, onEnded }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const timeRef = useRef(time);
  const sources = Object.fromEntries(project.sources.map((s) => [s.id, s]));
  const total = totalDuration(project.clips);
  const current = clipAt(project.clips, time);
  const music = project.music;
  const settings = project.settings;

  // Keep the <video> showing the right source frame when not playing (seek / scrub / edit).
  useEffect(() => {
    timeRef.current = time;
    if (playing) return;
    const v = videoRef.current;
    if (!v || !current) return;
    const src = sources[current.clip.sourceId];
    if (!src) return;
    const url = mediaUrl(src.path);
    if (v.dataset.path !== src.path) {
      v.dataset.path = src.path;
      v.src = url;
    }
    const target = current.clip.in + (time - current.start);
    const seek = () => {
      if (Math.abs(v.currentTime - target) > 0.02) v.currentTime = target;
    };
    if (v.readyState >= 1) seek();
    else v.addEventListener("loadedmetadata", seek, { once: true });
  }, [time, playing, current?.clip.id, current?.clip.in, current?.start, project.sources]); // eslint-disable-line react-hooks/exhaustive-deps

  // Playback loop: play each clip's range, then hop to the next one.
  useEffect(() => {
    const v = videoRef.current;
    const m = musicRef.current;
    if (!playing || !v) {
      v?.pause();
      m?.pause();
      return;
    }
    let raf = 0;
    let stopped = false;
    const placed = layout(project.clips);
    let index = Math.max(0, placed.findIndex((p) => timeRef.current >= p.start && timeRef.current < p.end));

    const startClip = (i: number, at: number) => {
      const p = placed[i];
      const src = sources[p.clip.sourceId];
      if (!src) return;
      if (v.dataset.path !== src.path) {
        v.dataset.path = src.path;
        v.src = mediaUrl(src.path);
      }
      const go = () => {
        v.currentTime = p.clip.in + (at - p.start);
        void v.play().catch(() => {});
      };
      if (v.readyState >= 1) go();
      else v.addEventListener("loadedmetadata", go, { once: true });
    };

    if (m && music) {
      const pos = music.offset + timeRef.current;
      m.currentTime = music.loop && music.duration ? pos % music.duration : pos;
      m.volume = Math.min(1, settings.musicVolume * (settings.ducking ? 0.6 : 1));
      void m.play().catch(() => {});
    }
    startClip(index, timeRef.current);

    const tick = () => {
      if (stopped) return;
      const p = placed[index];
      if (p && !v.seeking) {
        const t = p.start + Math.max(0, v.currentTime - p.clip.in);
        if (v.currentTime >= p.clip.out - 0.01 || t >= p.end) {
          index += 1;
          if (index >= placed.length) {
            onTime(total);
            onEnded();
            return;
          }
          startClip(index, placed[index].start);
          onTime(placed[index].start);
        } else {
          onTime(t);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      v.pause();
      m?.pause();
    };
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const aspect = `${settings.width} / ${settings.height}`;
  const veil = transitionVeil(layout(project.clips), time, settings.fadeEnds);
  const captionList = useMemo(
    () => (settings.captions ? cues(timelineWords(project), settings.width, settings.height) : []),
    [project.clips, project.analysis, settings.captions, settings.width, settings.height], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const template = templateFor(settings);
  const title = titleText(project);
  const placed = useMemo(() => (template && template !== "film" ? resolve(project) : []), [project.clips, project.graphics, template]); // eslint-disable-line react-hooks/exhaustive-deps
  const end = template ? endText(settings, template, title) : "";
  const titleWin = template === "film" ? [0.4, Math.min(total - 0.2, 4.4)] : template === "clean" ? [0.15, Math.min(total - 0.2, 3.2)] : [0.15, Math.min(total - 0.2, 2.8)];
  const bar = Math.max(0, (settings.height - settings.width / 2.39) / 2 / settings.height) * 100;
  const underEnd = !!(template && template !== "film" && end && total >= 6 && time >= total - END_LEN);
  const caption = underEnd ? null : captionAt(captionList, time);
  const vertical = settings.width <= settings.height * 1.1;
  const transform = zoomTransform(current, current ? sources[current.clip.sourceId] : undefined, settings.width, settings.height, time);
  return (
    <div className="preview">
      <div className="preview-frame" style={{ aspectRatio: aspect }}>
        {project.clips.length ? (
          <video
            ref={videoRef}
            className="preview-video"
            style={{ filter: PREVIEW_FILTER[settings.colorPreset ?? ""] ?? "none", transform, transformOrigin: "0 0" }}
            playsInline
            preload="auto"
          />
        ) : null}
        {project.clips.length > 0 && !template && time >= TITLE_START && time < TITLE_END && title && (
          <div className={`preview-title${vertical ? " vertical" : ""}`}><span>{title}</span></div>
        )}
        {project.clips.length > 0 && template && (
          <div className={`gfx gfx-${template}${vertical ? " vertical" : ""}`}>
            {letterboxOn(settings) && <><div className="gfx-bar top" style={{ height: `${bar}%` }} /><div className="gfx-bar bottom" style={{ height: `${bar}%` }} /></>}
            {title && time >= titleWin[0] && time < titleWin[1] && (
              <div className="gfx-title" style={template === "film" && settings.titleColor ? { color: settings.titleColor } : undefined}>
                <span>{template === "clean" ? title : title.toUpperCase()}</span>
                {settings.titleSub ? <small>{settings.titleSub}</small> : null}
              </div>
            )}
            {placed.filter((g) => time >= g.start && time < g.end).map((g) =>
              g.type === "lower" ? (
                <div key={`l${g.start}`} className="gfx-lower"><b>{g.text}</b>{g.sub ? <i>{g.sub}</i> : null}</div>
              ) : (
                <div key={`p${g.start}`} className="gfx-pop"><span>{g.text}</span></div>
              ))}
            {end && total >= 6 && time >= total - END_LEN && (
              <div className="gfx-end" style={template === "film" && settings.titleColor ? { color: settings.titleColor } : undefined}>
                <span>{template === "clean" ? end : end.toUpperCase()}</span>
                {template !== "film" && title && end !== title ? <small>{title}</small> : null}
              </div>
            )}
          </div>
        )}
        {caption && (
          <div className={`preview-captions${vertical ? " vertical" : ""}`}>
            {caption.cue.words.map((w, i) => (
              <span key={i} className={i === caption.active ? "on" : undefined}>{w.word} </span>
            ))}
          </div>
        )}
        {project.clips.length ? (
          <div className="preview-veil" style={{ background: veil.color, opacity: veil.opacity }} />
        ) : (
          <div className="preview-empty">
            <p>Your edit will play here.</p>
            <p className="muted">Add videos, then press <b>Auto-edit</b>.</p>
          </div>
        )}
        {music && <audio ref={musicRef} src={mediaUrl(music.path)} preload="auto" loop={music.loop} />}
      </div>
      {project.clips.length > 0 && (
        <div className="preview-caption muted">
          {current ? `${sources[current.clip.sourceId]?.name ?? ""} · ${current.clip.label}` : ""}
          {settings.colorPreset || project.clips.some((c) => !isCut(c.transition))
            ? " · colour and transitions are previewed approximately; export renders them exactly"
            : ""}
        </div>
      )}
    </div>
  );
}
