import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExportDialog, SettingsDialog } from "./components/Dialogs";
import { Inspector } from "./components/Inspector";
import { CaptionEditor } from "./components/CaptionEditor";
import { MediaBin } from "./components/MediaBin";
import { Preview } from "./components/Preview";
import { TimelinePanel } from "./components/TimelinePanel";
import { engine, getBridge, type Bridge } from "./lib/bridge";
import { moveClip, removeClip, resizeClip, splitAt, totalDuration } from "./lib/timeline";
import { setAllTransitions, setTransition, styleSettings } from "./lib/styles";
import { emptyProject, type EngineEvent, type Manifest, type Music, type Project, type Settings, type Transition, type Word, type Zoom } from "./lib/types";

const VIDEO_EXT = /\.(mp4|mov|m4v|mkv|webm|avi|mts|m2ts|3gp)$/i;
const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const uid = () => crypto.randomUUID().slice(0, 8);

interface Job {
  label: string;
  pct: number;
  message: string;
  cancel?: () => void;
}

export default function App() {
  const [bridge, setBridge] = useState<Bridge | null>(null);
  const [projectPath, setProjectPath] = useState<string | null>(null);
  const [project, setProject] = useState<Project>(() => emptyProject(uid()));
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [job, setJob] = useState<Job | null>(null);
  const [notices, setNotices] = useState<{ level: "info" | "warn" | "error"; text: string }[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [summary, setSummary] = useState<string[] | null>(null);
  const [exportState, setExportState] = useState<{ running: boolean; pct: number; out: string | null }>({ running: false, pct: 0, out: null });
  const undo = useRef<Project[]>([]);
  const redo = useRef<Project[]>([]);

  const notify = (level: "info" | "warn" | "error", text: string) =>
    setNotices((n) => [...n.slice(-4), { level, text }]);

  // ---------------------------------------------------------------- startup
  useEffect(() => {
    void (async () => {
      const b = await getBridge();
      setBridge(b);
      setProjectPath(await b.createProject());
      try {
        const m = await engine<Manifest>(["assets"]);
        setManifest(m);
        // New projects start in the Talking head style (the app's main use); any style can be picked.
        const head = m.styles.find((x) => x.id === "headshot");
        if (head) {
          setProject((p) => (p.sources.length || p.settings.stylePreset ? p : { ...p, settings: { ...p.settings, ...styleSettings(m, head) } }));
        }
        await b.allowMedia(m.music.map((t) => t.path));
      } catch (e) {
        notify("error", `Could not start the engine: ${(e as Error).message}`);
      }
    })();
  }, []);

  // ---------------------------------------------------------------- editing with undo
  const edit = useCallback((next: Project | ((p: Project) => Project)) => {
    setProject((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      if (value === prev) return prev;
      undo.current.push(prev);
      if (undo.current.length > 200) undo.current.shift();
      redo.current = [];
      return value;
    });
  }, []);

  const undoEdit = () => setProject((p) => {
    const prev = undo.current.pop();
    if (!prev) return p;
    redo.current.push(p);
    return prev;
  });
  const redoEdit = () => setProject((p) => {
    const next = redo.current.pop();
    if (!next) return p;
    undo.current.push(p);
    return next;
  });

  const sources = useMemo(() => Object.fromEntries(project.sources.map((s) => [s.id, s])), [project.sources]);
  const total = totalDuration(project.clips);
  const selected = project.clips.find((c) => c.id === selectedId) ?? null;

  // Persist so the engine (and a future "open project") sees the latest edit.
  useEffect(() => {
    if (!bridge || !projectPath) return;
    const t = setTimeout(() => void bridge.saveProject(projectPath, project), 400);
    return () => clearTimeout(t);
  }, [bridge, projectPath, project]);

  // ---------------------------------------------------------------- media
  const addFiles = useCallback(async (paths: string[]) => {
    if (!bridge) return;
    const videos = paths.filter((p) => VIDEO_EXT.test(p));
    if (videos.length < paths.length) notify("warn", "Some files were skipped (not a supported video type).");
    if (!videos.length) return;
    await bridge.allowMedia(videos);
    edit((p) => {
      const known = new Set(p.sources.map((s) => s.path));
      const added = videos.filter((v) => !known.has(v)).map((path) => ({ id: `s${uid()}`, path, name: baseName(path) }));
      return added.length ? { ...p, sources: [...p.sources, ...added] } : p;
    });
  }, [bridge, edit]);

  useEffect(() => (bridge ? bridge.onFileDrop((paths) => void addFiles(paths)) : undefined), [bridge, addFiles]);

  const removeSource = (id: string) =>
    edit((p) => ({ ...p, sources: p.sources.filter((s) => s.id !== id), clips: p.clips.filter((c) => c.sourceId !== id) }));

  // ---------------------------------------------------------------- engine jobs
  const runJob = async <T,>(label: string, args: string[]): Promise<T | null> => {
    if (!bridge) return null;
    const onEvent = (e: EngineEvent) => {
      if (e.type === "progress") setJob((j) => (j ? { ...j, pct: e.pct ?? j.pct, message: e.message || j.message } : j));
      if (e.type === "log" && e.level === "warn") notify("warn", e.message);
    };
    const run = bridge.runEngine<T>(args, onEvent);
    setJob({ label, pct: 0, message: "Starting…", cancel: run.cancel });
    try {
      return await run.result;
    } catch (e) {
      notify("error", (e as Error).message);
      return null;
    } finally {
      setJob(null);
    }
  };

  const autoEdit = async () => {
    if (!bridge || !projectPath) return;
    setPlaying(false);
    await bridge.saveProject(projectPath, project);
    const result = await runJob<Project>("Auto-editing", ["autoedit", "--project", projectPath]);
    if (result) {
      edit(result);
      setTime(0);
      setSelectedId(null);
      const lines = result.draft?.summary?.lines;
      if (lines?.length) setSummary(lines);
      else notify("info", `Draft ready: ${result.clips.length} clips, ${totalDuration(result.clips).toFixed(1)} s.`);
    }
  };

  const changeSettings = async (patch: Partial<Settings>, quiet = false) => {
    // Switching music after a draft: fetch the new track's beats first, so the settings,
    // the music bed and any transition change land as ONE undo step.
    let music: Music | null | undefined; // undefined = leave the music bed as it is
    const musicChanged = "musicId" in patch && patch.musicId !== (project.music?.id ?? null) && project.clips.length > 0;
    if (musicChanged) {
      const track = manifest?.music.find((m) => m.id === patch.musicId);
      music = null;
      if (track) {
        const info = await engine<{ bpm: number; beats: number[]; duration: number }>(["beats", "--music", track.path]).catch(() => null);
        if (info) music = { id: track.id, name: track.name, path: track.path, offset: info.beats[0] ?? 0, bpm: info.bpm, beats: info.beats, duration: info.duration, loop: track.loop };
      }
    }
    edit((p) => ({
      ...p,
      settings: { ...p.settings, ...patch },
      clips: patch.transition ? setAllTransitions(p.clips, patch.transition) : p.clips,
      ...(music !== undefined ? { music } : {}),
    }));
    if (musicChanged && music && project.settings.beatSync && !quiet) {
      notify("info", "Re-run auto-edit to snap the cuts to the new track's beat.");
    }
  };

  const pickStyle = (id: string | null) => {
    if (!manifest) return;
    const style = manifest.styles.find((x) => x.id === id);
    if (!style) {
      void changeSettings({ stylePreset: null });
      return;
    }
    if (style.id === project.settings.stylePreset) return;
    void changeSettings(styleSettings(manifest, style), true);
    if (project.clips.length) {
      notify("info", `${style.name}: look, music and transitions updated. Re-run auto-edit to re-pace and re-pick clips for this style.`);
    }
  };

  const doExport = async (quality: "high" | "preview") => {
    if (!bridge || !projectPath) return;
    const out = await bridge.pickExportPath(`${(project.draft?.title || "edit").replace(/[^\w\- ]+/g, "").trim() || "edit"}.mp4`);
    if (!out) return;
    setPlaying(false);
    await bridge.saveProject(projectPath, project);
    setExportState({ running: true, pct: 0, out: null });
    const run = bridge.runEngine<{ output: string }>(
      ["render", "--project", projectPath, "--out", out, ...(quality === "preview" ? ["--preview"] : [])],
      (e) => {
        if (e.type === "progress" && e.pct !== null) setExportState((s) => ({ ...s, pct: e.pct ?? s.pct }));
        if (e.type === "log" && e.level === "warn") notify("warn", e.message);
      },
    );
    try {
      const res = await run.result;
      setExportState({ running: false, pct: 1, out: res.output });
    } catch (e) {
      setExportState({ running: false, pct: 0, out: null });
      notify("error", `Export failed: ${(e as Error).message}`);
    }
  };

  // ---------------------------------------------------------------- timeline ops
  // Only record an undo step when the clips really changed.
  const editClips = (fn: (clips: Project["clips"]) => Project["clips"]) =>
    edit((p) => {
      const clips = fn(p.clips);
      return clips === p.clips ? p : { ...p, clips };
    });
  const onResize = (id: string, dir: "left" | "right", start: number, end: number) =>
    editClips((c) => resizeClip(c, sources, id, dir, start, end));
  const onMove = (id: string, start: number, end: number) => editClips((c) => moveClip(c, id, start, end));
  const onClipTransition = (id: string, t: Transition) => editClips((c) => setTransition(c, id, t));
  const onClipZoom = (id: string, z: Zoom | null) =>
    editClips((cs) => cs.map((c) => {
      if (c.id !== id) return c;
      const { zoom: _old, ...rest } = c; // eslint-disable-line @typescript-eslint/no-unused-vars
      return z ? { ...rest, zoom: z } : rest;
    }));
  // A corrected caption word: stored by fixKey for preview and export; the same word in a
  // pop-up, name label or the spoken title nearby is corrected with it.
  const fixWord = (w: Word, text: string) => {
    if (!w.key) return;
    const old = w.word;
    const swap = (s: string) => {
      if (!old.trim()) return s;
      const esc = old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc}(?=$|[^\\p{L}\\p{N}])`, "giu");
      return s.replace(re, (_m, pre: string) => pre + text).split(/\s+/).filter(Boolean).join(" ");
    };
    edit((p) => {
      const fixes = { ...(p.wordFixes ?? {}) };
      if (text === (w.heard ?? "")) delete fixes[w.key!];
      else fixes[w.key!] = text;
      let t0 = 0;
      const starts: Record<string, number> = {};
      for (const c of p.clips) { starts[c.id] = t0; t0 += c.out - c.in; }
      const graphics = p.graphics?.map((g) => {
        const at = (starts[g.clipId] ?? -99) + g.at;
        return Math.abs(at - w.start) <= 2.5 && text ? { ...g, text: swap(g.text) } : g;
      });
      const spokenTitle = p.spokenTitle && w.start < 20 && text ? swap(p.spokenTitle) : p.spokenTitle;
      return { ...p, wordFixes: fixes, ...(graphics ? { graphics } : {}), ...(p.spokenTitle !== undefined ? { spokenTitle } : {}) };
    });
  };
  const [captionKey, setCaptionKey] = useState<string | null>(null);
  const seekTo = (t: number) => { setPlaying(false); setTime(Math.max(0, Math.min(total, t))); };

  const split = () => editClips((c) => splitAt(c, time, () => `clip-${uid()}`));
  const del = () => {
    if (!selectedId) return;
    editClips((c) => removeClip(c, selectedId));
    setSelectedId(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || showSettings || showExport) return;
      const mod = e.metaKey || e.ctrlKey;
      if (e.code === "Space") { e.preventDefault(); if (total > 0) setPlaying((p) => !p); }
      else if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redoEdit(); else undoEdit(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redoEdit(); }
      else if (e.key === "s" || e.key === "S") { if (!mod) split(); }
      else if (e.key === "Delete" || e.key === "Backspace") del();
      else if (e.key === "Home") setTime(0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------------------------------------------------------------- render
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">✂︎ <b>AI Video Editor</b> <span className="muted small" title="App version and build number">v{__APP_VERSION__} · build {__BUILD_ID__}</span></div>
        <input className="project-name" value={project.name} onChange={(e) => edit((p) => ({ ...p, name: e.target.value }))} />
        <div className="spacer" />
        {!bridge?.isNative && <span className="badge">Browser demo</span>}
        <button onClick={undoEdit} title="Undo (Ctrl/Cmd+Z)">Undo</button>
        <button onClick={redoEdit} title="Redo (Ctrl/Cmd+Shift+Z)">Redo</button>
        <button onClick={() => setShowSettings(true)}>Settings</button>
        <button className="primary" disabled={!project.clips.length || !!job} onClick={() => { setExportState({ running: false, pct: 0, out: null }); setShowExport(true); }}>
          Export
        </button>
      </header>

      <main className="workspace">
        <MediaBin project={project} busy={!!job} onAdd={async () => bridge && addFiles(await bridge.pickVideos())} onRemove={removeSource} />
        <section className="stage">
          {bridge && (
            <Preview project={project} time={time} playing={playing} mediaUrl={bridge.mediaUrl}
              onTime={setTime} onEnded={() => setPlaying(false)}
              onPickWord={(key) => { setPlaying(false); setCaptionKey(key); }} />
          )}
          <div className="transport">
            <button onClick={() => setTime(0)} disabled={!total} title="Go to start (Home)">⏮</button>
            <button className="play" onClick={() => setPlaying((p) => !p)} disabled={!total} title="Play / pause (Space)">{playing ? "❚❚" : "▶"}</button>
            <button onClick={split} disabled={!total} title="Split at playhead (S)">Split</button>
            <button onClick={del} disabled={!selectedId} title="Delete selected clip (Delete)">Delete</button>
          </div>
          {project.clips.length > 0 && (
            <CaptionEditor project={project} time={time} editKey={captionKey} onEditKey={setCaptionKey}
              onSeek={seekTo} onFix={fixWord} />
          )}
        </section>
        <Inspector project={project} manifest={manifest} selected={selected} busy={!!job} onSettings={changeSettings} onStyle={pickStyle} onClipTransition={onClipTransition} onClipZoom={onClipZoom} onAutoEdit={autoEdit} />
      </main>

      <footer className="timeline-area">
        {project.clips.length ? (
          <TimelinePanel project={project} time={time} selectedId={selectedId} onSelect={setSelectedId}
            onSeek={(t) => { setPlaying(false); setTime(Math.max(0, Math.min(total, t))); }}
            onResize={onResize} onMove={onMove} />
        ) : (
          <div className="timeline-empty muted">The timeline appears here after auto-edit.</div>
        )}
      </footer>

      {job && (
        <div className="job">
          <div className="job-head"><b>{job.label}</b><span className="muted">{job.message}</span>
            {job.cancel && <button onClick={job.cancel}>Cancel</button>}</div>
          <div className="progress"><div className="progress-fill" style={{ width: `${Math.round(job.pct * 100)}%` }} /></div>
        </div>
      )}

      <div className="notices">
        {notices.map((n, i) => (
          <div key={i} className={`notice ${n.level}`} onClick={() => setNotices((all) => all.filter((_, k) => k !== i))}>{n.text}</div>
        ))}
      </div>

      {summary && (
        <div className="modal-backdrop" onClick={() => setSummary(null)}>
          <div className="modal summary-card" onClick={(e) => e.stopPropagation()}>
            <h3>What the auto-edit did</h3>
            <ul className="summary-lines">
              {summary.map((line, i) => <li key={i} className={line.startsWith("Problem") || line.startsWith("No ") ? "problem" : ""}>{line}</li>)}
            </ul>
            <p className="muted small">This list stays in the panel on the right. Press play to watch the edit.</p>
            <div className="row-end"><button className="primary" onClick={() => setSummary(null)}>Got it</button></div>
          </div>
        </div>
      )}
      {showSettings && <SettingsDialog onClose={() => setShowSettings(false)} />}
      {showExport && (
        <ExportDialog onClose={() => setShowExport(false)} onExport={doExport} exporting={exportState.running}
          progress={exportState.pct} result={exportState.out} />
      )}
    </div>
  );
}
