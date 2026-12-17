import { useEffect, useRef } from "react";
import { isCut } from "../lib/styles";
import { clipAt, layout, totalDuration, type Placed } from "../lib/timeline";
import type { Project } from "../lib/types";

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
  return (
    <div className="preview">
      <div className="preview-frame" style={{ aspectRatio: aspect }}>
        {project.clips.length ? (
          <video
            ref={videoRef}
            className="preview-video"
            style={{ filter: PREVIEW_FILTER[settings.colorPreset ?? ""] ?? "none" }}
            playsInline
            preload="auto"
          />
        ) : null}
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
