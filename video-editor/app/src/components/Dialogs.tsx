import { useEffect, useState } from "react";
import { engine, getBridge } from "../lib/bridge";
import type { AppSettings } from "../lib/types";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <div className="panel-head">
          <h3>{title}</h3>
          <button className="icon" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

interface Doctor {
  engine: string;
  ffmpeg: { version?: string; shippable?: boolean; gpl?: boolean; error?: string };
  videoEncoder?: string;
  claudeKey: boolean;
  excludedPackages?: Record<string, string>;
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<AppSettings | null>(null);
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [checking, setChecking] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void getBridge().then((b) => b.getSettings()).then(setS);
  }, []);

  const save = async () => {
    if (!s) return;
    await (await getBridge()).saveSettings(s);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const check = async () => {
    setChecking(true);
    try {
      setDoctor(await engine<Doctor>(["doctor"]));
    } catch (e) {
      setDoctor({ engine: "error", ffmpeg: { error: String(e) }, claudeKey: false });
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal title="Settings" onClose={onClose}>
      {!s ? <p>Loading…</p> : (
        <div className="form">
          <label className="field">
            <span>Claude API key</span>
            <input type="password" autoComplete="off" placeholder="sk-ant-…" value={s.anthropicApiKey}
              onChange={(e) => setS({ ...s, anthropicApiKey: e.target.value })} />
          </label>
          <p className="hint">
            Used to pick the best parts of your footage. Get a key at console.anthropic.com. Without one, the app uses a
            simpler offline picker. Only transcript text and timings are sent, never video or audio.
          </p>
          <label className="field">
            <span>Claude model</span>
            <input value={s.claudeModel} onChange={(e) => setS({ ...s, claudeModel: e.target.value })} />
          </label>
          <label className="field">
            <span>auto-editor executable (optional)</span>
            <input placeholder="Leave empty to use the built-in silence remover" value={s.autoEditorPath}
              onChange={(e) => setS({ ...s, autoEditorPath: e.target.value })} />
          </label>
          <div className="row">
            <button className="primary" onClick={save}>{saved ? "Saved" : "Save"}</button>
            <button onClick={check} disabled={checking}>{checking ? "Checking…" : "Run diagnostics"}</button>
          </div>
          {doctor && (
            <div className="doctor small">
              <div>Engine {doctor.engine}</div>
              <div>FFmpeg: {doctor.ffmpeg.error ?? doctor.ffmpeg.version}</div>
              {doctor.ffmpeg.shippable === false && (
                <div className="warn">This FFmpeg is a GPL build. Fine for development; release builds must bundle an LGPL build.</div>
              )}
              <div>Video encoder: {doctor.videoEncoder}</div>
              <div>Claude key: {doctor.claudeKey ? "set" : "not set"}</div>
              {doctor.excludedPackages && (
                <div>Excluded packages: {Object.entries(doctor.excludedPackages).map(([k, v]) => `${k} ${v}`).join(", ")}</div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function ExportDialog({
  onClose, onExport, exporting, progress, result,
}: {
  onClose: () => void;
  onExport: (quality: "high" | "preview") => void;
  exporting: boolean;
  progress: number;
  result: string | null;
}) {
  const [quality, setQuality] = useState<"high" | "preview">("high");
  return (
    <Modal title="Export" onClose={onClose}>
      <div className="form">
        <label className="field">
          <span>Quality</span>
          <select value={quality} onChange={(e) => setQuality(e.target.value as "high" | "preview")} disabled={exporting}>
            <option value="high">Full quality</option>
            <option value="preview">Quick draft (one-third size)</option>
          </select>
        </label>
        {exporting && (
          <div className="progress"><div className="progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
        )}
        {result && <p className="ok small">Saved to {result}</p>}
        <div className="row">
          <button className="primary" disabled={exporting} onClick={() => onExport(quality)}>
            {exporting ? `Exporting ${Math.round(progress * 100)}%` : "Choose file and export"}
          </button>
          <button onClick={onClose}>{result ? "Done" : "Cancel"}</button>
        </div>
      </div>
    </Modal>
  );
}
