import { useEffect, useMemo, useRef } from "react";
import { TITLE_END, TITLE_START, captionAt, cues, timelineWords, titleText } from "../lib/captions";
import { endLength, endText, letterboxOn, resolve, templateFor } from "../lib/graphics";
import { HOOK_END, cardBox, cardMotion, exLayout, phrases, planEnd, slideTimes, steps } from "../lib/explainer";
import { isCut } from "../lib/styles";
import { clipAt, layout, totalDuration, type Placed } from "../lib/timeline";
import type { Frame, Project, Source } from "../lib/types";
import type React from "react";

/** CSS for a clip's punch-in / push-in at timeline time t. Same framing maths as the
 *  export (sidecar/engine/render.py zoom_filter): the focus point is mapped into the
 *  letterboxed frame, then the visible window is placed like FFmpeg's crop / zoompan. */
/** How the source sits in the frame: output px = source px * scale + offset (render.py placement). */
export function placement(src: Source | undefined, frame: Frame | undefined, frameW: number, frameH: number) {
  const sw = frame?.box?.[2] || src?.width || frameW, sh = frame?.box?.[3] || src?.height || frameH;
  const diff = Math.abs(sw / sh - frameW / frameH);
  if (!frame && diff > 1e-3 && diff < 0.12 * (frameW / frameH)) frame = { mode: "fill", x: 0.5, y: 0.5 }; // nearly the same shape: no thin bars
  if (frame?.mode === "fill") {
    const fit = Math.max(frameW / sw, frameH / sh);
    const fw = sw * fit, fh = sh * fit;
    const x = Math.min(Math.max(frame.x * fw - frameW / 2, 0), fw - frameW);
    const y = Math.min(Math.max(frame.y * fh - frameH * 0.4, 0), fh - frameH);
    return { fit, ox: -x, oy: -y, fw, fh };
  }
  const fit = Math.min(frameW / sw, frameH / sh);
  return { fit, ox: (frameW - sw * fit) / 2, oy: (frameH - sh * fit) / 2, fw: sw * fit, fh: sh * fit };
}

/** CSS object-fit / object-position that crop the video like the export's "fill" framing. */
export function frameStyle(src: Source | undefined, frame: Frame | undefined, frameW: number, frameH: number): React.CSSProperties {
  const p = placement(src, frame, frameW, frameH);
  if (frame?.box && src?.width && src?.height) {
    // Burned-in bars are cut off: size the whole video so that only the box shows.
    const [bx, by] = frame.box;
    return {
      position: "absolute", objectFit: "fill", maxWidth: "none",
      left: `${((p.ox - bx * p.fit) / frameW) * 100}%`, top: `${((p.oy - by * p.fit) / frameH) * 100}%`,
      width: `${((src.width * p.fit) / frameW) * 100}%`, height: `${((src.height * p.fit) / frameH) * 100}%`,
    };
  }
  if (p.fw <= frameW + 0.5 && p.fh <= frameH + 0.5) return {}; // fitted whole
  const px = p.fw > frameW ? (-p.ox / (p.fw - frameW)) * 100 : 50;
  const py = p.fh > frameH ? (-p.oy / (p.fh - frameH)) * 100 : 50;
  return { objectFit: "cover", objectPosition: `${px}% ${py}%` };
}

export function zoomTransform(p: Placed | null, src: Source | undefined, frameW: number, frameH: number, t: number): string {
  const z = p?.clip.zoom;
  if (!p || !z || z.scale <= 1.001) return "none";
  const sw = src?.width || frameW, sh = src?.height || frameH;
  const [bx, by] = p.clip.frame?.box ?? [0, 0];
  const pl = placement(src, p.clip.frame, frameW, frameH);
  const ox = Math.min(1, Math.max(0, (pl.ox + (z.x * sw - bx) * pl.fit) / frameW));
  const oy = Math.min(1, Math.max(0, (pl.oy + (z.y * sh - by) * pl.fit) / frameH));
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
  onPickWord?: (key: string) => void; // a caption word was clicked: correct it
}

