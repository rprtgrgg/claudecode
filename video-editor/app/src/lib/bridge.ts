// The only place the UI talks to the native shell. In a plain browser (npm run dev
// without Tauri) a mock with demo data stands in, so the UI can be developed and tested.

import type { AppSettings, EngineEvent, Manifest, Project } from "./types";
import { mockBridge } from "./mock";

export interface EngineRun<T = unknown> {
  result: Promise<T>;
  cancel: () => void;
}

export interface Bridge {
  isNative: boolean;
  createProject(): Promise<string>; // returns the project.json path
  saveProject(path: string, project: Project): Promise<void>;
  runEngine<T = unknown>(args: string[], onEvent: (e: EngineEvent) => void): EngineRun<T>;
  pickVideos(): Promise<string[]>;
  pickExportPath(defaultName: string): Promise<string | null>;
  allowMedia(paths: string[]): Promise<void>;
  mediaUrl(path: string): string;
  onFileDrop(cb: (paths: string[]) => void): () => void;
  getSettings(): Promise<AppSettings>;
  saveSettings(s: AppSettings): Promise<void>;
}

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function tauriBridge(): Promise<Bridge> {
  const { invoke, convertFileSrc } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  const { getCurrentWebview } = await import("@tauri-apps/api/webview");
  const dialog = await import("@tauri-apps/plugin-dialog");

  return {
    isNative: true,
    createProject: () => invoke<string>("create_project"),
    saveProject: (path, project) => invoke("save_project", { path, contents: JSON.stringify(project, null, 2) }),
    runEngine<T>(args: string[], onEvent: (e: EngineEvent) => void): EngineRun<T> {
      const jobId = crypto.randomUUID();
      let cancel = () => {};
      const result = new Promise<T>((resolve, reject) => {
        let settled = false;
        let resultData: unknown = undefined;
        let errorMsg: string | null = null;
        const unlistenP = listen<{ jobId: string; event?: EngineEvent; exitCode?: number }>("engine-event", (msg) => {
          const { jobId: id, event, exitCode } = msg.payload;
          if (id !== jobId) return;
          if (event) {
            if (event.type === "result") resultData = event.data;
            if (event.type === "error") errorMsg = event.message;
            onEvent(event);
          }
          if (exitCode !== undefined && !settled) {
            settled = true;
            unlistenP.then((u) => u());
            if (exitCode === 0 && resultData !== undefined) resolve(resultData as T);
            else reject(new Error(errorMsg ?? `The engine stopped unexpectedly (exit code ${exitCode}).`));
          }
        });
        unlistenP.then(() => invoke("run_engine", { jobId, args })).catch((e) => {
          settled = true;
          reject(e instanceof Error ? e : new Error(String(e)));
        });
        cancel = () => void invoke("cancel_engine", { jobId });
      });
      return { result, cancel };
    },
    async pickVideos() {
      const picked = await dialog.open({
        multiple: true,
        title: "Add videos",
        filters: [{ name: "Video", extensions: ["mp4", "mov", "m4v", "mkv", "webm", "avi", "mts", "m2ts", "3gp"] }],
      });
      if (!picked) return [];
      return Array.isArray(picked) ? picked : [picked];
    },
    async pickExportPath(defaultName) {
      return dialog.save({ title: "Export video", defaultPath: defaultName, filters: [{ name: "MP4 video", extensions: ["mp4"] }] });
    },
    allowMedia: (paths) => invoke("allow_media", { paths }),
    mediaUrl: (path) => convertFileSrc(path),
    onFileDrop(cb) {
      const un = getCurrentWebview().onDragDropEvent((e) => {
        if (e.payload.type === "drop") cb(e.payload.paths);
      });
      return () => void un.then((u) => u());
    },
    getSettings: () => invoke<AppSettings>("get_settings"),
    saveSettings: (settings) => invoke("save_settings", { settings }),
  };
}

let bridgePromise: Promise<Bridge> | null = null;
export function getBridge(): Promise<Bridge> {
  bridgePromise ??= isTauri ? tauriBridge() : Promise.resolve(mockBridge());
  return bridgePromise;
}

/** Run an engine command to completion. */
export async function engine<T>(args: string[], onEvent: (e: EngineEvent) => void = () => {}): Promise<T> {
  const b = await getBridge();
  return b.runEngine<T>(args, onEvent).result;
}

export type { Manifest };
