import type { Clip, Manifest, Project, Settings } from "../lib/types";

const FORMATS = [
  { label: "Landscape 1080p (16:9)", w: 1920, h: 1080 },
  { label: "Landscape 720p (16:9)", w: 1280, h: 720 },
  { label: "Vertical 1080×1920 (9:16)", w: 1080, h: 1920 },
  { label: "Square 1080 (1:1)", w: 1080, h: 1080 },
];

interface Props {
  project: Project;
  manifest: Manifest | null;
  selected: Clip | null;
  busy: boolean;
  onSettings: (patch: Partial<Settings>) => void;
  onAutoEdit: () => void;
}

export function Inspector({ project, manifest, selected, busy, onSettings, onAutoEdit }: Props) {
  const s = project.settings;
  const format = FORMATS.findIndex((f) => f.w === s.width && f.h === s.height);
  const lut = manifest?.luts.find((l) => l.id === s.colorPreset);
  const transcript = selected
    ? (project.analysis[selected.sourceId]?.transcript ?? []).filter((t) => t.end > selected.in && t.start < selected.out)
    : [];

  return (
    <aside className="inspector">
      <section>
        <h3>Auto-edit</h3>
        <label className="field">
          <span>Target length <b>{Math.round(s.targetDuration)} s</b></span>
          <input type="range" min={10} max={600} step={5} value={s.targetDuration}
            onChange={(e) => onSettings({ targetDuration: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Style brief for Claude</span>
          <textarea rows={3} placeholder="e.g. Upbeat YouTube intro, keep the jokes, cut the tangents"
            value={s.style} onChange={(e) => onSettings({ style: e.target.value })} />
        </label>
        <label className="field">
          <span>Format</span>
          <select value={format} onChange={(e) => { const f = FORMATS[Number(e.target.value)]; onSettings({ width: f.w, height: f.h }); }}>
            {format === -1 && <option value={-1}>{s.width}×{s.height}</option>}
            {FORMATS.map((f, i) => <option key={f.label} value={i}>{f.label}</option>)}
          </select>
        </label>
        <button className="primary wide" disabled={busy || project.sources.length === 0} onClick={onAutoEdit}>
          {project.clips.length ? "Re-run auto-edit" : "Auto-edit"}
        </button>
        {project.clips.length > 0 && <p className="hint">Re-running replaces the timeline. Analysis is cached, so it is quick.</p>}
      </section>

      <section>
        <h3>Look</h3>
        <label className="field">
          <span>Colour preset</span>
          <select value={s.colorPreset ?? ""} onChange={(e) => onSettings({ colorPreset: e.target.value || null })}>
            <option value="">None</option>
            {manifest?.luts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        {lut && <p className="hint">{lut.description}</p>}
      </section>

      <section>
        <h3>Music</h3>
        <label className="field">
          <span>Track</span>
          <select value={s.musicId ?? ""} onChange={(e) => onSettings({ musicId: e.target.value || null })}>
            <option value="">No music</option>
            {manifest?.music.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Volume <b>{Math.round(s.musicVolume * 100)}%</b></span>
          <input type="range" min={0} max={1} step={0.05} value={s.musicVolume}
            onChange={(e) => onSettings({ musicVolume: Number(e.target.value) })} />
        </label>
        <label className="check">
          <input type="checkbox" checked={s.ducking} onChange={(e) => onSettings({ ducking: e.target.checked })} />
          Lower music under speech (ducking)
        </label>
        <label className="check">
          <input type="checkbox" checked={s.beatSync} onChange={(e) => onSettings({ beatSync: e.target.checked })} />
          Cut on the beat (applies on auto-edit)
        </label>
      </section>

      <details>
        <summary>Advanced</summary>
        <label className="check">
          <input type="checkbox" checked={s.useClaude} onChange={(e) => onSettings({ useClaude: e.target.checked })} />
          Use Claude to pick the best parts
        </label>
        <label className="field">
          <span>Silence threshold <b>{Math.round(s.silenceThreshold * 100)}%</b></span>
          <input type="range" min={0.01} max={0.2} step={0.01} value={s.silenceThreshold}
            onChange={(e) => onSettings({ silenceThreshold: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Padding around speech <b>{s.silenceMargin.toFixed(2)} s</b></span>
          <input type="range" min={0} max={1} step={0.05} value={s.silenceMargin}
            onChange={(e) => onSettings({ silenceMargin: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Speech model</span>
          <select value={s.whisperModel} onChange={(e) => onSettings({ whisperModel: e.target.value })}>
            <option value="tiny">Tiny (fastest)</option>
            <option value="base">Base</option>
            <option value="small">Small (more accurate)</option>
          </select>
        </label>
      </details>

      {selected && (
        <section className="clip-info">
          <h3>Selected clip</h3>
          <p className="mono small">{selected.in.toFixed(2)} s → {selected.out.toFixed(2)} s ({(selected.out - selected.in).toFixed(2)} s)</p>
          {selected.reason && <p><span className="muted">Why: </span>{selected.reason}</p>}
          {transcript.length > 0 && <blockquote>{transcript.map((t) => t.text).join(" ")}</blockquote>}
        </section>
      )}

      {project.draft && (
        <section className="draft-info">
          <h3>{project.draft.title || "Draft"}</h3>
          <p className="small">{project.draft.notes}</p>
          <p className="muted small">
            Picked by {project.draft.picker === "claude" ? `Claude (${project.draft.model ?? "API"})` : "the offline picker"}
          </p>
        </section>
      )}
    </aside>
  );
}
