import type { Project } from "../lib/types";

interface Props {
  project: Project;
  busy: boolean;
  onAdd: () => void;
  onRemove: (id: string) => void;
}

function fmt(t?: number) {
  if (t === undefined) return "";
  const m = Math.floor(t / 60);
  return `${m}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
}

export function MediaBin({ project, busy, onAdd, onRemove }: Props) {
  return (
    <aside className="media-bin">
      <div className="panel-head">
        <h3>Media</h3>
        <button onClick={onAdd} disabled={busy}>+ Add videos</button>
      </div>
      {project.sources.length === 0 ? (
        <div className="drop-hint" onClick={onAdd}>
          <p><b>Drop videos here</b></p>
          <p className="muted small">or click to browse. MP4, MOV, MKV, WebM…</p>
        </div>
      ) : (
        <ul className="sources">
          {project.sources.map((s) => {
            const used = project.clips.filter((c) => c.sourceId === s.id).length;
            return (
              <li key={s.id}>
                <div className="src-name" title={s.path}>{s.name}</div>
                <div className="muted small">
                  {s.duration !== undefined ? `${fmt(s.duration)} · ${s.width}×${s.height}` : "not analysed yet"}
                  {used ? ` · ${used} clip${used > 1 ? "s" : ""} used` : ""}
                </div>
                <button className="icon" title="Remove from project" disabled={busy} onClick={() => onRemove(s.id)}>×</button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="privacy muted small">
        Your footage stays on this computer. Only transcript text and timings are sent to Claude.
      </p>
    </aside>
  );
}
