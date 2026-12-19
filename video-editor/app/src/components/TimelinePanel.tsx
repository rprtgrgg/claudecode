import { Timeline, type TimelineState } from "@xzdarcy/react-timeline-editor";
import type { TimelineAction, TimelineRow } from "@xzdarcy/timeline-engine";
import "@xzdarcy/react-timeline-editor/dist/react-timeline-editor.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { beatsOnTimeline, canResize, layout, totalDuration } from "../lib/timeline";
import { TRANSITIONS } from "../lib/styles";
import type { Project } from "../lib/types";

interface Props {
  project: Project;
  time: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onSeek: (t: number) => void;
  onResize: (id: string, dir: "left" | "right", start: number, end: number) => void;
  onMove: (id: string, start: number, end: number) => void;
}

const effects = {
  clip: { id: "clip", name: "Clip" },
  music: { id: "music", name: "Music" },
};

function fmt(t: number) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function TimelinePanel({ project, time, selectedId, onSelect, onSeek, onResize, onMove }: Props) {
  const ref = useRef<TimelineState>(null);
  const [zoom, setZoom] = useState(90); // px per 2 s
  const sources = useMemo(() => Object.fromEntries(project.sources.map((s) => [s.id, s])), [project.sources]);
  const total = totalDuration(project.clips);
  const beats = project.music ? beatsOnTimeline(project.music.beats, project.music.offset, total) : [];

  const fromProject = useMemo<TimelineRow[]>(() => {
    const video: TimelineRow = {
      id: "video",
      actions: layout(project.clips).map((p) => ({
        id: p.clip.id,
        start: p.start,
        end: p.end,
        effectId: "clip",
        selected: p.clip.id === selectedId,
        minStart: 0,
      })),
    };
    const music: TimelineRow = {
      id: "music",
      rowHeight: 36,
      actions: project.music && total > 0
        ? [{ id: "music", start: 0, end: total, effectId: "music", movable: false, flexible: false }]
        : [],
    };
    return [video, music];
  }, [project.clips, project.music, selectedId, total]);

  // The editor mutates its own copy while dragging; we re-sync from the project after.
  const [rows, setRows] = useState(fromProject);
  useEffect(() => setRows(fromProject), [fromProject]);

  useEffect(() => {
    ref.current?.setTime(time);
  }, [time]);

  const clipsById = useMemo(() => Object.fromEntries(project.clips.map((c) => [c.id, c])), [project.clips]);

  const renderAction = (action: TimelineAction) => {
    if (action.effectId === "music") {
      return (
        <div className="tl-music" title={`${project.music?.name} · ${project.music?.bpm.toFixed(0)} BPM`}>
          {beats.map((b, i) => (
            <span key={i} className="tl-beat" style={{ left: `${(b / total) * 100}%` }} />
          ))}
          <span className="tl-music-label">♪ {project.music?.name}</span>
        </div>
      );
    }
    const clip = clipsById[action.id];
    if (!clip) return null;
    return (
      <div className={`tl-clip${action.id === selectedId ? " selected" : ""}`} title={clip.reason}>
        {clip.transition && clip.transition.type !== "cut" && (
          <span className="tl-transition" title={`${TRANSITIONS.find((t) => t.id === clip.transition!.type)?.label} · ${clip.transition.duration.toFixed(2)} s`} />
        )}
        <span className="tl-clip-src">{sources[clip.sourceId]?.name}</span>
        <span className="tl-clip-label">{clip.label}</span>
      </div>
    );
  };

  return (
    <div className="timeline-panel">
      <div className="timeline-toolbar">
        <span className="mono">{fmt(time)} / {fmt(total)}</span>
        <span className="muted">{project.clips.length} clips{project.music ? ` · ${project.music.bpm.toFixed(0)} BPM` : ""}</span>
        <span className="spacer" />
        <span className="muted small">Drag to reorder · drag edges to trim · S split · Del delete · Space play</span>
        <label className="zoom">
          Zoom
          <input type="range" min={30} max={300} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
        </label>
      </div>
      <Timeline
        ref={ref}
        style={{ width: "100%", height: "100%" }}
        editorData={rows}
        effects={effects}
        scale={2}
        scaleWidth={zoom}
        scaleSplitCount={4}
        startLeft={16}
        rowHeight={64}
        minScaleCount={Math.ceil(total / 2) + 4}
        autoScroll
        gridSnap={false}
        dragLine
        getActionRender={renderAction}
        getScaleRender={(s) => <span className="tl-scale">{fmt(s)}</span>}
        onChange={(data) => setRows(data as TimelineRow[])}
        onActionResizing={({ action, dir, start, end }) =>
          action.effectId === "clip" ? canResize(project.clips, sources, action.id, dir, start, end) : false
        }
        onActionResizeEnd={({ action, dir, start, end }) => {
          if (action.effectId === "clip") onResize(action.id, dir, start, end);
          setRows(fromProject); // snap back if the edit was a no-op; real edits re-sync anyway
        }}
        onActionMoveEnd={({ action, start, end }) => {
          if (action.effectId === "clip") onMove(action.id, start, end);
          setRows(fromProject);
        }}
        onClickActionOnly={(_e, { action, time: t }) => {
          if (action.effectId === "clip") onSelect(action.id);
          onSeek(t);
        }}
        onClickRow={(e, { time: t }) => {
          // Clicks on a clip bubble up to its row: only clear the selection on empty space.
          if ((e.target as HTMLElement).closest(".timeline-editor-action")) return;
          onSelect(null);
          onSeek(t);
        }}
        onClickTimeArea={(t) => {
          onSeek(t);
          return true;
        }}
        onCursorDrag={(t) => onSeek(t)}
        onCursorDragEnd={(t) => onSeek(t)}
      />
    </div>
  );
}
