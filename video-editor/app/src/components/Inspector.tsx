import { BEAT_GRID, TRANSITIONS, isCut } from "../lib/styles";
import { titleText } from "../lib/captions";
import { templateFor } from "../lib/graphics";
import type { CaptionLanguage, Clip, GraphicsLook, Manifest, Project, Settings, TightenMode, Transition, TransitionType, Zoom, ZoomLevel } from "../lib/types";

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
  onStyle: (id: string | null) => void;
  onClipTransition: (id: string, t: Transition) => void;
  onClipZoom: (id: string, z: Zoom | null) => void;
  onAutoEdit: () => void;
}

const ZOOM_SCALE: Record<string, { punch: number; push: number }> = {
  subtle: { punch: 1.12, push: 1.06 },
  punchy: { punch: 1.22, push: 1.12 },
};

function TransitionPicker({ value, onChange }: { value: Transition | undefined; onChange: (t: Transition) => void }) {
  const t = value ?? { type: "cut" as TransitionType, duration: 0 };
  return (
    <>
      <select aria-label="Transition" value={isCut(t) ? "cut" : t.type}
        onChange={(e) => {
          const type = e.target.value as TransitionType;
          onChange({ type, duration: type === "cut" ? 0 : t.duration > 0 ? t.duration : 0.5 });
        }}>
        {TRANSITIONS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </select>
      {!isCut(t) && (
        <label className="field inline">
          <span>Length <b>{t.duration.toFixed(2)} s</b></span>
          <input type="range" min={0.1} max={2} step={0.05} value={t.duration}
            onChange={(e) => onChange({ ...t, duration: Number(e.target.value) })} />
        </label>
      )}
    </>
  );
}

export function Inspector({ project, manifest, selected, busy, onSettings, onStyle, onClipTransition, onClipZoom, onAutoEdit }: Props) {
  const s = project.settings;
  const style = manifest?.styles.find((x) => x.id === s.stylePreset) ?? null;
  const selectedIndex = selected ? project.clips.findIndex((c) => c.id === selected.id) : -1;
  const format = FORMATS.findIndex((f) => f.w === s.width && f.h === s.height);
  const lut = manifest?.luts.find((l) => l.id === s.colorPreset);
  const transcript = selected
    ? (project.analysis[selected.sourceId]?.transcript ?? []).filter((t) => t.end > selected.in && t.start < selected.out)
    : [];

  return (
    <aside className="inspector">
      <section>
        <h3>Style</h3>
        <div className="style-grid" role="radiogroup" aria-label="Video style">
          {manifest?.styles.map((x) => (
            <button key={x.id} role="radio" aria-checked={x.id === s.stylePreset}
              className={`style-card${x.id === s.stylePreset ? " active" : ""}`} onClick={() => onStyle(x.id)}>
              <b>{x.name}</b>
              <span>{x.tagline}</span>
            </button>
          ))}
          <button role="radio" aria-checked={!s.stylePreset} className={`style-card${!s.stylePreset ? " active" : ""}`} onClick={() => onStyle(null)}>
            <b>Custom</b>
            <span>Your own settings</span>
          </button>
        </div>
        <p className="hint">
          {style ? style.description : "No preset: the auto-edit uses exactly the settings below."}
          {" "}Everything a style sets is below and can be changed.
        </p>
      </section>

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
        <h3>Pacing</h3>
        <label className="field">
          <span>Shortest clip <b>{s.minClip.toFixed(1)} s</b></span>
          <input type="range" min={0.5} max={10} step={0.1} value={s.minClip}
            onChange={(e) => { const v = Number(e.target.value); onSettings({ minClip: v, maxClip: Math.max(s.maxClip, v * 2) }); }} />
        </label>
        <label className="field">
          <span>Longest clip <b>{s.maxClip.toFixed(1)} s</b></span>
          <input type="range" min={1} max={30} step={0.5} value={s.maxClip}
            onChange={(e) => { const v = Number(e.target.value); onSettings({ maxClip: v, minClip: Math.min(s.minClip, v / 2) }); }} />
        </label>
        <label className="field">
          <span>Cut on the music's beat</span>
          <select value={s.beatSync ? s.beatEvery : 0}
            onChange={(e) => { const v = Number(e.target.value); onSettings(v ? { beatSync: true, beatEvery: v } : { beatSync: false }); }}>
            <option value={0}>Off</option>
            {BEAT_GRID.map((g) => <option key={g.every} value={g.every}>{g.label}</option>)}
          </select>
        </label>
        <p className="hint">Pacing applies the next time you run the auto-edit.</p>
      </section>

      <section>
        <h3>Polish</h3>
        <label className="check">
          <input type="checkbox" checked={s.captions ?? true} onChange={(e) => onSettings({ captions: e.target.checked })} />
          Captions (word by word, from the speech)
        </label>
        <label className="field">
          <span>Language spoken</span>
          <select value={s.captionLanguage ?? "auto"} onChange={(e) => onSettings({ captionLanguage: e.target.value as CaptionLanguage })}>
            <option value="auto">Auto-detect</option>
            <option value="taglish">Taglish (Tagalog + English mixed)</option>
            <option value="tl">Tagalog / Filipino</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className="field">
          <span>Zooms and punch-ins</span>
          <select value={s.zoom ?? "punchy"} onChange={(e) => onSettings({ zoom: e.target.value as ZoomLevel })}>
            <option value="off">Off</option>
            <option value="subtle">Subtle</option>
            <option value="punchy">Punchy</option>
          </select>
        </label>
        <label className="field">
          <span>Clips of another shape (e.g. square in a vertical video)</span>
          <select value={s.framing ?? "auto"} onChange={(e) => onSettings({ framing: e.target.value as "auto" | "fit" | "fill" })}>
            <option value="auto">Fill the frame (crop around the face, or blur behind)</option>
            <option value="fill">Always crop to fill</option>
            <option value="fit">Show whole, black bars</option>
          </select>
        </label>
        <label className="field">
          <span>Sound effects (whooshes on cuts and zooms, pops on pop-ups)</span>
          <select value={s.sfx ?? "auto"} onChange={(e) => onSettings({ sfx: e.target.value as "auto" | "subtle" | "punchy" | "off" })}>
            <option value="auto">Auto (by style)</option>
            <option value="subtle">Subtle</option>
            <option value="punchy">Punchy</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label className="field">
          <span>Cut pauses and "um"s inside speech</span>
          <select value={s.tightenSpeech ?? "tight"} onChange={(e) => onSettings({ tightenSpeech: e.target.value as TightenMode })}>
            <option value="off">Off</option>
            <option value="natural">Natural</option>
            <option value="tight">Tight (snappy)</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.levelAudio ?? true} onChange={(e) => onSettings({ levelAudio: e.target.checked })} />
          Even out the sound (quiet and loud bits)
        </label>
        <p className="hint">Captions update straight away. Framing, zooms and pause cutting apply the next time you run the auto-edit.</p>
      </section>

      <section>
        <h3>Motion graphics</h3>
        <label className="field">
          <span>Look</span>
          <select value={s.graphics ?? "auto"} onChange={(e) => onSettings({ graphics: e.target.value as GraphicsLook })}>
            <option value="auto">Match the style{templateFor({ ...s, graphics: "auto" }) ? ` (${templateFor({ ...s, graphics: "auto" })})` : ""}</option>
            <option value="film">Film: serif titles, letterbox, grain</option>
            <option value="clean">Clean: tidy titles and labels</option>
            <option value="bold">Bold: pop-ups, bouncy captions</option>
            <option value="explainer">Explainer: dark, floating card, key words boxed</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.titleCard ?? true} onChange={(e) => onSettings({ titleCard: e.target.checked })} />
          Title at the start
        </label>
        {(s.titleCard ?? true) && (
          <>
            <label className="field">
              <span>Title</span>
              <input type="text" value={s.titleText ?? ""} placeholder={titleText({ ...project, settings: { ...s, titleText: "" } }) || "Type a title"}
                onChange={(e) => onSettings({ titleText: e.target.value })} />
            </label>
            <label className="field">
              <span>Second line (optional)</span>
              <input type="text" value={s.titleSub ?? ""} placeholder="e.g. a place or a date" onChange={(e) => onSettings({ titleSub: e.target.value })} />
            </label>
          </>
        )}
        <label className="check">
          <input type="checkbox" checked={s.endCard ?? true} onChange={(e) => onSettings({ endCard: e.target.checked })} />
          End card
        </label>
        {(s.endCard ?? true) && (
          <label className="field">
            <span>End card text</span>
            <input type="text" value={s.endText ?? ""} placeholder={templateFor(s) === "film" ? "The title" : "Thanks for watching"} onChange={(e) => onSettings({ endText: e.target.value })} />
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={!!s.letterbox} onChange={(e) => onSettings({ letterbox: e.target.checked })} />
          Letterbox (wide film bars)
        </label>
        <label className="check">
          <input type="checkbox" checked={!!s.grain} onChange={(e) => onSettings({ grain: e.target.checked })} />
          Film grain (on export)
        </label>
        <p className="hint">Name and step labels and pop-up words are placed from the speech by the auto-edit. Titles and the end card update straight away.</p>
      </section>

      <section>
        <h3>Transitions</h3>
        <div className="field">
          <span>Between clips</span>
          <TransitionPicker value={s.transition} onChange={(t) => onSettings({ transition: t })} />
        </div>
        <label className="check">
          <input type="checkbox" checked={s.fadeEnds} onChange={(e) => onSettings({ fadeEnds: e.target.checked })} />
          Fade in and out at the start and end
        </label>
        <p className="hint">Changing this updates every cut. Select a clip to change just its transition.</p>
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
            <option value="large-v3-turbo">Turbo (most accurate, best for Taglish)</option>
            <option value="base">Base (faster, for older PCs; less accurate)</option>
          </select>
        </label>
      </details>

      {selected && (
        <section className="clip-info">
          <h3>Selected clip</h3>
          <p className="mono small">{selected.in.toFixed(2)} s → {selected.out.toFixed(2)} s ({(selected.out - selected.in).toFixed(2)} s)</p>
          {selected.reason && <p><span className="muted">Why: </span>{selected.reason}</p>}
          {selectedIndex > 0 && (
            <div className="field">
              <span>Transition into this clip</span>
              <TransitionPicker value={selected.transition} onChange={(t) => onClipTransition(selected.id, t)} />
            </div>
          )}
          <label className="field">
            <span>Zoom on this clip</span>
            <select value={selected.zoom?.type ?? "none"}
              onChange={(e) => {
                const type = e.target.value;
                if (type === "none") return onClipZoom(selected.id, null);
                const lv = ZOOM_SCALE[s.zoom === "punchy" ? "punchy" : "subtle"];
                onClipZoom(selected.id, {
                  type: type as Zoom["type"], scale: type === "punch" ? lv.punch : lv.push,
                  x: selected.zoom?.x ?? 0.5, y: selected.zoom?.y ?? 0.5,
                });
              }}>
              <option value="none">None</option>
              <option value="punch">Punch-in (closer framing)</option>
              <option value="push">Slow push-in</option>
            </select>
          </label>
          {transcript.length > 0 && <blockquote>{transcript.map((t) => t.text).join(" ")}</blockquote>}
        </section>
      )}

      {project.draft && (
        <section className="draft-info">
          <h3>What the auto-edit did</h3>
          {project.draft.summary?.lines?.length ? (
            <ul className="summary-lines small">
              {project.draft.summary.lines.map((line, i) => <li key={i} className={line.startsWith("Problem") || line.startsWith("No ") ? "problem" : ""}>{line}</li>)}
            </ul>
          ) : (
            <p className="small">{project.draft.notes}</p>
          )}
          <p className="muted small">
            Picked by {project.draft.picker === "claude" ? `Claude (${project.draft.model ?? "API"})` : "the offline picker"}
          </p>
        </section>
      )}
    </aside>
  );
}