export function Preview({ project, time, playing, mediaUrl, onTime, onEnded, onPickWord }: Props) {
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
        if (p.clip.hold) {
          // Held last frame: show it still and silent (the export freezes it the same way).
          v.pause();
          v.currentTime = Math.max(0, Math.min(p.clip.in, (src.duration || p.clip.in) - 0.05));
          return;
        }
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
    [project.clips, project.analysis, project.wordFixes, settings.captions, settings.width, settings.height], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const template = templateFor(settings);
  const title = titleText(project);
  const placed = useMemo(() => (template && template !== "film" ? resolve(project) : []), [project.clips, project.graphics, template]); // eslint-disable-line react-hooks/exhaustive-deps
  const end = template ? endText(settings, template, title) : "";
  const titleWin = template === "film" ? [0.4, Math.min(total - 0.2, 4.4)] : template === "clean" ? [0.15, Math.min(total - 0.2, 3.2)] : [0.15, Math.min(total - 0.2, 2.8)];
  const bar = Math.max(0, (settings.height - settings.width / 2.39) / 2 / settings.height) * 100;
  const endLen = useMemo(() => endLength(project, total), [project.clips, project.analysis, total]); // eslint-disable-line react-hooks/exhaustive-deps
  const underEnd = !!(template && template !== "film" && template !== "explainer" && end && total >= 6 && time >= total - endLen);
  const ex = template === "explainer";
  const exEnd = useMemo(() => (ex ? planEnd(project, settings, total, title) : null), [ex, project.clips, project.analysis, project.graphics, settings.endCard, settings.endText, total, title]); // eslint-disable-line react-hooks/exhaustive-deps
  const exPhrases = useMemo(() => (ex && settings.captions ? phrases(timelineWords(project)) : []), [ex, project.clips, project.analysis, project.wordFixes, settings.captions]); // eslint-disable-line react-hooks/exhaustive-deps
  const caption = underEnd || ex ? null : captionAt(captionList, time);
  const vertical = settings.width <= settings.height * 1.1;
  const transform = zoomTransform(current, current ? sources[current.clip.sourceId] : undefined, settings.width, settings.height, time);
  return (
    <div className="preview">
      <div className="preview-frame" style={{ aspectRatio: aspect }}>
        {ex && project.clips.length > 0 && <div className="ex-canvas" />}
        {project.clips.length ? (
          <div className={ex ? "ex-card" : "preview-video-box"} style={ex ? exCardStyle(project, sources, settings.width, settings.height, time, total, title, exEnd) : undefined}>
            <video
              ref={videoRef}
              className="preview-video"
              style={{ filter: PREVIEW_FILTER[settings.colorPreset ?? ""] ?? "none", transform, transformOrigin: "0 0",
                ...(ex ? exVideoStyle(project, sources, current?.clip.sourceId, current?.clip.frame?.box, settings.width, settings.height) : frameStyle(current ? sources[current.clip.sourceId] : undefined, current?.clip.frame, settings.width, settings.height)) }}
              playsInline
              preload="auto"
            />
          </div>
        ) : null}
        {ex && project.clips.length > 0 && (
          <ExplainerGfx project={project} width={settings.width} height={settings.height} time={time} total={total}
            title={title} phrases={exPhrases} end={exEnd} />
        )}
        {project.clips.length > 0 && !template && time >= TITLE_START && time < TITLE_END && title && (
          <div className={`preview-title${vertical ? " vertical" : ""}`}><span>{title}</span></div>
        )}
        {project.clips.length > 0 && template && !ex && (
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
            {end && total >= 6 && time >= total - endLen && (
              <div className="gfx-end" style={template === "film" && settings.titleColor ? { color: settings.titleColor } : undefined}>
                <span>{template === "clean" ? end : end.toUpperCase()}</span>
                {template !== "film" && title && end !== title ? <small>{title}</small> : null}
              </div>
            )}
          </div>
        )}
        {caption && (
          <div className={`preview-captions${vertical ? " vertical" : ""}${onPickWord ? " pickable" : ""}`}>
            {caption.cue.words.map((w, i) => (
              <span key={i} className={i === caption.active ? "on" : undefined} title={onPickWord ? "Click to correct this word" : undefined}
                onClick={onPickWord && w.key ? () => onPickWord(w.key!) : undefined}>{w.word}</span>
            )).flatMap((el, i) => (i ? [" ", el] : [el]))}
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

type ExEnd = ReturnType<typeof planEnd> | null;

/** The video inside the explainer card: fills the card (cropped round the middle), burned-in bars cut off. */
function exVideoStyle(project: Project, sources: Record<string, Source>, sourceId: string | undefined,
  box: [number, number, number, number] | undefined, w: number, h: number): React.CSSProperties {
  if (!box || !sourceId) return { objectFit: "cover" };
  const card = cardBox(project, sources, w, h);
  return frameStyle(sources[sourceId], { mode: "fill", x: 0.5, y: 0.45, box }, card.w, card.h);
}

function exCardStyle(project: Project, sources: Record<string, Source>, w: number, h: number, t: number, total: number, title: string, end: ExEnd): React.CSSProperties {
  const box = cardBox(project, sources, w, h);
  const endStart = end?.on ? total - end.len : total + 10;
  const hook = !!title && total >= 6;
  const m = cardMotion(t, slideTimes(project, endStart, hook), endStart, hook);
  const u = Math.min(w, h) / 100;
  return {
    left: `${((box.cx - box.w / 2) / w) * 100}%`, top: `${((box.cy - box.h / 2) / h) * 100}%`,
    width: `${(box.w / w) * 100}%`, height: `${(box.h / h) * 100}%`,
    borderRadius: `${((u * 3.2) / w) * 100}cqw`,
    transform: `translate(${m.x * 100 * (w / box.w)}%, ${((m.y * u * 0.9) / box.h) * 100}%) rotate(${m.angle}rad)`,
  };
}

function ExplainerGfx(props: { project: Project; width: number; height: number; time: number; total: number; title: string;
  phrases: ReturnType<typeof phrases>; end: ExEnd }) {
  const { project, width, height, time, total, title, end } = props;
  const lay = exLayout(width, height);
  const endStart = end?.on ? total - end.len : total;
  const phrase = props.phrases.find((p) => time >= p.start && time < Math.min(p.end, end?.on ? endStart : Infinity));
  const list = steps(project);
  const stepIdx = list.length >= 2 && time < endStart ? list.findIndex((s, k) => time >= s.start && (k + 1 >= list.length || time < list[k + 1].start)) : -1;
  const hook = !!title && total >= 6 && time >= 0.15 && time < HOOK_END + 0.15;
  const words = title.split(/\s+/).filter(Boolean);
  const [bx0, by0, bx1, by1] = lay.box;
  const cardCentre = { left: `${((bx0 + bx1) / 2) * 100}%`, top: `${((by0 + by1) / 2) * 100}%` };
  return (
    <div className={`ex-gfx${lay.vertical ? " vertical" : ""}`}>
      {phrase && (
        <div key={`p${phrase.start}`} className="ex-caption" style={{ top: `${lay.capY * 100}%` }}>
          {phrase.words.map((w, i) => (i === phrase.key ? <b key={i}><i className="h tl" /><i className="h tr" /><i className="h bl" /><i className="h br" />{w}</b> : <span key={i}>{w}</span>))}
        </div>
      )}
      {stepIdx >= 0 && (
        <div className="ex-count" style={{ top: `${lay.countY * 100}%` }}>
          <span key={`n${stepIdx}`}><b>{stepIdx + 1}</b>/{list.length}</span>
          {list.map((_, k) => <i key={k} className={k <= stepIdx ? "on" : undefined} />)}
        </div>
      )}
      {hook && (
        <div className="ex-hook" style={cardCentre}>
          <div className="ex-cube"><i className="top" /><i className="left" /><i className="right" /></div>
          <strong>{words.slice(0, -1).join(" ")} <em>{words[words.length - 1]}</em></strong>
        </div>
      )}
      {end?.on && time >= endStart && (
        end.items.length ? (
          <div className="ex-check" style={cardCentre}>
            {end.heading && <h4>{end.heading}</h4>}
            {end.items.map((item, i) => {
              const done = time >= endStart + 0.45 + 0.35 + 0.45 * i;
              return <div key={i} className={done ? "done" : undefined}><i /><span>{item}</span></div>;
            })}
          </div>
        ) : (
          <div className="ex-hook" style={cardCentre}><strong>{end.heading}</strong></div>
        )
      )}
    </div>
  );
}
