// "Fix captions": every caption line of the edit, word by word. Click a word to correct it
// (Enter saves, Esc cancels, an empty box removes the word). Corrections are stored in
// project.wordFixes and used by both the preview and the export.

import { useEffect, useMemo, useRef, useState } from "react";
import { cues, timelineWords } from "../lib/captions";
import type { Project, Word } from "../lib/types";

interface Props {
  project: Project;
  time: number;
  editKey: string | null; // a word picked in the preview
  onEditKey: (key: string | null) => void;
  onSeek: (t: number) => void;
  onFix: (word: Word, text: string) => void;
}

function clock(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CaptionEditor({ project, time, editKey, onEditKey, onSeek, onFix }: Props) {
  const { settings } = project;
  const lines = useMemo(
    () => cues(timelineWords(project), settings.width, settings.height),
    [project.clips, project.analysis, project.wordFixes, settings.width, settings.height], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const fixedCount = Object.keys(project.wordFixes ?? {}).length;

  const editing = useMemo(() => {
    for (const line of lines) for (const w of line.words) if (w.key && w.key === editKey) return w;
    return null;
  }, [lines, editKey]);

  useEffect(() => {
    if (!editing) return;
    setDraft(editing.word);
    listRef.current?.querySelector(`[data-key="${CSS.escape(editing.key!)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings.captions || !lines.length) return null;

  const save = (w: Word) => {
    const text = draft.split(/\s+/).filter(Boolean).join(" ");
    if (text !== w.word) onFix(w, text);
    onEditKey(null);
  };

  return (
    <details className="caption-editor" open>
      <summary>
        Fix captions <span className="muted">— click a word to correct it{fixedCount ? ` · ${fixedCount} fixed` : ""}</span>
      </summary>
      <div className="caption-lines" ref={listRef}>
        {lines.map((line) => {
          const now = time >= line.start && time < line.end;
          return (
            <div key={`${line.start}`} className={`caption-line${now ? " now" : ""}`}>
              <button className="caption-time mono" title="Go to this line" onClick={() => onSeek(line.start)}>{clock(line.start)}</button>
              <span className="caption-words">
                {line.words.map((w) =>
                  w.key && w.key === editKey ? (
                    <input key={w.key} data-key={w.key} className="caption-input" autoFocus value={draft}
                      size={Math.max(3, draft.length + 1)}
                      onChange={(e) => setDraft(e.target.value)}
                      onBlur={() => save(w)}
                      onKeyDown={(e) => {
                        e.stopPropagation(); // keep Space/Delete for the text box, not the player
                        if (e.key === "Enter") save(w);
                        if (e.key === "Escape") onEditKey(null);
                      }} />
                  ) : (
                    <button key={w.key ?? `${w.start}`} data-key={w.key}
                      className={`caption-word${w.heard !== undefined && w.word !== w.heard ? " fixed" : ""}`}
                      title={w.heard !== undefined && w.word !== w.heard ? `Heard as “${w.heard}”` : "Click to correct"}
                      onClick={() => { onSeek(w.start); onEditKey(w.key ?? null); }}>
                      {w.word}
                    </button>
                  ))}
              </span>
            </div>
          );
        })}
      </div>
      <p className="muted small">Enter saves · Esc cancels · clear the box to remove a word · Undo (Ctrl+Z) brings a word back.</p>
    </details>
  );
}
